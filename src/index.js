import "dotenv/config";
import {
  ActionRowBuilder,
  ActivityType,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  Client,
  GatewayIntentBits,
  MessageFlags,
  ModalBuilder,
  PermissionsBitField,
  REST,
  Routes,
  SlashCommandBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  ContainerBuilder
} from "discord.js";
import {
  discoverNitradoServers,
  applyPlatformOverride,
  getServices,
  runServerAction,
  updateGameServerSetting
} from "./nitrado.js";
import {
  cleanupLegacyGlobalData,
  getNitradoTokenForUser,
  listNitradoTokenUserIds,
  loadState,
  saveNitradoTokenForUser,
  saveState
} from "./state.js";

if (!process.env.DISCORD_TOKEN?.trim()) throw new Error("Fehlende Umgebungsvariable: DISCORD_TOKEN");
if (!process.env.TOKEN_ENCRYPTION_KEY?.trim()) throw new Error("Fehlende Umgebungsvariable: TOKEN_ENCRYPTION_KEY");

const discordToken = process.env.DISCORD_TOKEN.trim();
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
cleanupLegacyGlobalData();
const state = loadState();
state.serversByUser ??= {};
state.preferences ??= {};
state.metricsByUser ??= {};
const pollSeconds = Math.max(30, Number(process.env.POLL_INTERVAL_SECONDS || 60));
const platformOverride = (process.env.ARK_PLATFORM_OVERRIDE || "auto").toLowerCase();
const tick = String.fromCharCode(96);
let polling = false;

const commands = [
  new SlashCommandBuilder()
    .setName("nitrado")
    .setDescription("Verbinde dein persönliches Nitrado-Konto")
    .addSubcommand(subcommand => subcommand
      .setName("token")
      .setDescription("Nitrado-Langzeit-Token privat eingeben oder aktualisieren"))
].map(command => command.toJSON());

const DEFAULT_NOTIFICATIONS = {
  status: true,
  players: true,
  game: true,
  platform: true,
  address: true,
  missing: true,
  api: true
};

function prefsFor(userId) {
  state.preferences[userId] ??= {};
  const prefs = state.preferences[userId];
  prefs.notifications ??= { ...DEFAULT_NOTIFICATIONS };
  for (const [key, value] of Object.entries(DEFAULT_NOTIFICATIONS)) {
    if (prefs.notifications[key] === undefined) prefs.notifications[key] = value;
  }
  prefs.groups ??= {};
  prefs.maintenance ??= {};
  prefs.playerThresholds ??= {};
  prefs.voiceChannels ??= {};
  prefs.dailyReport ??= false;
  prefs.language ??= "de";
  return prefs;
}

function tr(userId, de, en) {
  return prefsFor(userId).language === "en" ? en : de;
}

function v2Card(markdown, accentColor = 0x5865F2, rows = []) {
  const container = new ContainerBuilder()
    .setAccentColor(accentColor)
    .addTextDisplayComponents(text => text.setContent(markdown));
  for (const row of rows) container.addActionRowComponents(row);
  return container;
}

function button(label, customId, style = ButtonStyle.Secondary, disabled = false) {
  return new ButtonBuilder()
    .setLabel(label)
    .setCustomId(customId)
    .setStyle(style)
    .setDisabled(disabled);
}

function actionRow(...buttons) {
  return new ActionRowBuilder().addComponents(...buttons);
}

function userPanel(userId, intro = null) {
  const text = intro || tr(
    userId,
    "## 🛠️ ARKNerthavo Control Center\nDeine Server, Statistiken und Einstellungen werden ausschließlich deinem Discord-Konto zugeordnet. Wähle eine Funktion:",
    "## 🛠️ ARKNerthavo Control Center\nYour servers, statistics and settings are private to your Discord account. Choose an action:"
  );
  return v2Card(text, 0x5865F2, [
    actionRow(
      button(tr(userId, "🖥️ Server", "🖥️ Servers"), `n:servers:${userId}`, ButtonStyle.Primary),
      button(tr(userId, "📊 Statistiken", "📊 Statistics"), `n:stats:${userId}`),
      button(tr(userId, "🔔 Meldungen", "🔔 Alerts"), `n:alerts:${userId}`)
    ),
    actionRow(
      button(tr(userId, "🗂️ Gruppen", "🗂️ Groups"), `n:groups:${userId}`),
      button(tr(userId, "📅 Tagesbericht", "📅 Daily report"), `n:daily:${userId}`),
      button(tr(userId, "🌐 Sprache", "🌐 Language"), `n:language:${userId}`)
    )
  ]);
}

function tokenModal() {
  const input = new TextInputBuilder()
    .setCustomId("nitrado-long-term-token")
    .setLabel("Dein Nitrado-Langzeit-Token")
    .setStyle(TextInputStyle.Paragraph)
    .setPlaceholder("Füge hier deinen persönlichen Nitrado-Token ein")
    .setRequired(true)
    .setMinLength(20)
    .setMaxLength(4000);
  return new ModalBuilder()
    .setCustomId("nitrado-token-modal")
    .setTitle("Nitrado-Konto verbinden")
    .addComponents(new ActionRowBuilder().addComponents(input));
}

function groupModal(userId, serviceId) {
  const input = new TextInputBuilder()
    .setCustomId("group-name")
    .setLabel("Servergruppe (leer = Gruppe entfernen)")
    .setStyle(TextInputStyle.Short)
    .setPlaceholder("z. B. PvP, PvE, Cluster Alpha")
    .setRequired(false)
    .setMaxLength(32);
  return new ModalBuilder()
    .setCustomId(`n:groupmodal:${userId}:${serviceId}`)
    .setTitle("Servergruppe festlegen")
    .addComponents(new ActionRowBuilder().addComponents(input));
}

function thresholdModal(userId, serviceId) {
  const input = new TextInputBuilder()
    .setCustomId("player-threshold")
    .setLabel("Spieler-Grenzwert (0 = deaktivieren)")
    .setStyle(TextInputStyle.Short)
    .setPlaceholder("z. B. 20")
    .setRequired(true)
    .setMinLength(1)
    .setMaxLength(3);
  return new ModalBuilder()
    .setCustomId(`n:thresholdmodal:${userId}:${serviceId}`)
    .setTitle("Spieler-Grenzwert festlegen")
    .addComponents(new ActionRowBuilder().addComponents(input));
}

function settingModal(userId, serviceId) {
  const fields = [
    ["setting-category", "Nitrado-Kategorie", "z. B. server"],
    ["setting-key", "Einstellungsschlüssel", "Exakter Schlüssel aus Nitrado"],
    ["setting-value", "Neuer Wert", "Wert wie in Nitrado eintragen"]
  ].map(([id, label, placeholder]) => new TextInputBuilder()
    .setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short)
    .setPlaceholder(placeholder).setRequired(true).setMaxLength(180));
  return new ModalBuilder()
    .setCustomId(`n:settingmodal:${userId}:${serviceId}`)
    .setTitle("Nitrado-Servereinstellung ändern")
    .addComponents(...fields.map(field => new ActionRowBuilder().addComponents(field)));
}

function signature(server) {
  return JSON.stringify({
    game: server.game, status: server.status, platform: server.platform,
    ip: server.ip, port: server.port, name: server.name,
    players: server.players, slots: server.slots, map: server.map,
    playerList: server.playerList, error: server.error
  });
}

function playerNames(server) {
  if (!Array.isArray(server.playerList)) return [];
  return server.playerList.map(player => typeof player === "string"
    ? player
    : player?.name || player?.player || player?.username || player?.gamertag)
    .filter(Boolean).map(String);
}

function berlinParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  return Object.fromEntries(parts.map(part => [part.type, part.value]));
}

function berlinDateKey(date = new Date()) {
  const p = berlinParts(date);
  return p.year + "-" + p.month + "-" + p.day;
}

async function notifyUser(userId, markdown, color = 0xFEE75C) {
  try {
    const user = await client.users.fetch(userId);
    await user.send({ flags: MessageFlags.IsComponentsV2, components: [v2Card(markdown, color)] });
    return true;
  } catch (error) {
    console.warn("[DM] Benachrichtigung für Discord-Nutzer " + userId + " nicht zustellbar: " + error.message);
    return false;
  }
}

function updateMetrics(userId, server, now = Date.now()) {
  state.metricsByUser[userId] ??= {};
  const all = state.metricsByUser[userId];
  const metric = all[server.id] ??= {
    days: {}, uptimeSeconds: 0, downtimeSeconds: 0,
    peakPlayers: 0, peakPlayersAt: null, lastCheckedAt: null,
    outageStartedAt: null
  };
  const elapsed = metric.lastCheckedAt
    ? Math.max(0, Math.min(300, (now - metric.lastCheckedAt) / 1000))
    : 0;
  const date = berlinDateKey(new Date(now));
  const day = metric.days[date] ??= {
    uptimeSeconds: 0, downtimeSeconds: 0, unknownSeconds: 0,
    samples: 0, playerTotal: 0, playerSamples: 0, peakPlayers: 0
  };

  day.samples += 1;
  if (!server.error && server.status === "started") {
    metric.uptimeSeconds += elapsed;
    day.uptimeSeconds += elapsed;
  } else if (!server.error && server.status === "stopped") {
    metric.downtimeSeconds += elapsed;
    day.downtimeSeconds += elapsed;
  } else {
    day.unknownSeconds += elapsed;
  }

  if (Number.isFinite(server.players)) {
    metric.peakPlayers = Math.max(metric.peakPlayers, server.players);
    day.peakPlayers = Math.max(day.peakPlayers, server.players);
    day.playerTotal += server.players;
    day.playerSamples += 1;
    if (server.players >= metric.peakPlayers) metric.peakPlayersAt = new Date(now).toISOString();
  }
  metric.lastCheckedAt = now;

  const cutoff = new Date(now - 31 * 86400000);
  for (const key of Object.keys(metric.days)) {
    if (key < berlinDateKey(cutoff)) delete metric.days[key];
  }
  return metric;
}

function notificationText(userId, server, previous, metric) {
  const prefs = prefsFor(userId);
  const maintenance = Boolean(prefs.maintenance[server.id]);
  if (server.error) return null;
  const old = previous?.server || {};
  const lines = [];
  let outageDurationLine = null;
  if (old.status !== server.status) {
    if (server.status === "stopped") metric.outageStartedAt ??= new Date().toISOString();
    if (server.status === "started" && metric.outageStartedAt) {
      const duration = Math.max(0, Date.now() - new Date(metric.outageStartedAt).getTime());
      outageDurationLine = "**Ausfallzeit:** " + Math.floor(duration / 60000) + " Minuten";
      metric.outageStartedAt = null;
    }
  }
  if (prefs.notifications.status && old.status !== server.status && !maintenance) {
    lines.push("**Status:** " + (old.status || "unbekannt") + " → " + server.status);
    if (outageDurationLine) lines.push(outageDurationLine);
  }
  if (prefs.notifications.players) {
    if (old.players !== server.players && old.players != null && server.players != null) {
      lines.push("**Spieler:** " + old.players + " → " + server.players +
        (server.slots ? " / " + server.slots : ""));
    }
    const threshold = Number(prefs.playerThresholds[server.id] || 0);
    if (threshold > 0 && old.players != null && server.players != null &&
        old.players < threshold && server.players >= threshold) {
      lines.push("🚨 **Spieler-Grenzwert erreicht:** " + server.players + " / Grenzwert " + threshold);
    }
    const oldNames = playerNames(old);
    const newNames = playerNames(server);
    const before = oldNames.filter(name => !newNames.includes(name));
    const after = newNames.filter(name => !oldNames.includes(name));
    if (before.length) lines.push("**Verlassen:** " + before.slice(0, 8).join(", "));
    if (after.length) lines.push("**Beigetreten:** " + after.slice(0, 8).join(", "));
  }
  if (prefs.notifications.game && old.game && old.game !== server.game) {
    lines.push("**Spielwechsel:** " + old.game + " → " + server.game);
  }
  if (prefs.notifications.platform && old.platform && old.platform !== server.platform) {
    lines.push("**Plattform:** " + old.platform + " → " + server.platform);
  }
  if (prefs.notifications.address && (old.ip !== server.ip || old.port !== server.port)) {
    lines.push("**Adresse geändert:** " + (old.ip || "—") + ":" + (old.port || "—") +
      " → " + server.ip + ":" + (server.port || "—"));
  }
  if (!lines.length) return null;
  return "## 🔔 Änderung auf deinem Nitrado-Server\n**" + server.name + "**\n" +
    lines.join("\n") + "\n-# " + new Date().toLocaleString("de-DE");
}

async function refreshVoiceChannels(userId, servers) {
  const links = prefsFor(userId).voiceChannels;
  for (const [serviceId, link] of Object.entries(links)) {
    const server = servers.find(item => item.id === serviceId);
    if (!server) continue;
    try {
      const guild = await client.guilds.fetch(link.guildId);
      const channel = await guild.channels.fetch(link.channelId);
      if (!channel || channel.type !== ChannelType.GuildVoice) {
        delete links[serviceId];
        saveState(state);
        continue;
      }
      const botMember = guild.members.me;
      if (!botMember || !channel.permissionsFor(botMember)?.has(PermissionsBitField.Flags.ManageChannels)) continue;
      const status = server.status === "started" ? "🟢" : server.status === "stopped" ? "🔴" : "🟠";
      const players = server.players == null ? "" : " · " + server.players + (server.slots ? "/" + server.slots : "");
      const wantedName = (status + " " + server.name + players).slice(0, 100);
      if (channel.name !== wantedName) {
        await channel.setName(wantedName, "ARKNerthavo: automatischer Serverstatus");
      }
    } catch (error) {
      console.warn("[VoiceStatus] Aktualisierung fehlgeschlagen (" + serviceId + "): " + error.message);
    }
  }
}

function voiceServerSelect(userId, servers) {
  return new StringSelectMenuBuilder()
    .setCustomId(`n:voice-server:${userId}`)
    .setPlaceholder("Server für Sprachkanal-Status auswählen")
    .addOptions(servers.slice(0, 25).map(server => ({
      label: String(server.name || "Nitrado Server").slice(0, 100),
      description: (formatServerStatus(server) + " · Service " + server.id).slice(0, 100),
      value: server.id
    })));
}

async function scanUser(userId, token, sendChanges = true) {
  const servers = (await discoverNitradoServers(token, []))
    .map(server => applyPlatformOverride(server, platformOverride));
  const snapshots = state.serversByUser[userId] ?? {};
  const nextSnapshots = {};
  const prefs = prefsFor(userId);

  for (const server of servers) {
    const previous = snapshots[server.id];
    const currentSignature = signature(server);
    const metric = updateMetrics(userId, server);

    if (sendChanges && previous && previous.signature !== currentSignature) {
      if (prefs.notifications.api && server.error && !previous.server?.error) {
        await notifyUser(userId,
          "## ⚠️ Nitrado-Serverabfrage fehlgeschlagen\n**Server:** " + server.name +
          "\n**Fehler:** " + String(server.error).slice(0, 500) +
          "\nIch prüfe den Server automatisch erneut.",
          0xED4245);
      } else if (prefs.notifications.api && !server.error && previous.server?.error) {
        await notifyUser(userId,
          "## ✅ Nitrado-Server wieder erreichbar\n**Server:** " + server.name +
          "\nDie Gameserver-Abfrage funktioniert wieder.",
          0x57F287);
      }
      const text = notificationText(userId, server, previous, metric);
      if (text) await notifyUser(userId, text);
    }

    nextSnapshots[server.id] = {
      signature: currentSignature,
      server,
      checkedAt: new Date().toISOString()
    };
  }

  if (sendChanges && prefs.notifications.missing) {
    const currentIds = new Set(servers.map(server => server.id));
    for (const [serviceId, previous] of Object.entries(snapshots)) {
      if (!currentIds.has(serviceId)) {
        await notifyUser(userId,
          "## ⚠️ Nitrado-Service nicht mehr sichtbar\n**" +
          (previous.server?.name || serviceId) +
          "** ist in der aktuellen Nitrado-Service-Liste nicht mehr enthalten. Prüfe deinen Vertrag und die Nitrado-API-Verbindung.",
          0xED4245);
      }
    }
  }

  state.serversByUser[userId] = nextSnapshots;
  saveState(state);
  await refreshVoiceChannels(userId, servers);
  return servers;
}

function formatServerStatus(server) {
  if (server.error) return "⚠️ API-Fehler";
  if (server.status === "started") return "🟢 Online";
  if (server.status === "stopped") return "🔴 Offline";
  if (server.status === "restarting") return "🟠 Neustart";
  return "⚪ " + server.status;
}

function serverListCard(userId, servers) {
  if (!servers.length) return v2Card("## Keine Server gefunden\nFür dieses Nitrado-Konto wurden keine Gameserver zurückgegeben.", 0xFEE75C, [
    actionRow(button("⬅️ Menü", `n:panel:${userId}`))
  ]);
  const prefs = prefsFor(userId);
  const lines = servers.slice(0, 20).map(server => {
    const group = prefs.groups[server.id] ? " · " + prefs.groups[server.id] : "";
    const players = server.players == null ? "Spieler: —" : "Spieler: " + server.players + (server.slots ? "/" + server.slots : "");
    return "**" + server.name + "**" + group + "\n" + formatServerStatus(server) + " · " + players +
      "\nService " + tick + server.id + tick;
  });
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`n:chooseServer:${userId}`)
    .setPlaceholder("Server auswählen")
    .addOptions(servers.slice(0, 25).map(server => ({
      label: String(server.name || "Nitrado Server").slice(0, 100),
      description: (formatServerStatus(server) + " · Service " + server.id).slice(0, 100),
      value: server.id
    })));
  return v2Card("## 🖥️ Deine Nitrado-Server\n" + lines.join("\n\n") +
    (servers.length > 20 ? "\n\n… und " + (servers.length - 20) + " weitere Server." : ""),
    0x5865F2, [
      actionRow(menu),
      actionRow(
        button("🔄 Aktualisieren", `n:refresh:${userId}`, ButtonStyle.Primary),
        button("⬅️ Menü", `n:panel:${userId}`)
      )
    ]);
}

function serverDetailCard(userId, server) {
  const prefs = prefsFor(userId);
  const maintenance = Boolean(prefs.maintenance[server.id]);
  const group = prefs.groups[server.id] || "Keine";
  const up = server.players == null ? "—" : server.players + (server.slots ? " / " + server.slots : "");
  const rows = [
    actionRow(
      button("▶️ Start", `n:act:${userId}:${server.id}:start`, ButtonStyle.Success, server.status === "started"),
      button("⏹️ Stopp", `n:act:${userId}:${server.id}:stop`, ButtonStyle.Danger, server.status !== "started"),
      button("🔄 Neustart", `n:act:${userId}:${server.id}:restart`, ButtonStyle.Primary, server.status !== "started")
    ),
    actionRow(
      button(maintenance ? "🟢 Wartung beenden" : "🛠️ Wartungsmodus", `n:maint:${userId}:${server.id}`, maintenance ? ButtonStyle.Success : ButtonStyle.Secondary),
      button("🗂️ Gruppe", `n:group:${userId}:${server.id}`),
      button("👥 Spielerlimit", `n:threshold:${userId}:${server.id}`),
      button("⚙️ Einstellung", `n:setting:${userId}:${server.id}`)
    ),
    actionRow(button("⬅️ Serverliste", `n:servers:${userId}`), button("🏠 Menü", `n:panel:${userId}`))
  ];
  return v2Card([
    "## 🦖 " + server.name,
    "**Status:** " + formatServerStatus(server),
    "**Spiel:** " + server.game,
    "**Plattform:** " + server.platform,
    "**Spieler:** " + up,
    "**Karte:** " + (server.map || "—"),
    "**Adresse:** " + tick + (server.ip || "—") + (server.port ? ":" + server.port : "") + tick,
    "**Service-ID:** " + tick + server.id + tick,
    "**Gruppe:** " + group,
    "**Wartungsmodus:** " + (maintenance ? "Aktiv" : "Aus"),
    "**Spieler-Grenzwert:** " + (prefs.playerThresholds[server.id] || "Aus"),
    server.error ? "**API-Fehler:** " + String(server.error).slice(0, 300) : ""
  ].filter(Boolean).join("\n"), 0x5865F2, rows);
}

async function getServersForUser(userId, sendChanges = true) {
  const token = getNitradoTokenForUser(userId);
  if (!token) throw new Error("Kein Nitrado-Konto verbunden. Führe /nitrado token aus.");
  return scanUser(userId, token, sendChanges);
}

async function showServerList(interaction, userId) {
  const servers = await getServersForUser(userId, true);
  await interaction.update({
    flags: MessageFlags.IsComponentsV2,
    components: [serverListCard(userId, servers)]
  });
}

async function showStats(interaction, userId) {
  const servers = await getServersForUser(userId, false);
  const metrics = state.metricsByUser[userId] || {};
  const cutoff = new Date(Date.now() - 7 * 86400000);
  const lines = servers.slice(0, 20).map(server => {
    const metric = metrics[server.id] || {};
    const days = Object.entries(metric.days || {}).filter(([date]) => date >= berlinDateKey(cutoff)).map(([, day]) => day);
    const up = days.reduce((sum, day) => sum + day.uptimeSeconds, 0);
    const down = days.reduce((sum, day) => sum + day.downtimeSeconds, 0);
    const known = up + down;
    const uptime = known ? (100 * up / known).toFixed(1) + "%" : "Noch keine Daten";
    const peak = metric.peakPlayers ?? "—";
    return "**" + server.name + "**\n7-Tage-Uptime: " + uptime +
      " · Spielerrekord: " + peak +
      " · Erfasste Ausfallzeit: " + Math.round(down / 60) + " Min.";
  });
  await interaction.update({
    flags: MessageFlags.IsComponentsV2,
    components: [v2Card("## 📊 Serverstatistiken\nDie Werte werden ab dem ersten Monitoring-Lauf dieses Bot-Systems gesammelt. Die Uptime ist eine Polling-Schätzung.\n\n" +
      (lines.join("\n\n") || "Noch keine Serverdaten vorhanden."),
      0x5865F2, [actionRow(button("🔄 Aktualisieren", `n:stats:${userId}`, ButtonStyle.Primary), button("🏠 Menü", `n:panel:${userId}`))])]
  });
}

async function showAlertSettings(interaction, userId) {
  const alerts = prefsFor(userId).notifications;
  const names = [
    ["status", "Serverstatus"],
    ["players", "Spielerzahl / Spielerbeitritte"],
    ["game", "Spielwechsel"],
    ["platform", "Plattform"],
    ["address", "IP / Port"],
    ["missing", "Nicht mehr sichtbare Services"],
    ["api", "Nitrado-Verbindungsfehler"]
  ];
  const rows = [];
  for (let i = 0; i < names.length; i += 3) {
    rows.push(actionRow(...names.slice(i, i + 3).map(([key, label]) =>
      button((alerts[key] ? "✅ " : "❌ ") + label, `n:toggle:${userId}:${key}`, alerts[key] ? ButtonStyle.Success : ButtonStyle.Secondary)
    )));
  }
  rows.push(actionRow(button("🏠 Menü", `n:panel:${userId}`)));
  await interaction.update({
    flags: MessageFlags.IsComponentsV2,
    components: [v2Card("## 🔔 Benachrichtigungen\nAktiviere nur die Ereignisse, die du als Direktnachricht erhalten möchtest.", 0x5865F2, rows)]
  });
}

async function showGroups(interaction, userId) {
  const servers = await getServersForUser(userId, false);
  const groups = prefsFor(userId).groups;
  const grouped = new Map();
  for (const server of servers) {
    const group = groups[server.id] || "Ohne Gruppe";
    grouped.set(group, (grouped.get(group) || 0) + 1);
  }
  const lines = [...grouped.entries()].map(([name, count]) => "• **" + name + "** — " + count + " Server");
  await interaction.update({
    flags: MessageFlags.IsComponentsV2,
    components: [v2Card("## 🗂️ Servergruppen\nOrdne Server über die Detailansicht einer Gruppe zu.\n\n" +
      (lines.join("\n") || "Noch keine Gruppen vorhanden."), 0x5865F2, [
      actionRow(button("🖥️ Server auswählen", `n:servers:${userId}`, ButtonStyle.Primary), button("🏠 Menü", `n:panel:${userId}`))
    ])]
  });
}

async function showDailyToggle(interaction, userId) {
  const prefs = prefsFor(userId);
  prefs.dailyReport = !prefs.dailyReport;
  saveState(state);
  await interaction.update({
    flags: MessageFlags.IsComponentsV2,
    components: [v2Card("## 📅 Tagesbericht\nAutomatischer täglicher Bericht um 09:00 Uhr (Europe/Berlin): **" +
      (prefs.dailyReport ? "Aktiviert" : "Deaktiviert") + "**.\n\nDer Bericht enthält Status, Uptime-Schätzung, Ausfallzeit und Spielerrekorde.",
      prefs.dailyReport ? 0x57F287 : 0x5865F2, [actionRow(button("🏠 Menü", `n:panel:${userId}`))])]
  });
}

async function showLanguage(interaction, userId) {
  const prefs = prefsFor(userId);
  prefs.language = prefs.language === "de" ? "en" : "de";
  saveState(state);
  await interaction.update({
    flags: MessageFlags.IsComponentsV2,
    components: [userPanel(userId, tr(userId,
      "## 🌐 Sprache geändert\nDie Benutzeroberfläche verwendet Deutsch.",
      "## 🌐 Language changed\nThe user interface uses English where translations are available."
    ))]
  });
}

async function sendDailyReport(userId, servers) {
  const prefs = prefsFor(userId);
  if (!prefs.dailyReport) return;
  const parts = berlinParts();
  if (parts.hour !== "09" || parts.minute > "04") return;
  const date = berlinDateKey();
  if (prefs.lastDailyReportDate === date) return;
  const metricMap = state.metricsByUser[userId] || {};
  const lines = servers.slice(0, 20).map(server => {
    const metric = metricMap[server.id] || {};
    const day = metric.days?.[date] || {};
    const known = (day.uptimeSeconds || 0) + (day.downtimeSeconds || 0);
    const uptime = known ? (100 * (day.uptimeSeconds || 0) / known).toFixed(1) + "%" : "Keine Messdaten";
    return "**" + server.name + "** — " + formatServerStatus(server) +
      " · Uptime heute: " + uptime +
      " · Spielerrekord: " + (metric.peakPlayers ?? "—");
  });
  const sent = await notifyUser(userId, "## 📅 Dein täglicher Nitrado-Bericht\n" +
    (lines.join("\n") || "Keine Serverdaten vorhanden.") + "\n-# " + date, 0x5865F2);
  if (sent) {
    prefs.lastDailyReportDate = date;
    saveState(state);
  }
}

async function pollAllUsers() {
  if (polling) return;
  polling = true;
  try {
    const userIds = listNitradoTokenUserIds();
    for (const userId of userIds) {
      try {
        const token = getNitradoTokenForUser(userId);
        if (!token) continue;
        const servers = await scanUser(userId, token, true);
        const prefs = prefsFor(userId);
        if (prefs.lastApiErrorAt) {
          delete prefs.lastApiErrorAt;
          saveState(state);
        }
        await sendDailyReport(userId, servers);
      } catch (error) {
        console.error("[Polling] Fehler für Discord-Nutzer " + userId + ": " + error.message);
        const prefs = prefsFor(userId);
        const lastAlert = prefs.lastApiErrorAt ? Date.parse(prefs.lastApiErrorAt) : 0;
        if (prefs.notifications.api !== false && (!lastAlert || Date.now() - lastAlert > 60 * 60 * 1000)) {
          const sent = await notifyUser(userId,
            "## ⚠️ Nitrado-Verbindung fehlgeschlagen\nDie Nitrado-API konnte dein Konto gerade nicht abfragen. Prüfe deinen Langzeit-Token und den Status deines Nitrado-Kontos. Ich versuche es automatisch erneut.\n\n**Fehler:** " + String(error.message || error).slice(0, 400),
            0xED4245);
          if (sent) {
            prefs.lastApiErrorAt = new Date().toISOString();
            saveState(state);
          }
        }
      }
    }
    client.user?.setActivity(userIds.length + " verbundene Nitrado-Konten", { type: ActivityType.Watching });
  } finally {
    polling = false;
  }
}

async function registerGlobalCommand() {
  const rest = new REST({ version: "10" }).setToken(discordToken);
  await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
  for (const guild of client.guilds.cache.values()) {
    try {
      await rest.put(Routes.applicationGuildCommands(client.user.id, guild.id), { body: [] });
    } catch (error) {
      console.warn("[Commands] Alte Guild-Commands konnten in " + guild.id + " nicht entfernt werden: " + error.message);
    }
  }
  console.log("Globaler Slash-Command /nitrado token registriert.");
}

async function sendControlPanel(userId, intro = null) {
  const user = await client.users.fetch(userId);
  await user.send({ flags: MessageFlags.IsComponentsV2, components: [userPanel(userId, intro)] });
}

client.once("ready", async () => {
  console.log("Eingeloggt als " + client.user.tag);
  try {
    await registerGlobalCommand();
    console.log("Globaler /nitrado token Command registriert. Nutzer verwalten ihre Konten privat.");
  } catch (error) {
    console.error("[Commands] Globale Registrierung fehlgeschlagen:", error.message);
  }
  await pollAllUsers();
  setInterval(pollAllUsers, pollSeconds * 1000);
});

client.on("interactionCreate", async interaction => {
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName === "nitrado" && interaction.options.getSubcommand() === "token") {
      await interaction.showModal(tokenModal());
    }
    return;
  }

  if (interaction.isButton()) {
    const parts = interaction.customId.split(":");
    if (parts[0] !== "n") return;
    const [, action, ownerId, serviceId, detail] = parts;
    if (ownerId !== interaction.user.id) {
      await interaction.reply({ content: "Diese private Steuerung gehört einem anderen Discord-Nutzer.", flags: MessageFlags.Ephemeral });
      return;
    }

    try {
      if (action === "panel") {
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: [userPanel(ownerId)] });
      } else if (action === "servers") {
        await showServerList(interaction, ownerId);
      } else if (action === "refresh") {
        const servers = await getServersForUser(ownerId, true);
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: [serverListCard(ownerId, servers)] });
      } else if (action === "stats") {
        await showStats(interaction, ownerId);
      } else if (action === "alerts") {
        await showAlertSettings(interaction, ownerId);
      } else if (action === "groups") {
        await showGroups(interaction, ownerId);
      } else if (action === "daily") {
        await showDailyToggle(interaction, ownerId);
      } else if (action === "language") {
        await showLanguage(interaction, ownerId);
      } else if (action === "toggle") {
        const key = serviceId;
        if (!(key in DEFAULT_NOTIFICATIONS)) throw new Error("Unbekannter Benachrichtigungstyp.");
        const prefs = prefsFor(ownerId);
        prefs.notifications[key] = !prefs.notifications[key];
        saveState(state);
        await showAlertSettings(interaction, ownerId);
      } else if (action === "server") {
        const servers = await getServersForUser(ownerId, false);
        const server = servers.find(item => item.id === serviceId);
        if (!server) throw new Error("Dieser Server gehört nicht zu deinem Nitrado-Konto.");
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: [serverDetailCard(ownerId, server)] });
      } else if (action === "maint") {
        const servers = await getServersForUser(ownerId, false);
        const server = servers.find(item => item.id === serviceId);
        if (!server) throw new Error("Dieser Server gehört nicht zu deinem Nitrado-Konto.");
        const prefs = prefsFor(ownerId);
        prefs.maintenance[serviceId] = !prefs.maintenance[serviceId];
        saveState(state);
        await notifyUser(ownerId,
          "## 🛠️ Wartungsmodus " + (prefs.maintenance[serviceId] ? "aktiviert" : "beendet") +
          "\n**Server:** " + server.name +
          "\nStatusmeldungen zu Ausfällen werden " + (prefs.maintenance[serviceId] ? "unterdrückt" : "wieder aktiviert") + ".",
          0x5865F2);
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: [serverDetailCard(ownerId, server)] });
      } else if (action === "group") {
        await interaction.showModal(groupModal(ownerId, serviceId));
      } else if (action === "threshold") {
        const servers = await getServersForUser(ownerId, false);
        if (!servers.some(server => server.id === serviceId)) throw new Error("Server gehört nicht zu deinem Nitrado-Konto.");
        await interaction.showModal(thresholdModal(ownerId, serviceId));
      } else if (action === "setting") {
        await interaction.showModal(settingModal(ownerId, serviceId));
      } else if (action === "act") {
        const operation = detail;
        if (!["start", "stop", "restart"].includes(operation)) throw new Error("Unbekannte Aktion.");
        const labels = { start: "starten", stop: "stoppen", restart: "neu starten" };
        await interaction.update({
          flags: MessageFlags.IsComponentsV2,
          components: [v2Card("## ⚠️ Aktion bestätigen\nMöchtest du den Nitrado-Server **" + serviceId +
            "** wirklich " + labels[operation] + "? Die Aktion wird direkt an Nitrado gesendet.", 0xFEE75C, [
            actionRow(
              button("✅ Bestätigen", `n:confirm:${ownerId}:${serviceId}:${operation}`, ButtonStyle.Danger),
              button("Abbrechen", `n:server:${ownerId}:${serviceId}`)
            )
          ])]
        });
      } else if (action === "confirm") {
        await interaction.deferUpdate();
        const token = getNitradoTokenForUser(ownerId);
        if (!token) throw new Error("Nitrado-Konto nicht verbunden.");
        const servers = await discoverNitradoServers(token, []);
        const target = servers.find(server => server.id === serviceId);
        if (!target) throw new Error("Der Server gehört nicht zu deinem Konto oder ist nicht verfügbar.");
        await runServerAction(token, serviceId, detail, target.gameKey);
        await interaction.message.edit({
          flags: MessageFlags.IsComponentsV2,
          components: [v2Card("## ✅ Aktion an Nitrado gesendet\n**Server:** " + target.name +
            "\n**Aktion:** " + detail +
            "\n\nDer tatsächliche Serverstatus wird bei den nächsten Monitoring-Abfragen aktualisiert.", 0x57F287, [
            actionRow(button("🖥️ Zur Serverliste", `n:servers:${ownerId}`), button("🏠 Menü", `n:panel:${ownerId}`))
          ])]
        });
      }
    } catch (error) {
      console.error("[Interaction]", error);
      const message = "Die Aktion ist fehlgeschlagen: " + String(error.message || error).slice(0, 700);
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp({ content: message, flags: MessageFlags.Ephemeral }).catch(() => {});
      } else {
        await interaction.reply({ content: message, flags: MessageFlags.Ephemeral }).catch(() => {});
      }
    }
    return;
  }

  if (interaction.isStringSelectMenu()) {
    const [prefix, action, ownerId] = interaction.customId.split(":");
    if (prefix !== "n") return;
    if (ownerId !== interaction.user.id) {
      await interaction.reply({ content: "Diese Auswahl gehört einem anderen Discord-Nutzer.", flags: MessageFlags.Ephemeral });
      return;
    }
    if (action === "chooseServer") {
      try {
        const serviceId = interaction.values[0];
        const servers = await getServersForUser(ownerId, false);
        const server = servers.find(item => item.id === serviceId);
        if (!server) throw new Error("Dieser Server gehört nicht zu deinem Nitrado-Konto.");
        await interaction.update({ flags: MessageFlags.IsComponentsV2, components: [serverDetailCard(ownerId, server)] });
      } catch (error) {
        await interaction.reply({ content: error.message, flags: MessageFlags.Ephemeral });
      }
    } else if (action === "voice-server") {
      try {
        if (!interaction.guildId) throw new Error("Die Sprachkanal-Verknüpfung muss in einem Discord-Server eingerichtet werden.");
        const serviceId = interaction.values[0];
        const servers = await getServersForUser(ownerId, false);
        if (!servers.some(item => item.id === serviceId)) throw new Error("Server gehört nicht zu deinem Nitrado-Konto.");
        const channelMenu = new ChannelSelectMenuBuilder()
          .setCustomId(`n:voice-channel:${ownerId}:${serviceId}`)
          .setPlaceholder("Sprachkanal für den Status auswählen")
          .setChannelTypes(ChannelType.GuildVoice)
          .setMinValues(1)
          .setMaxValues(1);
        await interaction.update({
          flags: MessageFlags.IsComponentsV2,
          components: [v2Card("## 🔊 Sprachkanal verknüpfen\nWähle einen Sprachkanal auf diesem Discord-Server. Der Bot benötigt dort die Berechtigung **Kanäle verwalten**. Der Kanalname wird automatisch mit Serverstatus und Spielerzahl aktualisiert.", 0x5865F2, [
            actionRow(channelMenu)
          ])]
        });
      } catch (error) {
        await interaction.reply({ content: error.message, flags: MessageFlags.Ephemeral });
      }
    }
    return;
  }

  if (interaction.isChannelSelectMenu() && interaction.customId.startsWith("n:voice-channel:")) {
    const [, , ownerId, serviceId] = interaction.customId.split(":");
    if (ownerId !== interaction.user.id) {
      await interaction.reply({ content: "Diese Verknüpfung gehört einem anderen Discord-Nutzer.", flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      if (!interaction.guild) throw new Error("Discord-Server nicht gefunden.");
      const channelId = interaction.values[0];
      const channel = await interaction.guild.channels.fetch(channelId);
      if (!channel || channel.type !== ChannelType.GuildVoice) throw new Error("Bitte einen normalen Sprachkanal auswählen.");
      const botMember = interaction.guild.members.me;
      if (!botMember?.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
        throw new Error("Dem Bot fehlt die Berechtigung „Kanäle verwalten“.");
      }
      const requestingMember = await interaction.guild.members.fetch(ownerId).catch(() => null);
      if (!requestingMember || !channel.permissionsFor(requestingMember)?.has(PermissionsBitField.Flags.ManageChannels)) {
        throw new Error("Du brauchst für diesen Sprachkanal die Berechtigung „Kanäle verwalten“.");
      }
      const prefs = prefsFor(ownerId);
      prefs.voiceChannels[serviceId] = { guildId: interaction.guildId, channelId };
      saveState(state);
      const servers = await getServersForUser(ownerId, false);
      await refreshVoiceChannels(ownerId, servers);
      const remaining = servers.filter(server => server.id !== serviceId && !prefs.voiceChannels[server.id]);
      await interaction.editReply({
        flags: MessageFlags.IsComponentsV2,
        components: [v2Card("## ✅ Sprachkanal verknüpft\nDer ausgewählte Kanal zeigt jetzt Status und Spielerzahl von **" +
          (servers.find(server => server.id === serviceId)?.name || serviceId) + "** an." +
          (remaining.length ? "\n\nDu kannst direkt den nächsten Server verknüpfen." : "\n\nAlle verfügbaren Server sind verknüpft."),
          0x57F287, remaining.length ? [actionRow(voiceServerSelect(ownerId, remaining.slice(0, 25)))] : [])]
      });
    } catch (error) {
      await interaction.editReply({ content: "Sprachkanal konnte nicht verknüpft werden: " + String(error.message || error).slice(0, 500) });
    }
    return;
  }

  if (interaction.isModalSubmit()) {
    if (interaction.customId === "nitrado-token-modal") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const token = interaction.fields.getTextInputValue("nitrado-long-term-token").trim();
        if (token.length < 20) throw new Error("Der eingegebene Token ist zu kurz.");
        const services = await getServices(token);
        saveNitradoTokenForUser(interaction.user.id, token);
        const servers = await scanUser(interaction.user.id, token, false);
        const voiceRows = interaction.guildId && servers.length
          ? [actionRow(voiceServerSelect(interaction.user.id, servers))]
          : [];
        await interaction.editReply({
          flags: MessageFlags.IsComponentsV2,
          components: [v2Card("## ✅ Nitrado-Konto verbunden\nDein Token wurde von Nitrado bestätigt und verschlüsselt gespeichert. **" +
            servers.length + "** Gameserver in **" + services.length + "** Services erkannt.\n\nDie Steuerzentrale wird dir per Direktnachricht geschickt." +
            (voiceRows.length ? "\n\n**Optional:** Verknüpfe hier einen Discord-Sprachkanal mit einem deiner Server." : ""),
            0x57F287, voiceRows)]
        });
        try {
          await sendControlPanel(interaction.user.id);
        } catch (dmError) {
          console.warn("[DM] Steuerzentrale konnte nicht gesendet werden: " + dmError.message);
          await interaction.followUp({
            content: "Dein Nitrado-Konto wurde gespeichert. Aktiviere Direktnachrichten von Servermitgliedern, damit ich dir die private Steuerzentrale senden kann.",
            flags: MessageFlags.Ephemeral
          }).catch(() => {});
        }
      } catch (error) {
        console.error("[Token] Verbindung fehlgeschlagen für Discord-Nutzer " + interaction.user.id + ": " + error.message);
        await interaction.editReply({
          flags: MessageFlags.IsComponentsV2,
          components: [v2Card("## ❌ Nitrado-Konto konnte nicht verbunden werden\nNitrado hat den Token nicht bestätigt. Prüfe den Langzeit-Token und versuche es erneut. Er wurde nicht gespeichert.", 0xED4245)]
        });
      }
      return;
    }

    if (interaction.customId.startsWith("n:groupmodal:")) {
      const [, , ownerId, serviceId] = interaction.customId.split(":");
      if (ownerId !== interaction.user.id) {
        await interaction.reply({ content: "Diese Einstellung gehört einem anderen Nutzer.", flags: MessageFlags.Ephemeral });
        return;
      }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        if (!state.serversByUser[ownerId]?.[serviceId]) throw new Error("Server gehört nicht zu deinem Nitrado-Konto.");
        const group = interaction.fields.getTextInputValue("group-name").trim();
        const prefs = prefsFor(ownerId);
        if (group) prefs.groups[serviceId] = group;
        else delete prefs.groups[serviceId];
        saveState(state);
        await interaction.editReply({ content: group ? "Servergruppe gespeichert: " + group : "Servergruppe entfernt." });
      } catch (error) {
        await interaction.editReply({ content: "Gruppe konnte nicht gespeichert werden: " + String(error.message || error).slice(0, 500) });
      }
      return;
    }

    if (interaction.customId.startsWith("n:thresholdmodal:")) {
      const [, , ownerId, serviceId] = interaction.customId.split(":");
      if (ownerId !== interaction.user.id) {
        await interaction.reply({ content: "Diese Einstellung gehört einem anderen Nutzer.", flags: MessageFlags.Ephemeral });
        return;
      }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        if (!state.serversByUser[ownerId]?.[serviceId]) throw new Error("Server gehört nicht zu deinem Nitrado-Konto.");
        const raw = interaction.fields.getTextInputValue("player-threshold").trim();
        if (!/^\d{1,3}$/.test(raw)) throw new Error("Bitte eine ganze Zahl zwischen 0 und 999 eingeben.");
        const value = Number(raw);
        if (value === 0) delete prefsFor(ownerId).playerThresholds[serviceId];
        else prefsFor(ownerId).playerThresholds[serviceId] = value;
        saveState(state);
        await interaction.editReply({ content: value === 0 ? "Spieler-Grenzwert deaktiviert." : "Spieler-Grenzwert auf " + value + " gesetzt. Du erhältst eine DM, wenn die Spielerzahl diesen Wert erreicht." });
      } catch (error) {
        await interaction.editReply({ content: "Spieler-Grenzwert konnte nicht gespeichert werden: " + String(error.message || error).slice(0, 500) });
      }
      return;
    }

    if (interaction.customId.startsWith("n:settingmodal:")) {
      const [, , ownerId, serviceId] = interaction.customId.split(":");
      if (ownerId !== interaction.user.id) {
        await interaction.reply({ content: "Diese Einstellung gehört einem anderen Nutzer.", flags: MessageFlags.Ephemeral });
        return;
      }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        const token = getNitradoTokenForUser(ownerId);
        const servers = await discoverNitradoServers(token, []);
        if (!servers.some(server => server.id === serviceId)) throw new Error("Server nicht gefunden.");
        const category = interaction.fields.getTextInputValue("setting-category").trim();
        const key = interaction.fields.getTextInputValue("setting-key").trim();
        const value = interaction.fields.getTextInputValue("setting-value").trim();
        await updateGameServerSetting(token, serviceId, { category, key, value });
        await interaction.editReply({ content: "Die Einstellung wurde an Nitrado gesendet. Überprüfe den Wert im Nitrado-Webinterface; manche Änderungen benötigen einen Neustart." });
      } catch (error) {
        await interaction.editReply({ content: "Einstellung konnte nicht geändert werden: " + String(error.message || error).slice(0, 700) });
      }
      return;
    }
  }
});

process.on("unhandledRejection", error => console.error("[Unhandled]", error));
client.login(discordToken);

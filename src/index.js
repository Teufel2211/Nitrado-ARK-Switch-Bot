import "dotenv/config";
import { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, ContainerBuilder, MessageFlags, ActivityType, ChannelType, PermissionsBitField } from "discord.js";
import { discoverNitradoServers, applyPlatformOverride } from "./nitrado.js";
import { loadState, saveState } from "./state.js";

for (const key of ["DISCORD_TOKEN", "NITRADO_TOKEN"]) {
  if (!process.env[key]?.trim()) throw new Error("Fehlende Umgebungsvariable: " + key);
}
const discordToken = process.env.DISCORD_TOKEN.trim();
const nitradoToken = process.env.NITRADO_TOKEN.trim();
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const state = loadState();
state.servers ??= {};
state.platformOverrides ??= {};
state.guildChannels ??= {};
const configuredIds = (process.env.NITRADO_SERVICE_IDS || "").split(",").map(x => x.trim()).filter(Boolean);
const pollSeconds = Math.max(30, Number(process.env.POLL_INTERVAL_SECONDS || 60));
const channelName = (process.env.STATUS_CHANNEL_NAME || "nitrado-status").toLowerCase();
const platformOverride = (process.env.ARK_PLATFORM_OVERRIDE || "auto").toLowerCase();
const tick = String.fromCharCode(96);

const commands = [
  new SlashCommandBuilder().setName("nitrado").setDescription("Nitrado-Server verwalten")
    .addSubcommand(s => s.setName("scan").setDescription("Nitrado-Dienste neu erkennen"))
    .addSubcommand(s => s.setName("status").setDescription("Alle erkannten Server anzeigen"))
    .addSubcommand(s => s.setName("switch").setDescription("Zeigt erkannte Nintendo-Switch-ARK-Server"))
    .addSubcommand(s => s.setName("watch").setDescription("Diesen Kanal für Statusmeldungen verwenden"))
].map(c => c.toJSON());

function v2Card(markdown, accentColor = 0x5865F2) {
  return new ContainerBuilder().setAccentColor(accentColor).addTextDisplayComponents(text => text.setContent(markdown));
}
function serverCard(server) {
  const status = server.error ? "⚠️ API-Fehler" : server.status === "started" ? "🟢 Online" : server.status === "stopped" ? "🔴 Offline" : server.status === "restarting" ? "🟠 Neustart" : "⚪ " + server.status;
  const platform = server.platform === "switch" ? "Nintendo Switch" : server.platform === "other" ? "Andere / nicht Switch" : "Nicht eindeutig erkannt";
  const address = server.port ? (server.ip || "?") + ":" + server.port : (server.ip || "—");
  const details = [
    "## 🦖 " + (server.name || "Unbenannter Server"),
    "**Plattform:** " + platform,
    "**Spiel:** " + (server.game || "—"),
    "",
    "**Status:** " + status,
    "**Spieler:** " + (server.players == null ? "—" : server.players) + " / " + (server.slots == null ? "—" : server.slots),
    "**Adresse:** " + tick + address + tick,
    "**Karte:** " + (server.map || "—"),
    "**Nitrado Service-ID:** " + tick + server.id + tick,
    ...(server.error ? ["", "**Fehler:** " + String(server.error).slice(0, 700)] : []),
    "",
    "-# Datenquelle: Nitrado API"
  ].join("\n");
  return v2Card(details, server.error ? 0xED4245 : server.platform === "switch" ? 0xE60012 : 0x5865F2);
}
function signature(server) {
  return JSON.stringify({ game: server.game, status: server.status, platform: server.platform, ip: server.ip, port: server.port, name: server.name });
}
async function findOrCreateStatusChannel(guild) {
  const existingId = state.guildChannels[guild.id];
  if (existingId) {
    const existing = await guild.channels.fetch(existingId).catch(() => null);
    if (existing?.isTextBased()) return existing;
  }
  const existingByName = guild.channels.cache.find(channel => channel.type === ChannelType.GuildText && channel.name === channelName);
  if (existingByName) {
    state.guildChannels[guild.id] = existingByName.id;
    saveState(state);
    return existingByName;
  }
  const me = guild.members.me;
  if (me?.permissions.has(PermissionsBitField.Flags.ManageChannels)) {
    try {
      const created = await guild.channels.create({
        name: channelName, type: ChannelType.GuildText,
        topic: "Automatische Nitrado-Serverstatus- und Wechselmeldungen",
        reason: "Automatische Einrichtung durch den Nitrado ARK Switch Bot"
      });
      state.guildChannels[guild.id] = created.id;
      saveState(state);
      await created.send({ flags: MessageFlags.IsComponentsV2, components: [
        v2Card("## 🦖 Nitrado-Überwachung eingerichtet\nDieser Kanal meldet automatisch erkannte Server-, Status-, Spiel- und Plattformänderungen.", 0x57F287)
      ] }).catch(console.error);
      console.log("[" + guild.name + "] Statuskanal erstellt: #" + created.name);
      return created;
    } catch (error) {
      console.error("[" + guild.name + "] Statuskanal konnte nicht erstellt werden:", error.message);
    }
  }
  const fallback = guild.channels.cache.find(channel => channel.type === ChannelType.GuildText &&
    channel.permissionsFor(me)?.has([PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages]));
  if (fallback) {
    state.guildChannels[guild.id] = fallback.id;
    saveState(state);
    console.warn("[" + guild.name + "] Kein Kanal erstellbar; verwende #" + fallback.name + ". Bot benötigt 'Kanäle verwalten' für automatische Kanalerstellung.");
    return fallback;
  }
  console.warn("[" + guild.name + "] Kein verwendbarer Textkanal gefunden. Erteile dem Bot Kanalzugriff und starte ihn neu.");
  return null;
}
async function setupGuild(guild) {
  const rest = new REST({ version: "10" }).setToken(discordToken);
  await rest.put(Routes.applicationGuildCommands(client.user.id, guild.id), { body: commands });
  await findOrCreateStatusChannel(guild);
  console.log("[" + guild.name + "] Slash-Commands registriert.");
}
async function scan() {
  const found = await discoverNitradoServers(nitradoToken, configuredIds);
  return found.map(server => applyPlatformOverride(server, state.platformOverrides?.[server.id] || platformOverride));
}
async function getNotificationChannels() {
  const channels = [];
  for (const guild of client.guilds.cache.values()) {
    const channel = await findOrCreateStatusChannel(guild);
    if (channel?.isTextBased()) channels.push(channel);
  }
  return channels;
}
async function notifyChanges(servers) {
  const channels = await getNotificationChannels();
  for (const server of servers) {
    const previous = state.servers[server.id];
    const currentSig = signature(server);
    if (previous && previous.signature !== currentSig) {
      const old = previous.server || {};
      const details = [
        "## 🔄 Nitrado-Serveränderung erkannt",
        "**Server:** " + server.name,
        ...(old.status !== server.status ? ["**Status:** " + (old.status || "?") + " → " + server.status] : []),
        ...(old.game && old.game !== server.game ? ["**Spielwechsel:** " + old.game + " → " + server.game] : []),
        ...(old.platform && old.platform !== server.platform ? ["**Plattform:** " + old.platform + " → " + server.platform] : []),
        "**Service-ID:** " + tick + server.id + tick,
        "-# " + new Date().toLocaleString("de-DE")
      ].join("\n");
      for (const channel of channels) {
        await channel.send({ flags: MessageFlags.IsComponentsV2, components: [v2Card(details, 0xFEE75C)] })
          .catch(error => console.error("[Notify:" + channel.id + "]", error.message));
      }
    }
    state.servers[server.id] = { signature: currentSig, server };
  }
  saveState(state);
}
async function refreshPresence() {
  try {
    const servers = await scan();
    await notifyChanges(servers);
    const online = servers.filter(server => server.status === "started").length;
    client.user.setActivity(online + "/" + servers.length + " Nitrado-Server", { type: ActivityType.Watching });
  } catch (error) { console.error("[Polling]", error.message); }
}
client.once("ready", async () => {
  console.log("Eingeloggt als " + client.user.tag);
  for (const guild of client.guilds.cache.values()) {
    try { await setupGuild(guild); }
    catch (error) { console.error("[" + guild.name + "] Einrichtung fehlgeschlagen:", error.message); }
  }
  console.log("Automatische Discord-Einrichtung abgeschlossen. Nitrado-Überwachung gestartet (Components V2).");
  await refreshPresence();
  setInterval(refreshPresence, pollSeconds * 1000);
});
client.on("guildCreate", async guild => {
  try { await setupGuild(guild); }
  catch (error) { console.error("[" + guild.name + "] Einrichtung fehlgeschlagen:", error.message); }
});
client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "nitrado") return;
  await interaction.deferReply({ ephemeral: true });
  const replyCard = (markdown, accent = 0x5865F2) => interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: [v2Card(markdown, accent)] });
  try {
    const sub = interaction.options.getSubcommand();
    const servers = await scan();
    if (sub === "scan") {
      await notifyChanges(servers);
      return replyCard("## 🔎 Scan abgeschlossen\n**" + servers.length + "** Nitrado-Dienst(e) gefunden.", 0x57F287);
    }
    if (sub === "switch") {
      const switchServers = servers.filter(server => server.platform === "switch");
      if (!switchServers.length) return replyCard("## 🎮 Keine Switch-Server sicher erkannt\nWenn die API keine Plattformdaten liefert, kann die Erkennung nicht sicher sein. Du kannst ARK_PLATFORM_OVERRIDE=switch setzen.", 0xFEE75C);
      return interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: [
        v2Card("## 🎮 Nintendo-Switch-ARK-Server\n**" + switchServers.length + "** Server gefunden.", 0xE60012),
        ...switchServers.slice(0, 10).map(serverCard)
      ] });
    }
    if (sub === "watch") {
      state.guildChannels[interaction.guildId] = interaction.channelId;
      saveState(state);
      return replyCard("## 🔔 Überwachung aktiviert\nDieser Kanal erhält ab jetzt die automatischen Nitrado-Meldungen.", 0x57F287);
    }
    if (!servers.length) return replyCard("## Keine Nitrado-Dienste gefunden\nPrüfe, ob dein Nitrado-Langzeit-Token Zugriff auf deine Services hat.", 0xED4245);
    return interaction.editReply({ flags: MessageFlags.IsComponentsV2, components: [
      v2Card("## 🦖 Nitrado-Serverübersicht\n**" + servers.length + "** Dienst(e) gefunden.", 0x5865F2),
      ...servers.slice(0, 10).map(serverCard)
    ] });
  } catch (error) {
    console.error(error);
    return replyCard("## ❌ Fehler\n" + String(error.message || error).slice(0, 1500), 0xED4245);
  }
});
process.on("unhandledRejection", error => console.error("[Unhandled]", error));
client.login(discordToken);

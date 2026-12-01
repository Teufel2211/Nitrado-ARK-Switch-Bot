import "dotenv/config";
import {
  ActionRowBuilder,
  ActivityType,
  Client,
  GatewayIntentBits,
  MessageFlags,
  ModalBuilder,
  REST,
  Routes,
  SlashCommandBuilder,
  TextInputBuilder,
  TextInputStyle,
  ContainerBuilder
} from "discord.js";
import { discoverNitradoServers, applyPlatformOverride, getServices } from "./nitrado.js";
import {
  getNitradoTokenForUser,
  listNitradoTokenUserIds,
  loadState,
  saveNitradoTokenForUser,
  saveState
} from "./state.js";

if (!process.env.DISCORD_TOKEN?.trim()) {
  throw new Error("Fehlende Umgebungsvariable: DISCORD_TOKEN");
}
if (!process.env.TOKEN_ENCRYPTION_KEY?.trim()) {
  throw new Error("Fehlende Umgebungsvariable: TOKEN_ENCRYPTION_KEY");
}

const discordToken = process.env.DISCORD_TOKEN.trim();
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const state = loadState();
state.serversByUser ??= {};

const pollSeconds = Math.max(30, Number(process.env.POLL_INTERVAL_SECONDS || 60));
const platformOverride = (process.env.ARK_PLATFORM_OVERRIDE || "auto").toLowerCase();
const tick = String.fromCharCode(96);
let polling = false;

const commands = [
  new SlashCommandBuilder()
    .setName("nitrado")
    .setDescription("Verbinde dein persönliches Nitrado-Konto")
    .addSubcommand(subcommand =>
      subcommand
        .setName("token")
        .setDescription("Nitrado-Langzeit-Token privat eingeben oder aktualisieren")
    )
].map(command => command.toJSON());

function v2Card(markdown, accentColor = 0x5865F2) {
  return new ContainerBuilder()
    .setAccentColor(accentColor)
    .addTextDisplayComponents(text => text.setContent(markdown));
}

function serverCard(server) {
  const status = server.error
    ? "⚠️ API-Fehler"
    : server.status === "started"
      ? "🟢 Online"
      : server.status === "stopped"
        ? "🔴 Offline"
        : server.status === "restarting"
          ? "🟠 Neustart"
          : "⚪ " + server.status;
  const platform = server.platform === "switch"
    ? "Nintendo Switch"
    : server.platform === "other"
      ? "Andere / nicht Switch"
      : "Nicht eindeutig erkannt";
  const address = server.port
    ? (server.ip || "?") + ":" + server.port
    : (server.ip || "—");

  return v2Card([
    "## 🦖 " + (server.name || "Unbenannter Server"),
    "**Plattform:** " + platform,
    "**Spiel:** " + (server.game || "—"),
    "",
    "**Status:** " + status,
    "**Spieler:** " + (server.players == null ? "—" : server.players) + " / " + (server.slots == null ? "—" : server.slots),
    "**Adresse:** " + tick + address + tick,
    "**Karte:** " + (server.map || "—"),
    "**Nitrado Service-ID:** " + tick + server.id + tick,
    ...(server.error ? ["", "**Fehler:** " + String(server.error).slice(0, 500)] : []),
    "",
    "-# Diese Informationen sind nur für dein verbundenes Discord-Konto bestimmt."
  ].join("\n"), server.error ? 0xED4245 : server.platform === "switch" ? 0xE60012 : 0x5865F2);
}

function signature(server) {
  return JSON.stringify({
    game: server.game,
    status: server.status,
    platform: server.platform,
    ip: server.ip,
    port: server.port,
    name: server.name,
    players: server.players,
    slots: server.slots,
    map: server.map,
    error: server.error
  });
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

async function notifyUser(userId, server) {
  try {
    const user = await client.users.fetch(userId);
    await user.send({
      flags: MessageFlags.IsComponentsV2,
      components: [v2Card(
        "## 🔔 Änderung auf deinem Nitrado-Server\n" +
        "**Server:** " + (server.name || "Unbenannter Server") + "\n" +
        "**Spiel:** " + (server.game || "—") + "\n" +
        "**Status:** " + (server.status || "unbekannt") + "\n" +
        "**Adresse:** " + tick + (server.ip || "—") + (server.port ? ":" + server.port : "") + tick + "\n" +
        "-# " + new Date().toLocaleString("de-DE"),
        0xFEE75C
      )]
    });
  } catch (error) {
    console.warn("[DM] Benachrichtigung für Discord-Nutzer " + userId + " nicht zustellbar: " + error.message);
  }
}

async function scanUser(userId, token, sendChanges = true) {
  const servers = await discoverNitradoServers(token, []);
  const snapshots = state.serversByUser[userId] ?? {};
  const nextSnapshots = { ...snapshots };

  for (const rawServer of servers) {
    const server = applyPlatformOverride(rawServer, platformOverride);
    const previous = snapshots[server.id];
    const currentSignature = signature(server);

    if (sendChanges && previous && previous.signature !== currentSignature) {
      await notifyUser(userId, server);
    }

    nextSnapshots[server.id] = {
      signature: currentSignature,
      server,
      checkedAt: new Date().toISOString()
    };
  }

  state.serversByUser[userId] = nextSnapshots;
  saveState(state);
  return servers.map(server => applyPlatformOverride(server, platformOverride));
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
        await scanUser(userId, token, true);
      } catch (error) {
        console.error("[Polling] Fehler für Discord-Nutzer " + userId + ": " + error.message);
      }
    }

    client.user?.setActivity(
      userIds.length + " verbundene Nitrado-Konten",
      { type: ActivityType.Watching }
    );
  } finally {
    polling = false;
  }
}

async function registerGlobalCommand() {
  const rest = new REST({ version: "10" }).setToken(discordToken);
  await rest.put(Routes.applicationCommands(client.user.id), { body: commands });

  // Remove legacy guild-scoped command definitions from the previous single-user version.
  for (const guild of client.guilds.cache.values()) {
    try {
      await rest.put(Routes.applicationGuildCommands(client.user.id, guild.id), { body: [] });
    } catch (error) {
      console.warn("[Commands] Alte Guild-Commands konnten in " + guild.id + " nicht entfernt werden: " + error.message);
    }
  }

  console.log("Globaler Slash-Command /nitrado token registriert; alte Guild-Commands bereinigt.");
}

client.once("ready", async () => {
  console.log("Eingeloggt als " + client.user.tag);
  try {
    await registerGlobalCommand();
    console.log("Der Bot ist guild-übergreifend verfügbar. Nutzer verbinden ihre eigenen Nitrado-Konten.");
  } catch (error) {
    console.error("[Commands] Globale Registrierung fehlgeschlagen:", error.message);
  }

  await pollAllUsers();
  setInterval(pollAllUsers, pollSeconds * 1000);
});

client.on("interactionCreate", async interaction => {
  if (interaction.isChatInputCommand()) {
    if (interaction.commandName !== "nitrado" || interaction.options.getSubcommand() !== "token") return;
    await interaction.showModal(tokenModal());
    return;
  }

  if (!interaction.isModalSubmit() || interaction.customId !== "nitrado-token-modal") return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  try {
    const token = interaction.fields.getTextInputValue("nitrado-long-term-token").trim();
    if (token.length < 20) {
      await interaction.editReply({
        flags: MessageFlags.IsComponentsV2,
        components: [v2Card("## ❌ Token ungültig\nDer eingegebene Token ist zu kurz.", 0xED4245)]
      });
      return;
    }

    const services = await getServices(token);
    saveNitradoTokenForUser(interaction.user.id, token);
    const servers = await scanUser(interaction.user.id, token, false);

    const overview = servers.length
      ? servers.slice(0, 10).map(server =>
          "• **" + (server.name || "Nitrado-Server") + "** — " +
          (server.status === "started" ? "🟢 Online" : server.status === "stopped" ? "🔴 Offline" : "⚪ " + server.status)
        ).join("\n")
      : "Für dieses Nitrado-Konto wurden aktuell keine Server gefunden.";

    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: [v2Card(
        "## ✅ Nitrado-Konto verbunden\nDein Token wurde von Nitrado bestätigt und verschlüsselt gespeichert. Nur dein Discord-Konto ist diesem Token zugeordnet.\n\n**Gefundene Services:** " + services.length +
        "\n**Erkannte Gameserver:** " + servers.length + "\n\n" + overview +
        (servers.length > 10 ? "\n… und " + (servers.length - 10) + " weitere Server." : "") +
        "\n\n-# Statusänderungen werden dir privat per Direktnachricht gesendet.",
        0x57F287
      )]
    });
  } catch (error) {
    console.error("[Token] Verbindung fehlgeschlagen für Discord-Nutzer " + interaction.user.id + ": " + error.message);
    await interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: [v2Card(
        "## ❌ Nitrado-Konto konnte nicht verbunden werden\nNitrado hat den Token nicht bestätigt oder die Serverdaten konnten nicht geladen werden. Prüfe deinen Langzeit-Token und versuche es erneut. Der eingegebene Token wird nicht gespeichert.",
        0xED4245
      )]
    }).catch(() => {});
  }
});

process.on("unhandledRejection", error => console.error("[Unhandled]", error));
client.login(discordToken);

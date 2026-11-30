import "dotenv/config";
import {
  Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder,
  ContainerBuilder, TextDisplayBuilder, MessageFlags, ActivityType
} from "discord.js";
import { discoverNitradoServers, applyPlatformOverride } from "./nitrado.js";
import { loadState, saveState } from "./state.js";

const required = ["DISCORD_TOKEN", "NITRADO_TOKEN", "DISCORD_GUILD_ID"];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Fehlende Umgebungsvariable: ${key}`);
}
const token = process.env.NITRADO_TOKEN;
const guildId = process.env.DISCORD_GUILD_ID;
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const state = loadState();
const ids = (process.env.NITRADO_SERVICE_IDS || "").split(",").map(x => x.trim()).filter(Boolean);
const pollSeconds = Math.max(30, Number(process.env.POLL_INTERVAL_SECONDS || 60));
const statusChannelId = process.env.STATUS_CHANNEL_ID || "";
const platformOverride = (process.env.ARK_PLATFORM_OVERRIDE || "auto").toLowerCase();

const commands = [
  new SlashCommandBuilder().setName("nitrado").setDescription("Nitrado-Server verwalten")
    .addSubcommand(s => s.setName("scan").setDescription("Nitrado-Dienste neu erkennen"))
    .addSubcommand(s => s.setName("status").setDescription("Alle erkannten Server anzeigen"))
    .addSubcommand(s => s.setName("switch").setDescription("Zeigt erkannte Nintendo-Switch-ARK-Server"))
    .addSubcommand(s => s.setName("watch").setDescription("Automatische Statusmeldungen aktivieren"))
].map(c => c.toJSON());

async function scan() {
  const found = await discoverNitradoServers(token, ids);
  return found.map(server => {
    const override = state.platformOverrides?.[server.id] || platformOverride;
    return applyPlatformOverride(server, override);
  });
}

// Discord Components V2: Containers replace classic embeds.
function v2Card(markdown, accentColor = 0x5865F2) {
  return new ContainerBuilder()
    .setAccentColor(accentColor)
    .addTextDisplayComponents(text => text.setContent(markdown));
}

function serverCard(server) {
  const status = server.error ? "⚠️ API-Fehler" :
    server.status === "started" ? "🟢 Online" :
    server.status === "stopped" ? "🔴 Offline" :
    server.status === "restarting" ? "🟠 Neustart" : `⚪ ${server.status}`;
  const platform = server.platform === "switch" ? "Nintendo Switch" :
    server.platform === "other" ? "Andere / nicht Switch" : "Nicht eindeutig erkannt";
  const address = server.port ? `${server.ip || "?"}:${server.port}` : (server.ip || "—");
  const details = [
    `## 🦖 ${server.name || "Unbenannter Server"}`,
    `**Plattform:** ${platform}`,
    `**Spiel:** ${server.game || "—"}`,
    "",
    `**Status:** ${status}`,
    `**Spieler:** ${server.players == null ? "—" : server.players} / ${server.slots == null ? "—" : server.slots}`,
    `**Adresse:** \`${address}\``,
    `**Karte:** ${server.map || "—"}`,
    `**Nitrado Service-ID:** \`${server.id}\``,
    ...(server.error ? ["", `**Fehler:** ${String(server.error).slice(0, 700)}`] : []),
    "",
    "-# Datenquelle: Nitrado API"
  ].join("\n");
  return v2Card(details, server.error ? 0xED4245 : server.platform === "switch" ? 0xE60012 : 0x5865F2);
}

function signature(s) {
  return JSON.stringify({ game: s.game, status: s.status, platform: s.platform, ip: s.ip, port: s.port });
}

async function notifyChanges(servers) {
  const targetChannelId = state.statusChannelId || statusChannelId;
  const channel = targetChannelId ? await client.channels.fetch(targetChannelId).catch(() => null) : null;
  for (const server of servers) {
    const previous = state.servers[server.id];
    const currentSig = signature(server);
    if (previous && previous.signature !== currentSig && channel?.isTextBased()) {
      const old = previous.server || {};
      const gameChanged = old.game && old.game !== server.game;
      const platformChanged = old.platform && old.platform !== server.platform;
      let details = [
        "## 🔄 Nitrado-Serveränderung erkannt",
        `**Server:** ${server.name}`,
        `**Status:** ${old.status || "?"} → ${server.status}`,
        ...(gameChanged ? [`**Spielwechsel:** ${old.game} → ${server.game}`] : []),
        ...(platformChanged ? [`**Plattform:** ${old.platform} → ${server.platform}`] : []),
        `**Service-ID:** \`${server.id}\``,
        `-# ${new Date().toLocaleString("de-DE")}`
      ].join("\n");
      await channel.send({
        flags: MessageFlags.IsComponentsV2,
        components: [v2Card(details, 0xFEE75C)]
      }).catch(console.error);
    }
    state.servers[server.id] = { signature: currentSig, server };
  }
  saveState(state);
}

async function refreshPresence() {
  try {
    const servers = await scan();
    await notifyChanges(servers);
    const online = servers.filter(s => s.status === "started").length;
    client.user.setActivity(`${online}/${servers.length} Nitrado-Server`, { type: ActivityType.Watching });
  } catch (error) {
    console.error("[Polling]", error.message);
  }
}

client.once("ready", async () => {
  console.log(`Eingeloggt als ${client.user.tag}`);
  const rest = new REST({ version: "10" }).setToken(process.env.DISCORD_TOKEN);
  await rest.put(Routes.applicationGuildCommands(client.user.id, guildId), { body: commands });
  console.log("Slash-Commands registriert. Nitrado-Überwachung gestartet (Components V2).");
  await refreshPresence();
  setInterval(refreshPresence, pollSeconds * 1000);
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "nitrado") return;
  await interaction.deferReply({ ephemeral: true });
  const replyCard = (markdown, accent = 0x5865F2) => interaction.editReply({
    flags: MessageFlags.IsComponentsV2,
    components: [v2Card(markdown, accent)]
  });
  try {
    const sub = interaction.options.getSubcommand();
    const servers = await scan();
    if (sub === "scan") {
      await notifyChanges(servers);
      return replyCard(`## 🔎 Scan abgeschlossen\n**${servers.length}** Nitrado-Dienst(e) gefunden.`, 0x57F287);
    }
    if (sub === "switch") {
      const switchServers = servers.filter(s => s.platform === "switch");
      if (!switchServers.length) return replyCard(
        "## 🎮 Keine Switch-Server sicher erkannt\nFalls dein ARK-Switch-Server in der Liste steht, aber die Plattform unbekannt ist, setze `ARK_PLATFORM_OVERRIDE=switch` oder nutze die ID-spezifische Konfiguration.",
        0xFEE75C
      );
      return interaction.editReply({
        flags: MessageFlags.IsComponentsV2,
        components: [
          v2Card(`## 🎮 Nintendo-Switch-ARK-Server\n**${switchServers.length}** Server gefunden.`, 0xE60012),
          ...switchServers.slice(0, 10).map(serverCard)
        ]
      });
    }
    if (sub === "watch") {
      state.watchEnabled = true;
      state.statusChannelId = interaction.channelId;
      saveState(state);
      return replyCard(`## 🔔 Überwachung aktiviert\nStatusmeldungen werden in diesem Kanal veröffentlicht.\n-# Gespeicherte Kanal-ID: ${interaction.channelId}`, 0x57F287);
    }
    if (!servers.length) return replyCard(
      "## Keine Nitrado-Dienste gefunden\nPrüfe deinen API-Token und `NITRADO_SERVICE_IDS`.",
      0xED4245
    );
    return interaction.editReply({
      flags: MessageFlags.IsComponentsV2,
      components: [
        v2Card(`## 🦖 Nitrado-Serverübersicht\n**${servers.length}** Dienst(e) gefunden.`, 0x5865F2),
        ...servers.slice(0, 10).map(serverCard)
      ]
    });
  } catch (error) {
    console.error(error);
    return replyCard(`## ❌ Fehler\n${String(error.message || error).slice(0, 1500)}`, 0xED4245);
  }
});

process.on("unhandledRejection", error => console.error("[Unhandled]", error));
client.login(process.env.DISCORD_TOKEN);

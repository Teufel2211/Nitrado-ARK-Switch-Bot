import "dotenv/config";
import {
  Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder,
  EmbedBuilder, ActivityType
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

function serverEmbed(server) {
  const status = server.error ? "API-Fehler" :
    server.status === "started" ? "🟢 Online" :
    server.status === "stopped" ? "🔴 Offline" :
    server.status === "restarting" ? "🟠 Neustart" : `⚪ ${server.status}`;
  const platform = server.platform === "switch" ? "Nintendo Switch" :
    server.platform === "other" ? "Andere / nicht Switch" : "Nicht eindeutig erkannt";
  return new EmbedBuilder().setColor(server.platform === "switch" ? 0xE60012 : 0x5865F2)
    .setTitle(`🦖 ${server.name}`).setDescription(`**Plattform:** ${platform}\n**Spiel:** ${server.game}`)
    .addFields(
      { name: "Status", value: status, inline: true },
      { name: "Spieler", value: server.players == null ? "—" : String(server.players), inline: true },
      { name: "Slots", value: server.slots == null ? "—" : String(server.slots), inline: true },
      { name: "Adresse", value: server.port ? `${server.ip}:${server.port}` : server.ip, inline: true },
      { name: "Karte", value: server.map, inline: true },
      { name: "Nitrado Service-ID", value: server.id, inline: true },
      ...(server.error ? [{ name: "Fehler", value: server.error.slice(0, 900) }] : [])
    ).setFooter({ text: "Datenquelle: Nitrado API" }).setTimestamp();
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
      let heading = "🔄 Nitrado-Serveränderung erkannt";
      let details = `**Server:** ${server.name}\n**Status:** ${old.status || "?"} → ${server.status}`;
      if (gameChanged) details += `\n**Spielwechsel:** ${old.game} → ${server.game}`;
      if (platformChanged) details += `\n**Plattform:** ${old.platform} → ${server.platform}`;
      await channel.send({ embeds: [new EmbedBuilder().setColor(0xFEE75C).setTitle(heading)
        .setDescription(details).addFields({ name: "Service-ID", value: server.id })
        .setTimestamp()] }).catch(console.error);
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
  console.log("Slash-Commands registriert. Nitrado-Überwachung gestartet.");
  await refreshPresence();
  setInterval(refreshPresence, pollSeconds * 1000);
});

client.on("interactionCreate", async interaction => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== "nitrado") return;
  await interaction.deferReply({ ephemeral: true });
  try {
    const sub = interaction.options.getSubcommand();
    const servers = await scan();
    if (sub === "scan") {
      await notifyChanges(servers);
      return interaction.editReply(`Scan abgeschlossen: **${servers.length}** Nitrado-Dienst(e) gefunden.`);
    }
    if (sub === "switch") {
      const switchServers = servers.filter(s => s.platform === "switch");
      if (!switchServers.length) return interaction.editReply(
        "Keine Nintendo-Switch-Server sicher erkannt. Falls dein ARK-Switch-Server in der Liste steht, aber die Plattform unbekannt ist, setze `ARK_PLATFORM_OVERRIDE=switch` oder nutze die ID-spezifische Konfiguration."
      );
      return interaction.editReply({ content: `Nintendo-Switch-ARK-Server: **${switchServers.length}**`, embeds: switchServers.slice(0, 10).map(serverEmbed) });
    }
    if (sub === "watch") {
      state.watchEnabled = true;
      state.statusChannelId = interaction.channelId;
      saveState(state);
      return interaction.editReply("Überwachung aktiviert. Für automatische Meldungen nach Neustarts muss `STATUS_CHANNEL_ID` gesetzt sein; danach den Bot neu starten.");
    }
    if (!servers.length) return interaction.editReply("Keine Nitrado-Dienste gefunden. Prüfe deinen API-Token und `NITRADO_SERVICE_IDS`.");
    return interaction.editReply({ content: `Gefundene Nitrado-Dienste: **${servers.length}**`, embeds: servers.slice(0, 10).map(serverEmbed) });
  } catch (error) {
    console.error(error);
    return interaction.editReply(`Fehler: ${error.message}`);
  }
});

process.on("unhandledRejection", error => console.error("[Unhandled]", error));
client.login(process.env.DISCORD_TOKEN);

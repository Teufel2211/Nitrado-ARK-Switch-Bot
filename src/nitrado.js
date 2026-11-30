const API = "https://api.nitrado.net";

async function apiRequest(token, path) {
  const response = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body?.message || body?.status || response.statusText;
    throw new Error(`Nitrado API ${response.status}: ${message}`);
  }
  return body;
}

export async function getServices(token) {
  const body = await apiRequest(token, "/services");
  return body?.data?.services ?? body?.services ?? [];
}

export async function getGameServer(token, serviceId) {
  const body = await apiRequest(token, `/services/${encodeURIComponent(serviceId)}/gameservers`);
  return body?.data?.gameserver ?? body?.gameserver ?? body?.data ?? {};
}

export async function discoverNitradoServers(token, configuredIds = []) {
  const services = await getServices(token);
  const selected = configuredIds.length
    ? services.filter(s => configuredIds.includes(String(s.id)))
    : services;

  const results = [];
  for (const service of selected) {
    const id = String(service.id);
    try {
      const details = await getGameServer(token, id);
      results.push(normalizeServer(service, details));
    } catch (error) {
      results.push(normalizeServer(service, {}, error.message));
    }
  }
  return results;
}

function first(...values) {
  return values.find(v => v !== undefined && v !== null && String(v).trim() !== "");
}

function normalizeServer(service, details, error = null) {
  const game = first(details.game, details.game_short, details.game_human,
    service.game, service.game_short, service.game_human, service.game_name, "Unbekannt");
  const status = first(details.status, service.status, "unknown");
  const query = details.query ?? service.query ?? {};
  const ip = first(query.ip, details.ip, service.ip, "—");
  const port = first(query.port, details.port, service.port, "");
  const name = first(details.name, details.game_name, service.details?.name,
    service.name, service.game_human, `Nitrado ${service.id}`);
  const slots = first(details.slots, service.slots, null);
  const players = first(query.player_current, details.players, details.player_current, null);
  const raw = JSON.stringify({ service, details }).toLowerCase();

  return {
    id: String(service.id),
    name: String(name),
    game: String(game),
    status: String(status).toLowerCase(),
    ip: String(ip),
    port: port ? String(port) : "",
    slots: slots == null ? null : Number(slots),
    players: players == null ? null : Number(players),
    platform: detectPlatform(raw),
    map: first(details.map, details.map_name, query.map, "Unbekannt"),
    error
  };
}

function detectPlatform(raw) {
  if (/(nintendo\s*switch|switch\s*edition|ark\s*switch|arkswitch)/i.test(raw)) return "switch";
  if (/(steam|epic|windows|xbox|playstation|ps4|ps5|asa|survival ascended)/i.test(raw)) return "other";
  return "unknown";
}

export function applyPlatformOverride(server, override) {
  if (override === "switch") return { ...server, platform: "switch" };
  if (override === "other") return { ...server, platform: "other" };
  return server;
}

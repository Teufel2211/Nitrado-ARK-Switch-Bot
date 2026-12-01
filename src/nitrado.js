const API = "https://api.nitrado.net";

async function apiRequest(token, path, { method = "GET", data = null } = {}) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json"
  };
  const options = { method, headers, signal: AbortSignal.timeout(20000) };

  if (data && method !== "GET") {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined && value !== null) params.set(key, String(value));
    }
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    options.body = params.toString();
  }

  const response = await fetch(`${API}${path}`, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body?.status === "error") {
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

export async function getGameServerStats(token, serviceId, hours = 24) {
  const body = await apiRequest(
    token,
    `/services/${encodeURIComponent(serviceId)}/gameservers/stats?hours=${Math.max(1, Math.min(168, Number(hours) || 24))}`
  );
  return body?.data?.stats ?? body?.stats ?? [];
}

export async function runServerAction(token, serviceId, action, gameKey = null) {
  const id = encodeURIComponent(serviceId);
  if (action === "start") {
    if (!gameKey) throw new Error("Nitrado hat für diesen Server keinen eindeutigen Game-Key geliefert. Start ist deshalb nicht verfügbar.");
    return apiRequest(token, `/services/${id}/gameservers/games/start`, {
      method: "POST",
      data: { game: gameKey }
    });
  }
  if (action === "stop") {
    return apiRequest(token, `/services/${id}/gameservers/stop`, {
      method: "POST",
      data: { message: "Serversteuerung über Discord", stop_message: "Der Server wird durch den Administrator gestoppt." }
    });
  }
  if (action === "restart") {
    return apiRequest(token, `/services/${id}/gameservers/restart`, {
      method: "POST",
      data: { message: "Serversteuerung über Discord", restart_message: "Der Server wird neu gestartet." }
    });
  }
  throw new Error("Unbekannte Serveraktion.");
}

export async function updateGameServerSetting(token, serviceId, { category, key, value }) {
  if (!category?.trim() || !key?.trim()) throw new Error("Kategorie und Einstellungsschlüssel sind erforderlich.");
  return apiRequest(token, `/services/${encodeURIComponent(serviceId)}/gameservers/settings`, {
    method: "POST",
    data: { category: category.trim(), key: key.trim(), value: String(value) }
  });
}

export async function discoverNitradoServers(token, configuredIds = []) {
  const services = await getServices(token);
  const selected = configuredIds.length
    ? services.filter(service => configuredIds.includes(String(service.id)))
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
  return values.find(value => value !== undefined && value !== null && String(value).trim() !== "");
}

function normalizeServer(service, details, error = null) {
  const game = first(
    details.game_human, service.game_human, details.game, service.game,
    details.game_name, service.game_name, details.game_short, service.game_short, "Unbekannt"
  );
  const gameKey = first(details.game_short, service.game_short, details.game, service.game, null);
  const status = first(details.status, service.status, "unknown");
  const query = details.query ?? service.query ?? {};
  const ip = first(query.ip, details.ip, service.ip, "—");
  const port = first(query.port, details.port, service.port, "");
  const name = first(
    details.name, details.game_name, service.details?.name,
    service.name, service.game_human, `Nitrado ${service.id}`
  );
  const slots = first(details.slots, service.slots, null);
  const players = first(query.player_current, details.players, details.player_current, null);
  const playerList = first(query.players, details.player_list, details.players_list, null);
  const raw = JSON.stringify({ service, details }).toLowerCase();

  return {
    id: String(service.id),
    name: String(name),
    game: String(game),
    gameKey: gameKey == null ? null : String(gameKey),
    status: String(status).toLowerCase(),
    ip: String(ip),
    port: port ? String(port) : "",
    slots: slots == null ? null : Number(slots),
    players: players == null ? null : Number(players),
    playerList: Array.isArray(playerList) ? playerList : null,
    platform: detectPlatform(raw),
    map: first(details.map, details.map_name, query.map, "Unbekannt"),
    error
  };
}

function detectPlatform(raw) {
  if (/(nintendo\\s*switch|switch\\s*edition|ark\\s*switch|arkswitch)/i.test(raw)) return "switch";
  if (/(steam|epic|windows|xbox|playstation|ps4|ps5|asa|survival ascended)/i.test(raw)) return "other";
  return "unknown";
}

export function applyPlatformOverride(server, override) {
  if (override === "switch") return { ...server, platform: "switch" };
  if (override === "other") return { ...server, platform: "other" };
  return server;
}

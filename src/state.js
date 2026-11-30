import fs from "node:fs";
import path from "node:path";

const FILE = path.resolve("data/state.json");

export function loadState() {
  try { return JSON.parse(fs.readFileSync(FILE, "utf8")); }
  catch { return { servers: {}, statusMessageId: null }; }
}

export function saveState(state) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(state, null, 2));
}

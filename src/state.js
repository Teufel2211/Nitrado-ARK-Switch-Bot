import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const DATA_DIR = path.resolve("data");
const STATE_FILE = path.join(DATA_DIR, "state.json");
const TOKEN_FILE = path.join(DATA_DIR, "user-tokens.json");

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function encryptionKey() {
  const encoded = process.env.TOKEN_ENCRYPTION_KEY?.trim();
  if (!encoded) {
    throw new Error("TOKEN_ENCRYPTION_KEY fehlt. Lege einen zufälligen 32-Byte-Schlüssel als Base64-Umgebungsvariable fest.");
  }
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY muss ein Base64-kodierter Schlüssel mit exakt 32 Bytes sein.");
  }
  return key;
}

function readTokenStore() {
  try {
    const store = JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8"));
    if (store.version !== 1 || !store.users || typeof store.users !== "object") {
      throw new Error("Ungültiges Token-Speicherformat.");
    }
    return store;
  } catch (error) {
    if (error.code === "ENOENT") return { version: 1, users: {} };
    throw error;
  }
}

function writeSecureJson(file, data) {
  ensureDataDir();
  const tempFile = file + ".tmp";
  fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), { mode: 0o600 });
  try { fs.chmodSync(tempFile, 0o600); } catch {}
  fs.renameSync(tempFile, file);
  try { fs.chmodSync(file, 0o600); } catch {}
}

export function loadState() {
  try {
    const state = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    state.serversByUser ??= {};
    return state;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { serversByUser: {} };
  }
}

export function saveState(state) {
  writeSecureJson(STATE_FILE, state);
}

export function listNitradoTokenUserIds() {
  return Object.keys(readTokenStore().users);
}

export function getNitradoTokenForUser(userId) {
  const entry = readTokenStore().users[String(userId)];
  if (!entry) return null;

  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    encryptionKey(),
    Buffer.from(entry.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(entry.tag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(entry.data, "base64")),
    decipher.final()
  ]);
  return decrypted.toString("utf8");
}

export function saveNitradoTokenForUser(userId, token) {
  const key = encryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(String(token), "utf8"),
    cipher.final()
  ]);
  const store = readTokenStore();
  store.users[String(userId)] = {
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    data: encrypted.toString("base64"),
    updatedAt: new Date().toISOString()
  };
  writeSecureJson(TOKEN_FILE, store);
}

export function cleanupLegacyGlobalData() {
  const legacyTokenFile = path.join(DATA_DIR, "nitrado-token.json");
  try {
    fs.unlinkSync(legacyTokenFile);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  try {
    const current = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    let changed = false;
    for (const key of ["servers", "statusMessageId", "guildChannels", "platformOverrides"]) {
      if (Object.hasOwn(current, key)) {
        delete current[key];
        changed = true;
      }
    }
    if (changed) writeSecureJson(STATE_FILE, current);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

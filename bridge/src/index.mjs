import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const PORT = Number(process.env.PORT || 10000);
const API_BASE_URL = (process.env.ZYELOE_API_BASE_URL || "").replace(/\/$/, "");
const PAIRING_CODE = process.env.ZYELOE_PAIRING_CODE || "";
const DEVICE_NAME = process.env.ZYELOE_DEVICE_NAME || "Bedrock bridge";
const DEVICE_ID = process.env.ZYELOE_DEVICE_ID || "";
const PLATFORM = process.env.ZYELOE_PLATFORM || "PC";
const TOKEN_FILE = process.env.ZYELOE_TOKEN_FILE || ".zyeloe-bridge-token.json";
const HEARTBEAT_MS = Number(process.env.ZYELOE_HEARTBEAT_MS || 30_000);

let bridgeToken = null;
let lastHeartbeatAt = null;
let lastError = null;

function json(res, statusCode, payload) {
  res.writeHead(statusCode, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(payload));
}

function startHttpServer() {
  const server = createServer((req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      json(res, 200, {
        status: "ok",
        service: "zyeloe-bridge",
        paired: Boolean(bridgeToken),
        apiConfigured: Boolean(API_BASE_URL),
        lastHeartbeatAt,
        lastError,
      });
      return;
    }

    if (req.method === "GET" && req.url === "/") {
      json(res, 200, { service: "zyeloe-bridge", health: "/health" });
      return;
    }

    json(res, 404, { error: "Not found" });
  });

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`[bridge] listening on port ${PORT}`);
  });
}

async function post(path, body) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${path} failed (${response.status}): ${data.error || "unknown error"}`);
  return data;
}

async function pair() {
  if (!API_BASE_URL) throw new Error("ZYELOE_API_BASE_URL is required");
  if (!PAIRING_CODE) throw new Error("ZYELOE_PAIRING_CODE is required for the first run");
  if (!DEVICE_ID) throw new Error("ZYELOE_DEVICE_ID is required");

  const result = await post("/api/game/pair", {
    pairingCode: PAIRING_CODE,
    deviceName: DEVICE_NAME,
    platform: PLATFORM,
    deviceId: DEVICE_ID,
  });

  bridgeToken = result.bridgeToken;
  await writeFile(
    TOKEN_FILE,
    JSON.stringify({ bridgeToken, deviceId: result.deviceId, pairedAt: new Date().toISOString() }, null, 2),
    { mode: 0o600 },
  );
  console.log(`[bridge] paired device ${result.deviceId}; token saved to ${TOKEN_FILE}`);
}

async function loadToken() {
  if (!existsSync(TOKEN_FILE)) return;
  const saved = JSON.parse(await readFile(TOKEN_FILE, "utf8"));
  if (typeof saved.bridgeToken === "string" && saved.bridgeToken.length > 0) bridgeToken = saved.bridgeToken;
}

async function heartbeat() {
  if (!bridgeToken) return;
  const result = await post("/api/game/heartbeat", { token: bridgeToken });
  if (!result.ok) throw new Error("Bridge token was rejected");
  lastHeartbeatAt = new Date().toISOString();
  lastError = null;
  console.log(`[bridge] heartbeat ok · device=${result.deviceId} · server=${result.serverAddress || "not configured"}`);
}

async function runBridge() {
  if (!API_BASE_URL) {
    lastError = "ZYELOE_API_BASE_URL is not configured";
    console.warn(`[bridge] ${lastError}; /health remains available`);
    return;
  }

  await loadToken();
  if (!bridgeToken && PAIRING_CODE) {
    try {
      await pair();
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      console.error(`[bridge] ${lastError}`);
    }
  }

  if (!bridgeToken) {
    lastError = "Bridge is waiting for a pairing code";
    console.warn(`[bridge] ${lastError}; set ZYELOE_PAIRING_CODE and restart`);
    return;
  }

  try {
    await heartbeat();
  } catch (error) {
    lastError = error instanceof Error ? error.message : String(error);
    console.error(`[bridge] ${lastError}`);
  }

  setInterval(async () => {
    try {
      await heartbeat();
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      console.error(`[bridge] ${lastError}`);
    }
  }, HEARTBEAT_MS);
}

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error("PORT must be a valid TCP port");
startHttpServer();
runBridge().catch(error => {
  lastError = error instanceof Error ? error.message : String(error);
  console.error(`[bridge] ${lastError}`);
});

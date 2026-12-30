import { createServer } from "node:http";
import next from "next";
import WebSocket, { WebSocketServer } from "ws";

const dev = process.argv.includes("--dev");
const hostname = process.env.BIND_HOST || "0.0.0.0";
const port = Number.parseInt(process.env.PORT || "3000", 10);
const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();
const clients = new Map();
const upgradedSockets = new Set();
const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

let upstream;
let upstreamSymbols = new Set();
let reconnectTimer;
let upstreamAuthFailed = false;
let shuttingDown = false;

function sendStatus(client, status, message) {
  if (client.readyState === WebSocket.OPEN) {
    client.send(JSON.stringify({ type: "connection", status, ...(message ? { message } : {}) }));
  }
}

function desiredSymbols() {
  return new Set([...clients.values()].flatMap((symbols) => [...symbols]));
}

function reconcileSubscriptions() {
  const desired = desiredSymbols();
  if (desired.size === 0) {
    upstreamSymbols = new Set();
    if (upstream?.readyState === WebSocket.OPEN) upstream.close(1000, "No active subscriptions");
    else if (upstream?.readyState === WebSocket.CONNECTING) upstream.terminate();
    return;
  }
  if (!process.env.FINNHUB_API_KEY) {
    for (const client of clients.keys()) sendStatus(client, "missing-key");
    return;
  }
  if (upstreamAuthFailed) {
    for (const client of clients.keys()) sendStatus(client, "error", "A Finnhub kapcsolat nem fogadta el a kulcsot.");
    return;
  }
  if (desired.size === 0) return;
  if (!upstream || upstream.readyState === WebSocket.CLOSED) {
    connectUpstream();
    return;
  }
  if (upstream.readyState !== WebSocket.OPEN) return;

  for (const symbol of upstreamSymbols) {
    if (!desired.has(symbol)) upstream.send(JSON.stringify({ type: "unsubscribe", symbol }));
  }
  for (const symbol of desired) {
    if (!upstreamSymbols.has(symbol)) upstream.send(JSON.stringify({ type: "subscribe", symbol }));
  }
  upstreamSymbols = desired;
}

function connectUpstream() {
  if (upstream && upstream.readyState !== WebSocket.CLOSED) return;
  const token = process.env.FINNHUB_API_KEY;
  if (!token || desiredSymbols().size === 0) return;

  for (const client of clients.keys()) sendStatus(client, "connecting");
  upstream = new WebSocket(`wss://ws.finnhub.io?token=${encodeURIComponent(token)}`);
  upstream.on("open", () => {
    upstreamSymbols = new Set();
    for (const symbol of desiredSymbols()) {
      upstream.send(JSON.stringify({ type: "subscribe", symbol }));
      upstreamSymbols.add(symbol);
    }
    for (const client of clients.keys()) sendStatus(client, "connected");
  });
  upstream.on("message", (data) => {
    for (const client of clients.keys()) {
      if (client.readyState === WebSocket.OPEN) client.send(data.toString());
    }
  });
  upstream.on("error", (error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Finnhub WebSocket error: ${message}`);
    if (/Unexpected server response: 40[13]/.test(message)) upstreamAuthFailed = true;
    for (const client of clients.keys()) sendStatus(client, "error", "A Finnhub kapcsolat hibát jelzett.");
  });
  upstream.on("close", () => {
    upstream = undefined;
    upstreamSymbols = new Set();
    for (const client of clients.keys()) sendStatus(client, "reconnecting");
    if (!shuttingDown && !upstreamAuthFailed && clients.size > 0 && desiredSymbols().size > 0) {
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connectUpstream, 3000);
      reconnectTimer.unref?.();
    }
  });
}

const server = createServer((request, response) => handle(request, response));
server.on("upgrade", (request, socket, head) => {
  upgradedSockets.add(socket);
  socket.once("close", () => upgradedSockets.delete(socket));
  const pathname = new URL(request.url || "/", `http://${request.headers.host || "localhost"}`).pathname;
  if (pathname !== "/api/market/ws") {
    app.getUpgradeHandler()(request, socket, head).catch((error) => {
      console.error("Next.js WebSocket upgrade failed:", error);
      socket.destroy();
    });
    return;
  }
  const origin = request.headers.origin;
  if (origin && new URL(origin).host !== request.headers.host) {
    socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
    socket.destroy();
    return;
  }
  wss.handleUpgrade(request, socket, head, (client) => wss.emit("connection", client, request));
});

wss.on("connection", (client) => {
  clients.set(client, new Set());
  sendStatus(client, process.env.FINNHUB_API_KEY ? "waiting" : "missing-key");
  client.on("message", (raw) => {
    try {
      const message = JSON.parse(raw.toString());
      if (message.type === "refresh") {
        if (upstream?.readyState === WebSocket.OPEN) {
          for (const symbol of desiredSymbols()) {
            upstream.send(JSON.stringify({ type: "unsubscribe", symbol }));
            upstream.send(JSON.stringify({ type: "subscribe", symbol }));
          }
        } else {
          reconcileSubscriptions();
        }
        return;
      }
      if (message.type !== "subscribe" || !Array.isArray(message.symbols)) return;
      const symbols = message.symbols
        .filter((symbol) => typeof symbol === "string")
        .map((symbol) => symbol.trim().toUpperCase())
        .filter((symbol) => /^[A-Z0-9._:-]{1,48}$/.test(symbol))
        .slice(0, 250);
      clients.set(client, new Set(symbols));
      reconcileSubscriptions();
    } catch {
      sendStatus(client, "error", "Érvénytelen előfizetési üzenet.");
    }
  });
  client.on("close", () => {
    clients.delete(client);
    reconcileSubscriptions();
  });
});

await app.prepare();
server.listen(port, hostname, () => {
  console.log(`> Investment app ready at http://localhost:${port}`);
  console.log(`> Finnhub market data ${process.env.FINNHUB_API_KEY ? "configured" : "not configured"}`);
});

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  clearTimeout(reconnectTimer);
  for (const client of clients.keys()) client.terminate();
  clients.clear();
  upstream?.close(1000, "Server shutdown");
  const shutdownTimeout = setTimeout(() => {
    server.closeAllConnections();
    for (const socket of upgradedSockets) socket.destroy();
    process.exit(0);
  }, 5000);
  shutdownTimeout.unref();
  try {
    const serverClosed = new Promise((resolve) => {
      if (!server.listening) return resolve();
      server.close(() => resolve());
    });
    server.closeAllConnections();
    for (const socket of upgradedSockets) socket.destroy();
    await serverClosed;
    await app.close();
    clearTimeout(shutdownTimeout);
    process.exit(0);
  } catch (error) {
    console.error("Server shutdown failed:", error);
    clearTimeout(shutdownTimeout);
    server.closeAllConnections();
    for (const socket of upgradedSockets) socket.destroy();
    process.exit(1);
  }
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

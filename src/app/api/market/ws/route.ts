import { upgradeWebSocket } from "@vercel/functions";
import { connection } from "next/server";
import WebSocket from "ws";

export const maxDuration = 300;

type ClientMessage = { type?: string; symbols?: unknown[] };
const clients = new Map<WebSocket, Set<string>>();
let upstream: WebSocket | undefined;
let upstreamSymbols = new Set<string>();
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let authFailed = false;

function sendStatus(client: WebSocket, status: string, message?: string) {
  if (client.readyState === WebSocket.OPEN) {
    client.send(JSON.stringify({ type: "connection", status, ...(message ? { message } : {}) }));
  }
}

function wantedSymbols() {
  return new Set([...clients.values()].flatMap((symbols) => [...symbols]));
}

function reconcile() {
  const desired = wantedSymbols();
  if (!desired.size) {
    upstreamSymbols = new Set();
    if (upstream?.readyState === WebSocket.OPEN) upstream.close(1000, "No active subscriptions");
    else if (upstream?.readyState === WebSocket.CONNECTING) upstream.terminate();
    return;
  }

  const token = process.env.FINNHUB_API_KEY;
  if (!token) {
    for (const client of clients.keys()) sendStatus(client, "missing-key");
    return;
  }
  if (authFailed) {
    for (const client of clients.keys()) sendStatus(client, "error", "A Finnhub kapcsolat nem fogadta el a kulcsot.");
    return;
  }
  if (!upstream || upstream.readyState === WebSocket.CLOSED) {
    connectUpstream(token);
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

function connectUpstream(token: string) {
  if (upstream && upstream.readyState !== WebSocket.CLOSED) return;
  for (const client of clients.keys()) sendStatus(client, "connecting");
  const socket = new WebSocket(`wss://ws.finnhub.io?token=${encodeURIComponent(token)}`);
  upstream = socket;
  socket.on("open", () => {
    upstreamSymbols = new Set();
    for (const symbol of wantedSymbols()) {
      socket.send(JSON.stringify({ type: "subscribe", symbol }));
      upstreamSymbols.add(symbol);
    }
    for (const client of clients.keys()) sendStatus(client, "connected");
  });
  socket.on("message", (data) => {
    for (const client of clients.keys()) {
      if (client.readyState === WebSocket.OPEN) client.send(data.toString());
    }
  });
  socket.on("error", (error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Finnhub WebSocket error:", message);
    if (/Unexpected server response: 40[13]/.test(message)) authFailed = true;
    for (const client of clients.keys()) sendStatus(client, "error", "A Finnhub kapcsolat hibát jelzett.");
  });
  socket.on("close", () => {
    if (upstream !== socket) return;
    upstream = undefined;
    upstreamSymbols = new Set();
    for (const client of clients.keys()) sendStatus(client, "reconnecting");
    if (!authFailed && clients.size && wantedSymbols().size) {
      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(() => connectUpstream(token), 3000);
      reconnectTimer.unref?.();
    }
  });
}

export async function GET() {
  await connection();
  return upgradeWebSocket((client) => {
    clients.set(client, new Set());
    sendStatus(client, process.env.FINNHUB_API_KEY ? "waiting" : "missing-key");
    client.on("message", (raw) => {
      try {
        const message = JSON.parse(raw.toString()) as ClientMessage;
        if (message.type === "refresh") {
          if (upstream?.readyState === WebSocket.OPEN) {
            for (const symbol of wantedSymbols()) {
              upstream.send(JSON.stringify({ type: "unsubscribe", symbol }));
              upstream.send(JSON.stringify({ type: "subscribe", symbol }));
            }
          } else reconcile();
          return;
        }
        if (message.type !== "subscribe" || !Array.isArray(message.symbols)) return;
        const symbols = message.symbols
          .filter((symbol): symbol is string => typeof symbol === "string")
          .map((symbol) => symbol.trim().toUpperCase())
          .filter((symbol) => /^[A-Z0-9._:-]{1,48}$/.test(symbol))
          .slice(0, 250);
        clients.set(client, new Set(symbols));
        reconcile();
      } catch {
        sendStatus(client, "error", "Érvénytelen előfizetési üzenet.");
      }
    });
    client.on("close", () => {
      clients.delete(client);
      reconcile();
    });
  }, { maxPayload: 16 * 1024 });
}

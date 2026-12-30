# folio. — Investment portfolio

## Local development

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Finnhub setup

1. Create a Finnhub account and copy the API key from its dashboard.
2. Copy `.env.example` to `.env.local`.
3. Set `FINNHUB_API_KEY` in `.env.local` to the key from your Finnhub account.
4. Restart `npm run dev`.

The API key is read by server code and is not sent to browser code. Local development uses the shared Finnhub WebSocket in `server.mjs`; Vercel uses the `/api/market/ws` WebSocket route. US stock quotes load on startup and every 24 hours, with a manual refresh button available in the app. Crypto and USD/HUF prices use Finnhub's WebSocket stream. The investment form searches Finnhub US stock symbols and Binance crypto pairs, then fills in their market symbol and name.

Finnhub documents its Trades WebSocket for US stocks, forex and crypto, and notes that one API key can open only one connection at a time. Access, symbol limits, and real-time availability depend on the Finnhub plan and the market. See the [Finnhub Trades WebSocket documentation](https://finnhub.io/docs/api/websocket-trades).

Vercel WebSockets require Fluid Compute. Vercel closes a connection when its Function reaches the configured maximum duration, so the browser reconnects and resubscribes automatically. Finnhub allows only one WebSocket connection per API key; multiple simultaneous Vercel Function instances may therefore compete for the same key.

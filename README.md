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

The API key is read by the Node server and Next.js API route. It is not sent to browser code. The Node server keeps one shared Finnhub WebSocket connection and relays trades to connected app sessions. US stock prices load on startup and every 24 hours, with a manual refresh button available in the app. Crypto and USD/HUF prices use Finnhub's WebSocket stream. The investment form searches Finnhub US stock symbols and Binance crypto pairs, then fills in their market symbol and name.

Finnhub documents its Trades WebSocket for US stocks, forex and crypto, and notes that one API key can open only one connection at a time. Access, symbol limits, and real-time availability depend on the Finnhub plan and the market. See the [Finnhub Trades WebSocket documentation](https://finnhub.io/docs/api/websocket-trades).

The WebSocket proxy requires a persistent Node.js server. A serverless-only deployment will need a separate persistent WebSocket service.

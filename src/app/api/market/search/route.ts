import { NextResponse } from "next/server";

type FinnhubSymbol = { description?: string; displaySymbol?: string; symbol?: string; type?: string };
type MarketAsset = { symbol: string; displaySymbol: string; description: string; kind: "Részvény" | "Crypto" };

let cryptoSymbolsCache: { expiresAt: number; symbols: FinnhubSymbol[] } | null = null;

export async function GET(request: Request) {
  const token = process.env.FINNHUB_API_KEY;
  if (!token) {
    return NextResponse.json({ error: "missing_api_key" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim();
  const type = url.searchParams.get("type");
  if (query.length < 2 || !["stock", "crypto"].includes(type || "")) {
    return NextResponse.json({ results: [] }, { headers: { "Cache-Control": "no-store" } });
  }

  try {
    let symbols: FinnhubSymbol[];
    if (type === "stock") {
      const response = await fetch(`https://finnhub.io/api/v1/search?q=${encodeURIComponent(query)}&exchange=US`, {
        headers: { "X-Finnhub-Token": token },
        cache: "no-store",
      });
      if (!response.ok) return NextResponse.json({ error: "finnhub_search_failed" }, { status: 502 });
      const payload = await response.json() as { result?: FinnhubSymbol[] };
      symbols = payload.result || [];
    } else {
      if (!cryptoSymbolsCache || cryptoSymbolsCache.expiresAt < Date.now()) {
        const response = await fetch("https://finnhub.io/api/v1/crypto/symbol?exchange=binance", {
          headers: { "X-Finnhub-Token": token },
          cache: "no-store",
        });
        if (!response.ok) return NextResponse.json({ error: "finnhub_search_failed" }, { status: 502 });
        cryptoSymbolsCache = { expiresAt: Date.now() + 6 * 60 * 60 * 1000, symbols: await response.json() as FinnhubSymbol[] };
      }
      const needle = query.toUpperCase();
      const aliases: Record<string, string> = { BITCOIN: "BTC", ETHEREUM: "ETH", SOLANA: "SOL", RIPPLE: "XRP", DOGECOIN: "DOGE" };
      const coin = aliases[needle] || needle;
      symbols = cryptoSymbolsCache.symbols.filter((item) => {
        const display = (item.displaySymbol || item.symbol || "").toUpperCase();
        const pair = display.split(/[/:]/);
        const quote = pair[1];
        const quoteIsFiat = ["USD", "USDT", "USDC"].includes(quote || "");
        const matches = `${item.description || ""} ${display} ${item.symbol || ""}`.toUpperCase().includes(needle) || pair[0] === coin;
        return quoteIsFiat && matches;
      }).sort((left, right) => {
        const rank = (item: FinnhubSymbol) => {
          const pair = (item.displaySymbol || item.symbol || "").toUpperCase().split(/[/:]/);
          return pair[0] === coin ? (pair[1] === "USDT" || pair[1] === "USD" ? 0 : 1) : 2;
        };
        return rank(left) - rank(right);
      });
    }

    const results: MarketAsset[] = symbols
      .filter((item) => item.symbol && (type !== "stock" || item.type?.toLowerCase().includes("common") || item.type?.toLowerCase().includes("stock") || !item.type))
      .map((item) => ({
        symbol: type === "crypto" && !item.symbol?.includes(":") ? `BINANCE:${item.symbol}` : item.symbol!,
        displaySymbol: item.displaySymbol || item.symbol!,
        description: item.description || item.displaySymbol || item.symbol!,
        kind: (type === "crypto" ? "Crypto" : "Részvény") as MarketAsset["kind"],
      }))
      .filter((item, index, list) => list.findIndex((other) => other.symbol === item.symbol) === index)
      .slice(0, 20);
    return NextResponse.json({ results }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "finnhub_search_unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

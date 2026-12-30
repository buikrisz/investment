import { NextResponse } from "next/server";

type FinnhubQuote = {
  c: number;
  d?: number;
  dp?: number;
  h?: number;
  l?: number;
  o?: number;
  pc?: number;
  t?: number;
};


export async function GET(request: Request) {
  const token = process.env.FINNHUB_API_KEY;
  if (!token) {
    return NextResponse.json({ error: "missing_api_key" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const url = new URL(request.url);
  const symbols = [...new Set((url.searchParams.get("symbols") || "").split(",").map((symbol) => symbol.trim().toUpperCase()))]
    .filter((symbol) => /^[A-Z0-9.^-]{1,15}$/.test(symbol))
    .slice(0, 20);
  if (symbols.length === 0) {
    return NextResponse.json({ quotes: {} }, { headers: { "Cache-Control": "no-store" } });
  }

  const results = await Promise.all(symbols.map(async (symbol) => {
    const response = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}`, {
      headers: { "X-Finnhub-Token": token },
      cache: "no-store",
    });
    if (!response.ok) return { symbol, errorStatus: response.status } as const;
    const quote = await response.json() as FinnhubQuote;
    return { symbol, quote } as const;
  }).map((request) => request.catch(() => null)));

  const quotes = Object.fromEntries(results.filter((entry): entry is { symbol: string; quote: FinnhubQuote } => entry !== null && "quote" in entry).map(({ symbol, quote }) => [symbol, quote]));
  if (Object.keys(quotes).length === 0 && results.some((entry) => entry !== null)) {
    const providerStatus = results.find((entry) => entry !== null && "errorStatus" in entry)?.errorStatus;
    return NextResponse.json({ error: "finnhub_request_failed", ...(providerStatus ? { providerStatus } : {}) }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ quotes }, { headers: { "Cache-Control": "no-store" } });
}

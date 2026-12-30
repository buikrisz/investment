import { connection, NextResponse } from "next/server";

const ORIGIN = "https://www.allampapir.hu";
const CACHE_MS = 4 * 60 * 60 * 1000;

type ApiRate = { name?: string; type?: string; rate?: string | number | null; rate_val?: number; validFrom?: string; validTo?: string | null; maturity?: string | null; tenor?: string | null; underIssue?: boolean };
type ApiQuote = { name?: string; securityType?: string; maturityDate?: string; issueDate?: string; currency?: string; askPrice?: string; bidPrice?: string; coupon?: string | number | null; coupon_val?: number; settleDate?: string };
type ApiRatePeriod = { validFrom?: string; validTo?: string | null; rate?: string | number | null; rate_val?: number };
type BondRatePeriod = { validFrom: string; validTo: string | null; rate: number };
export type BondProduct = {
  id: string;
  type: string;
  series: string;
  name: string;
  maturityDate: string | null;
  issueDate: string | null;
  currency: "HUF" | "EUR";
  currentPrice: number | null;
  rate: number | null;
  rateMin: number | null;
  rateMax: number | null;
  rateMode: "fixed" | "variable" | "stepped" | "discount";
  rateHistory: BondRatePeriod[];
  underIssue: boolean;
  tenor: string | null;
  updatedAt: string;
};

let cached: { products: BondProduct[]; updatedAt: string } | null = null;
let cachedAt = 0;

function parseNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const parsed = Number(value.replace(/\s/g, "").replace("%", "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function isoDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const dotted = value.match(/^(\d{4})\.(\d{2})\.(\d{2})$/);
  return dotted ? `${dotted[1]}-${dotted[2]}-${dotted[3]}` : value.slice(0, 10);
}

function parseRate(value: unknown, fallback?: number | null): { rate: number | null; min: number | null; max: number | null } {
  if (typeof value === "number") return { rate: value, min: value, max: value };
  const matches = typeof value === "string" ? value.match(/\d+[,.]?\d*/g)?.map((item) => Number(item.replace(",", "."))) ?? [] : [];
  const valid = matches.filter(Number.isFinite);
  if (valid.length >= 2 && /[-–]/.test(String(value))) return { rate: (valid[0] + valid[1]) / 2, min: Math.min(valid[0], valid[1]), max: Math.max(valid[0], valid[1]) };
  const single = valid[0] ?? fallback ?? null;
  return { rate: single, min: single, max: single };
}

async function postOfficial(path: string, token: string, cookie: string, body: unknown) {
  const response = await fetch(`${ORIGIN}/api/${path}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json", "X-CSRF-TOKEN": token, Cookie: cookie },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`Official bond source returned HTTP ${response.status}`);
  return response.json() as Promise<{ code?: number; data?: Record<string, unknown> }>;
}

async function fetchCatalog() {
  const csrfResponse = await fetch(`${ORIGIN}/api/csrf`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
  if (!csrfResponse.ok) throw new Error(`Official bond source CSRF request failed: ${csrfResponse.status}`);
  const csrfBody = await csrfResponse.json() as { data?: { token?: string } };
  const token = csrfBody.data?.token;
  const cookie = csrfResponse.headers.get("set-cookie")?.split(";")[0];
  if (!token || !cookie) throw new Error("Official bond source did not return a CSRF session.");

  const [interestBody, ...quoteBodies] = await Promise.all([
    postOfficial("retailInterest/get_all_data", token, cookie, {}),
    ...["MAPP", "MAP", "BABA", "DKJ", "EMAP"].map((paper) => postOfficial("networkRate/get_prices", token, cookie, { paper })),
  ]);
  const interest = Array.isArray(interestBody.data?.data) ? interestBody.data.data as ApiRate[] : [];
  const quotes = quoteBodies.flatMap((body) => Array.isArray(body.data?.data) ? body.data.data as ApiQuote[] : []);
  const today = new Date().toISOString().slice(0, 10);
  const todayDotted = today.replaceAll("-", ".");
  const products: BondProduct[] = [];

  for (const quote of quotes) {
    const maturityDate = isoDate(quote.maturityDate);
    if (!quote.name || !quote.securityType || !maturityDate || maturityDate < today) continue;
    const activeRates = interest.filter((item) => item.name === quote.name && item.type === quote.securityType && Boolean(item.validFrom) && item.validFrom! <= todayDotted && (!item.validTo || item.validTo >= todayDotted)).sort((a, b) => (b.validFrom ?? "").localeCompare(a.validFrom ?? ""));
    const rateRow = activeRates[0];
    const rateHistory: BondRatePeriod[] = interest
      .filter((item) => item.name === quote.name && item.type === quote.securityType && Boolean(item.validFrom))
      .flatMap((item) => {
        const validFrom = isoDate(item.validFrom);
        const parsed = parseRate(item.rate, parseNumber(item.rate_val)).rate;
        return validFrom && parsed !== null ? [{ validFrom, validTo: isoDate(item.validTo), rate: parsed }] : [];
      })
      .sort((a, b) => a.validFrom.localeCompare(b.validFrom));
    const rawRate = quote.coupon ?? rateRow?.rate ?? null;
    const parsedRate = parseRate(rawRate, parseNumber(rateRow?.rate_val));
    const price = [parseNumber(quote.askPrice), parseNumber(quote.bidPrice)].find((value): value is number => value !== null && value > 0) ?? null;
    const currency = quote.currency === "EUR" ? "EUR" : "HUF";
    const rateMode: BondProduct["rateMode"] = quote.securityType === "DKJ" ? "discount" : quote.securityType === "MÁP Plusz" ? "stepped" : quote.securityType === "FixMÁP" ? "fixed" : "variable";
    products.push({
      id: `${quote.securityType}:${quote.name}`,
      type: quote.securityType,
      series: quote.name,
      name: `${quote.securityType} · ${quote.name}`,
      maturityDate,
      issueDate: isoDate(quote.issueDate),
      currency,
      currentPrice: price === null ? null : price / 100,
      rate: parsedRate.rate,
      rateMin: parsedRate.min,
      rateMax: parsedRate.max,
      rateMode,
      rateHistory,
      underIssue: rateRow?.underIssue ?? true,
      tenor: rateRow?.tenor ?? null,
      updatedAt: quote.settleDate ?? today,
    });
  }
  const unique = [...new Map(products.map((item) => [item.id, item])).values()].sort((a, b) => a.maturityDate!.localeCompare(b.maturityDate!) || a.series.localeCompare(b.series));
  return { products: unique, updatedAt: new Date().toISOString() };
}

export async function GET() {
  await connection();
  try {
    if (cached && Date.now() - cachedAt < CACHE_MS) return NextResponse.json({ ...cached, cached: true });
    const result = await fetchCatalog();
    cached = result;
    cachedAt = Date.now();
    return NextResponse.json({ ...result, cached: false });
  } catch (error) {
    console.error("Bond catalog load failed:", error);
    if (cached) return NextResponse.json({ ...cached, cached: true, stale: true });
    return NextResponse.json({ error: "Az állampapír-katalógus most nem érhető el." }, { status: 503 });
  }
}

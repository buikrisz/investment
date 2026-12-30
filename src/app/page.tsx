"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import StyledSelect from "@/components/StyledSelect";
import AssetTypeIcon from "@/components/AssetTypeIcon";

type AssetKind = "Állampapír" | "Részvény" | "Crypto" | "Egyéb";
type Holding = {
  id: string;
  profile: string;
  name: string;
  ticker: string;
  marketSymbol?: string;
  kind: AssetKind;
  boughtAt: string;
  quantity: number;
  buyPrice: number;
  currentPrice: number;
  maturity?: string;
  status: "active" | "closed";
  taxExempt?: boolean;
  closedAt?: string;
  closedPrice?: number;
  bondType?: string;
  bondSeries?: string;
  bondRate?: number | null;
  bondRateMin?: number | null;
  bondRateMax?: number | null;
  bondRateMode?: "fixed" | "variable" | "stepped" | "discount";
  bondCurrency?: "HUF" | "EUR";
  recurringAmount?: number;
  recurringStartDate?: string;
  recurringEndDate?: string;
};

type AssetSummary = {
  key: string;
  name: string;
  ticker: string;
  marketSymbol?: string;
  kind: AssetKind;
  quantity: number;
  currentValue: number;
  costBasis: number;
  currentPrice: number;
  profiles: string[];
  currency: "HUF" | "EUR" | "USD";
};

const initialHoldings: Holding[] = [];
type MarketAsset = { symbol: string; displaySymbol: string; description: string; kind: "Részvény" | "Crypto" };
type BondProduct = { id: string; type: string; series: string; name: string; maturityDate: string | null; issueDate: string | null; currency: "HUF" | "EUR"; currentPrice: number | null; rate: number | null; rateMin: number | null; rateMax: number | null; rateMode: "fixed" | "variable" | "stepped" | "discount"; underIssue: boolean; tenor: string | null; updatedAt: string };

const money = (value: number, currency = "HUF") => new Intl.NumberFormat("hu-HU", { style: "currency", currency, maximumFractionDigits: currency === "HUF" ? 0 : 2 }).format(value);
const compactMoney = (value: number) => new Intl.NumberFormat("hu-HU", { notation: "compact", maximumFractionDigits: 1 }).format(value) + " Ft";
const compactUsd = (value: number) => value === 0 ? "$0" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(value);
const dateLabel = (value: string) => new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "short", day: "numeric" }).format(new Date(`${value}T12:00:00`));
const marketSymbol = (holding: Holding) => {
  if (holding.kind !== "Crypto") return (holding.marketSymbol || holding.ticker).trim().toUpperCase();
  const raw = (holding.marketSymbol || holding.ticker).trim().toUpperCase();
  const compact = raw.includes(":") ? raw.slice(raw.lastIndexOf(":") + 1) : raw;
  const pair = compact.replace(/[^A-Z0-9]/g, "");
  const normalizedPair = pair.endsWith("USDT") || pair.endsWith("USDC") ? pair : pair.endsWith("USD") ? `${pair.slice(0, -3)}USDT` : `${pair}USDT`;
  return `BINANCE:${normalizedPair}`;
};
const holdingAssetKey = (holding: Holding) => holding.kind === "Állampapír"
  ? `${holding.kind}:${holding.ticker.trim().toUpperCase() || holding.name.trim().toUpperCase()}:${holding.maturity || ""}`
  : `${holding.kind}:${marketSymbol(holding)}`;

function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const paths: Record<string, React.ReactNode> = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></>,
    chart: <><path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 6-7"/><path d="M16 6h4v4"/></>,
    wallet: <><rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 9h18M16 14h2"/><path d="M6 5V3h12v2"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    refresh: <><path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 2M4 16l2 2a7 7 0 0 0 12.5-3"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
    chevron: <path d="m7 10 5 5 5-5"/>,
    arrow: <><path d="M7 17 17 7M7 7h10v10"/></>,
    dots: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  };
  return <svg {...common} aria-hidden="true">{paths[name] ?? paths.grid}</svg>;
}

export default function Home() {
  const [profiles, setProfiles] = useState(["Saját portfólió"]);
  const [holdings, setHoldings] = useState(initialHoldings);
  const [livePrices, setLivePrices] = useState<Record<string, number>>({});
  const [profile, setProfile] = useState("Mindegyik profil");
  const [overviewKind, setOverviewKind] = useState<AssetKind | "Minden eszköz">("Minden eszköz");
  const [tab, setTab] = useState<"Összes" | AssetKind>("Összes");
  const [modal, setModal] = useState<"investment" | "profile" | "close" | "delete" | null>(null);
  const [closeTarget, setCloseTarget] = useState<Holding | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Holding | null>(null);
  const [closeForm, setCloseForm] = useState({ date: "", price: "" });
  const [saleTarget, setSaleTarget] = useState<AssetSummary | null>(null);
  const [saleProfile, setSaleProfile] = useState("Mindegyik profil");
  const [saleForm, setSaleForm] = useState({ date: "", quantity: "", price: "" });
  const [bondProducts, setBondProducts] = useState<BondProduct[]>([]);
  const [bondCatalogLoading, setBondCatalogLoading] = useState(false);
  const [bondCatalogError, setBondCatalogError] = useState("");
  const [bondSearch, setBondSearch] = useState("");
  const [bondTypeFilter, setBondTypeFilter] = useState("all");
  const [bondYearFilter, setBondYearFilter] = useState("all");
  const [ready, setReady] = useState(false);
  const [storageStatus, setStorageStatus] = useState<"connecting" | "saved" | "error">("connecting");
  const [newProfile, setNewProfile] = useState("");
  const [todayLabel, setTodayLabel] = useState("");
  const [feedStatus, setFeedStatus] = useState<"connecting" | "connected" | "missing-key" | "error" | "reconnecting" | "idle">("connecting");
  const [usdHufRate, setUsdHufRate] = useState<number | null>(null);
  const [eurHufRate, setEurHufRate] = useState<number | null>(null);
  const [assetQuery, setAssetQuery] = useState("");
  const [assetResults, setAssetResults] = useState<MarketAsset[]>([]);
  const [selectedAsset, setSelectedAsset] = useState<MarketAsset | null>(null);
  const [assetSearchLoading, setAssetSearchLoading] = useState(false);
  const [assetSearchError, setAssetSearchError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");
  const [lastRefreshed, setLastRefreshed] = useState<number | null>(null);
  const [listPage, setListPage] = useState(1);
  const marketSocket = useRef<WebSocket | null>(null);
  const currentPriceOf = useCallback((holding: Holding) => livePrices[marketSymbol(holding)] ?? holding.currentPrice, [livePrices]);
  const [form, setForm] = useState({ profile: "Saját portfólió", kind: "Állampapír" as AssetKind, name: "", ticker: "", marketSymbol: "", boughtAt: "", quantity: "", buyPrice: "", currentPrice: "", maturity: "", taxExempt: true, recurringAmount: "", recurringStartDate: "", recurringEndDate: "", bondProductId: "", bondType: "", bondSeries: "", bondRate: null as number | null, bondRateMin: null as number | null, bondRateMax: null as number | null, bondRateMode: "fixed" as BondProduct["rateMode"], bondCurrency: "HUF" as "HUF" | "EUR" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/portfolio", { cache: "no-store" });
        if (!response.ok) throw new Error("MongoDB load failed");
        const result = await response.json() as { portfolio: { profiles: string[]; holdings: Holding[] } | null };
        let nextProfiles = ["Saj?t portf?li?"];
        let nextHoldings: Holding[] = [];
        if (result.portfolio) {
          nextProfiles = result.portfolio.profiles;
          nextHoldings = result.portfolio.holdings;
        } else {
          const saved = localStorage.getItem("investment-dashboard-v1");
          if (saved) {
            try {
              const data = JSON.parse(saved) as { profiles?: string[]; holdings?: Holding[] };
              nextHoldings = (data.holdings || []).filter((item) => !["h1", "h2", "h3", "h4", "h5"].includes(item.id));
              if (data.profiles?.length) {
                const usedProfiles = new Set(nextHoldings.map((item) => item.profile));
                nextProfiles = [...new Set(["Saj?t portf?li?", ...data.profiles.filter((item) => item !== "Hossz? t?v" || usedProfiles.has(item))])];
              }
            } catch { /* Ignore malformed legacy browser data. */ }
          }
          const migrate = await fetch("/api/portfolio", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profiles: nextProfiles, holdings: nextHoldings }) });
          if (!migrate.ok) throw new Error("MongoDB migration failed");
        }
        if (!cancelled) {
          nextHoldings = nextHoldings.map((item) => ({ ...item, taxExempt: typeof item.taxExempt === "boolean" ? item.taxExempt : item.kind === "Állampapír" }));
          setProfiles(nextProfiles);
          setHoldings(nextHoldings);
          setForm((value) => ({ ...value, profile: nextProfiles.includes(value.profile) ? value.profile : nextProfiles[0] || "" }));
          setStorageStatus("saved");
        }
      } catch {
        if (!cancelled) setStorageStatus("error");
      } finally {
        if (!cancelled) {
          setForm((value) => ({ ...value, boughtAt: value.boughtAt || new Date().toISOString().slice(0, 10) }));
          setTodayLabel(new Intl.DateTimeFormat("hu-HU", { weekday: "long", year: "numeric", month: "long", day: "numeric" }).format(new Date()).toLocaleUpperCase("hu-HU"));
          setReady(true);
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("add") !== "bond") return;
    setForm((value) => ({ ...value, kind: "Állampapír", taxExempt: true }));
    setModal("investment");
    window.history.replaceState({}, "", window.location.pathname);
  }, []);

  useEffect(() => {
    if (!ready || storageStatus === "error") return;
    const timer = window.setTimeout(() => {
      void fetch("/api/portfolio", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profiles, holdings }) })
        .then((response) => { if (!response.ok) throw new Error("MongoDB save failed"); setStorageStatus("saved"); })
        .catch(() => setStorageStatus("error"));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [profiles, holdings, ready, storageStatus]);

  useEffect(() => {
    if (modal !== "investment" || form.kind !== "Állampapír" || bondProducts.length || bondCatalogLoading) return;
    let cancelled = false;
    setBondCatalogLoading(true);
    setBondCatalogError("");
    void fetch("/api/bonds/catalog", { cache: "no-store" }).then(async (response) => {
      const result = await response.json() as { products?: BondProduct[]; error?: string };
      if (!response.ok || !result.products) throw new Error(result.error || "Az állampapír-katalógus nem érhető el.");
      if (!cancelled) setBondProducts(result.products);
    }).catch((error) => {
      if (!cancelled) setBondCatalogError(error instanceof Error ? error.message : "Az állampapír-katalógus nem érhető el.");
    }).finally(() => { if (!cancelled) setBondCatalogLoading(false); });
    return () => { cancelled = true; };
  }, [modal, form.kind, bondProducts.length]);

  const selectedBondProduct = useMemo(() => bondProducts.find((item) => item.id === form.bondProductId) ?? null, [bondProducts, form.bondProductId]);
  const bondTypes = useMemo(() => [...new Set(bondProducts.map((item) => item.type))].sort((a, b) => a.localeCompare(b, "hu")), [bondProducts]);
  const bondYears = useMemo(() => [...new Set(bondProducts.flatMap((item) => item.maturityDate ? [item.maturityDate.slice(0, 4)] : []))].sort(), [bondProducts]);
  const filteredBondProducts = useMemo(() => {
    const query = bondSearch.trim().toLocaleLowerCase("hu");
    return bondProducts.filter((item) => (!query || `${item.type} ${item.series}`.toLocaleLowerCase("hu").includes(query)) && (bondTypeFilter === "all" || item.type === bondTypeFilter) && (bondYearFilter === "all" || item.maturityDate?.slice(0, 4) === bondYearFilter));
  }, [bondProducts, bondSearch, bondTypeFilter, bondYearFilter]);
  const bondSelectProducts = selectedBondProduct && !filteredBondProducts.some((item) => item.id === selectedBondProduct.id) ? [selectedBondProduct, ...filteredBondProducts] : filteredBondProducts;
  const watchSymbolsKey = useMemo(() => {
    const assets = holdings.filter((item) => item.status === "active" && (item.kind === "Részvény" || item.kind === "Crypto")).map(marketSymbol);
    if (modal === "investment" && selectedAsset) assets.push(selectedAsset.symbol);
    if (assets.length > 0) assets.push("OANDA:USD_HUF");
    if (holdings.some((item) => item.status === "active" && item.kind === "Állampapír" && item.bondCurrency === "EUR") || selectedBondProduct?.currency === "EUR") assets.push("OANDA:EUR_HUF");
    return [...new Set(assets.filter(Boolean))].join(",");
  }, [holdings, modal, selectedAsset, selectedBondProduct]);
  const stockSymbolsKey = useMemo(() => [...new Set(holdings.filter((item) => item.status === "active" && item.kind === "Részvény").map(marketSymbol).filter(Boolean))].join(","), [holdings]);

  const refreshStockQuotes = useCallback(async () => {
    if (!stockSymbolsKey) {
      setLastRefreshed(Date.now());
      return;
    }
    setRefreshing(true);
    setRefreshError("");
    try {
      const response = await fetch(`/api/market/quotes?symbols=${encodeURIComponent(stockSymbolsKey)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("A Finnhub quote kérés nem sikerült.");
      const result = await response.json() as { quotes?: Record<string, { c?: number }> };
      setLivePrices((prices) => {
        const next = { ...prices };
        for (const [symbol, quote] of Object.entries(result.quotes ?? {})) {
          if (typeof quote.c === "number" && quote.c > 0) next[symbol.toUpperCase()] = quote.c;
        }
        return next;
      });
      setLastRefreshed(Date.now());
    } catch (error) {
      setRefreshError(error instanceof Error ? error.message : "Az árfolyamfrissítés nem sikerült.");
    } finally {
      setRefreshing(false);
    }
  }, [stockSymbolsKey]);

  useEffect(() => {
    if (!ready || !stockSymbolsKey) return;
    void refreshStockQuotes();
    const timer = window.setInterval(() => void refreshStockQuotes(), 24 * 60 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [ready, refreshStockQuotes, stockSymbolsKey]);

  useEffect(() => {
    if (modal !== "investment" || form.kind === "Állampapír" || selectedAsset || assetQuery.trim().length < 2) {
      setAssetResults([]);
      setAssetSearchLoading(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setAssetSearchLoading(true);
      setAssetSearchError("");
      try {
        const type = form.kind === "Crypto" ? "crypto" : "stock";
        const response = await fetch(`/api/market/search?type=${type}&q=${encodeURIComponent(assetQuery.trim())}`, { signal: controller.signal, cache: "no-store" });
        const data = await response.json() as { results?: MarketAsset[]; error?: string };
        if (!response.ok) throw new Error(data.error === "missing_api_key" ? "A Finnhub API-kulcs hiányzik." : "A Finnhub keresés most nem érhető el.");
        setAssetResults(data.results || []);
      } catch (error) {
        if (!controller.signal.aborted) setAssetSearchError(error instanceof Error ? error.message : "A Finnhub keresés nem sikerült.");
      } finally {
        if (!controller.signal.aborted) setAssetSearchLoading(false);
      }
    }, 350);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [assetQuery, form.kind, modal, selectedAsset]);

  useEffect(() => {
    if (modal !== "investment" || selectedAsset?.kind !== "Részvény") return;
    const controller = new AbortController();
    fetch(`/api/market/quotes?symbols=${encodeURIComponent(selectedAsset.symbol)}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => response.ok ? await response.json() as { quotes?: Record<string, { c?: number }> } : null)
      .then((result) => {
        const price = result?.quotes?.[selectedAsset.symbol]?.c;
        if (typeof price === "number" && price > 0) setForm((value) => value.marketSymbol === selectedAsset.symbol ? { ...value, currentPrice: String(price) } : value);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [modal, selectedAsset]);

  useEffect(() => {
    if (!ready) return;
    if (!watchSymbolsKey) {
      setFeedStatus("idle");
      return;
    }
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    let disposed = false;
    let reconnectTimer: number | undefined;
    let retryDelay = 1000;
    let socket: WebSocket | null = null;
    const connect = () => {
      if (disposed) return;
      const current = new WebSocket(`${protocol}//${window.location.host}/api/market/ws`);
      socket = current;
      marketSocket.current = current;
      setFeedStatus("connecting");
      current.onopen = () => {
        retryDelay = 1000;
        current.send(JSON.stringify({ type: "subscribe", symbols: watchSymbolsKey.split(",") }));
      };
      current.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as { type?: string; status?: string; data?: Array<{ s?: string; p?: number }> };
          if (message.type === "connection") {
            if (message.status === "missing-key") setFeedStatus("missing-key");
            else if (message.status === "connected") setFeedStatus("connected");
            else if (message.status === "error") setFeedStatus("error");
            else setFeedStatus("connecting");
          }
          if (message.type === "trade" && Array.isArray(message.data)) {
            setLastRefreshed(Date.now());
            const fxTrade = message.data.find((entry) => entry.s?.toUpperCase() === "OANDA:USD_HUF");
            if (typeof fxTrade?.p === "number" && fxTrade.p > 0) setUsdHufRate(fxTrade.p);
            const eurTrade = message.data.find((entry) => entry.s?.toUpperCase() === "OANDA:EUR_HUF");
            if (typeof eurTrade?.p === "number" && eurTrade.p > 0) setEurHufRate(eurTrade.p);
            const selectedTrade = selectedAsset && message.data.find((entry) => entry.s?.toUpperCase() === selectedAsset.symbol.toUpperCase());
            if (selectedTrade && typeof selectedTrade.p === "number" && selectedTrade.p > 0) {
              setForm((value) => value.marketSymbol === selectedAsset?.symbol ? { ...value, currentPrice: String(selectedTrade.p) } : value);
            }
            setLivePrices((prices) => {
              let changed = false;
              const next = { ...prices };
              for (const trade of message.data ?? []) {
                const symbol = trade.s?.toUpperCase();
                if (!symbol || typeof trade.p !== "number" || trade.p <= 0 || next[symbol] === trade.p) continue;
                next[symbol] = trade.p;
                changed = true;
              }
              return changed ? next : prices;
            });
          }
        } catch { setFeedStatus("error"); }
      };
      current.onerror = () => setFeedStatus("error");
      current.onclose = () => {
        if (marketSocket.current === current) marketSocket.current = null;
        if (disposed) return;
        setFeedStatus("reconnecting");
        reconnectTimer = window.setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 30000);
      };
    };
    connect();
    return () => {
      disposed = true;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      if (marketSocket.current === socket) marketSocket.current = null;
      socket?.close();
    };
  }, [ready, selectedAsset, watchSymbolsKey]);

  const visible = useMemo(() => holdings.filter((item) => item.status === "active" && (profile === "Mindegyik profil" || item.profile === profile) && (overviewKind === "Minden eszköz" || item.kind === overviewKind)), [holdings, profile, overviewKind]);
  const assetSummaries = useMemo(() => {
    const groups = new Map<string, AssetSummary>();
    for (const item of holdings) {
      if (item.status !== "active" || (profile !== "Mindegyik profil" && item.profile !== profile) || (overviewKind !== "Minden eszköz" && item.kind !== overviewKind)) continue;
      const key = holdingAssetKey(item);
      const current = groups.get(key);
      if (current) {
        current.quantity += item.quantity;
        current.currentValue += item.quantity * currentPriceOf(item);
        current.costBasis += item.quantity * item.buyPrice;
        if (!current.profiles.includes(item.profile)) current.profiles.push(item.profile);
      } else {
        groups.set(key, { key, name: item.name, ticker: item.ticker, marketSymbol: item.kind === "Állampapír" ? undefined : marketSymbol(item), kind: item.kind, quantity: item.quantity, currentValue: item.quantity * currentPriceOf(item), costBasis: item.quantity * item.buyPrice, currentPrice: currentPriceOf(item), profiles: [item.profile], currency: item.kind === "Állampapír" ? item.bondCurrency ?? "HUF" : item.kind === "Egyéb" ? "HUF" : "USD" });
      }
    }
    return [...groups.values()].map((item) => ({ ...item, currentPrice: item.quantity ? item.currentValue / item.quantity : 0 })).sort((a, b) => a.name.localeCompare(b.name, "hu"));
  }, [holdings, profile, overviewKind, currentPriceOf]);
  const saleLots = saleTarget ? holdings.filter((item) => item.status === "active" && holdingAssetKey(item) === saleTarget.key && (saleProfile === "Mindegyik profil" || item.profile === saleProfile)).sort((a, b) => a.boughtAt.localeCompare(b.boughtAt) || a.id.localeCompare(b.id)) : [];
  const availableToSell = saleLots.reduce((sum, item) => sum + item.quantity, 0);
  const tableVisible = visible.filter((item) => tab === "Összes" || item.kind === tab);
  const pageCount = Math.max(1, Math.ceil(tableVisible.length / 10));
  const pageVisible = tableVisible.slice((listPage - 1) * 10, listPage * 10);

  useEffect(() => {
    if (listPage > pageCount) setListPage(pageCount);
  }, [listPage, pageCount]);
  const bonds = visible.filter((item) => item.kind === "Állampapír");
  const hufBondValue = bonds.filter((item) => item.bondCurrency !== "EUR").reduce((sum, item) => sum + item.quantity * currentPriceOf(item), 0);
  const eurBondValue = bonds.filter((item) => item.bondCurrency === "EUR").reduce((sum, item) => sum + item.quantity * currentPriceOf(item), 0);
  const marketItems = visible.filter((item) => item.kind === "Részvény" || item.kind === "Crypto");
  const otherItems = visible.filter((item) => item.kind === "Egyéb");
  const otherValue = otherItems.reduce((sum, item) => sum + item.quantity, 0);
  const stockItems = marketItems.filter((item) => item.kind === "Részvény");
  const cryptoItems = marketItems.filter((item) => item.kind === "Crypto");
  const stockValueUsd = stockItems.reduce((sum, item) => sum + item.quantity * currentPriceOf(item), 0);
  const cryptoValueUsd = cryptoItems.reduce((sum, item) => sum + item.quantity * currentPriceOf(item), 0);
  const marketValueUsd = stockValueUsd + cryptoValueUsd;
  const needsEurConversion = bonds.some((item) => item.bondCurrency === "EUR");
  const conversionReady = (marketItems.length === 0 || usdHufRate !== null) && (!needsEurConversion || eurHufRate !== null);
  const marketValueHuf = marketValueUsd * (usdHufRate || 0);
  const stockValueHuf = stockValueUsd * (usdHufRate || 0);
  const cryptoValueHuf = cryptoValueUsd * (usdHufRate || 0);
  const bondValue = hufBondValue + eurBondValue * (eurHufRate || 0);
  const allocation = [
    { key: "bond", label: "Állampapír", hufValue: bondValue, detail: `${bonds.length} pozíció`, color: "#68d59c" },
    { key: "stock", label: "Részvény", hufValue: stockValueHuf, detail: `${stockItems.length} pozíció`, color: "#87a9f3" },
    { key: "crypto", label: "Crypto", hufValue: cryptoValueHuf, detail: `${cryptoItems.length} pozíció`, color: "#e4b66c" },
    { key: "other", label: "Egyéb", hufValue: otherValue, detail: `${otherItems.length} tétel`, color: "#b19ae8" },
  ];
  const allocationTotal = allocation.reduce((sum, item) => sum + item.hufValue, 0);
  let allocationCursor = 0;
  const allocationGradient = allocation.map((item) => {
    const start = allocationCursor;
    allocationCursor += allocationTotal ? item.hufValue / allocationTotal * 100 : 0;
    return `${item.color} ${start}% ${allocationCursor}%`;
  }).join(", ");
  const totalInvested = bonds.reduce((sum, item) => sum + item.quantity * item.buyPrice * (item.bondCurrency === "EUR" ? (eurHufRate || 0) : 1), 0) + marketItems.reduce((sum, item) => sum + item.quantity * item.buyPrice * (usdHufRate || 0), 0) + otherValue;
  const currentValue = bondValue + marketValueHuf + otherValue;
  const gain = currentValue - totalInvested;

  function addHolding(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(form.quantity);
    const bought = form.kind === "Egyéb" ? 1 : Number(form.buyPrice);
    const current = form.kind === "Állampapír" || form.kind === "Egyéb" ? Number(form.currentPrice || form.buyPrice) : Number(form.currentPrice);
    const recurringAmount = Number(form.recurringAmount);
    if (!form.name.trim() || !amount || !bought) return;
    if (form.kind !== "Állampapír" && form.kind !== "Egyéb" && (!Number.isFinite(current) || current <= 0)) return;
    if (form.kind === "Egyéb" && (!Number.isFinite(amount) || amount <= 0)) return;
    if (form.recurringAmount && (!Number.isFinite(recurringAmount) || recurringAmount <= 0 || !form.recurringStartDate)) return;
    setHoldings((items) => [{ id: crypto.randomUUID(), profile: form.profile, name: form.name.trim(), ticker: form.ticker.trim().toUpperCase() || form.name.trim().slice(0, 5).toUpperCase(), ...(form.marketSymbol ? { marketSymbol: form.marketSymbol } : {}), kind: form.kind, boughtAt: form.boughtAt, quantity: form.kind === "Egyéb" ? amount : amount, buyPrice: form.kind === "Egyéb" ? 1 : bought, currentPrice: form.kind === "Egyéb" ? 1 : current, taxExempt: form.taxExempt, ...(recurringAmount > 0 && form.recurringStartDate ? { recurringAmount, recurringStartDate: form.recurringStartDate, ...(form.recurringEndDate ? { recurringEndDate: form.recurringEndDate } : {}) } : {}), ...(form.kind === "Állampapír" ? { bondType: form.bondType, bondSeries: form.bondSeries, bondRate: form.bondRate, bondRateMin: form.bondRateMin, bondRateMax: form.bondRateMax, bondRateMode: form.bondRateMode, bondCurrency: form.bondCurrency } : {}), ...(form.kind === "Állampapír" && form.maturity ? { maturity: form.maturity } : {}), status: "active" }, ...items]);
    setModal(null);
    setSelectedAsset(null);
    setAssetQuery("");
    setForm({ profile: form.profile, kind: form.kind, name: "", ticker: "", marketSymbol: "", boughtAt: new Date().toISOString().slice(0, 10), quantity: "", buyPrice: "", currentPrice: "", maturity: "", taxExempt: form.taxExempt, recurringAmount: "", recurringStartDate: "", recurringEndDate: "", bondProductId: "", bondType: "", bondSeries: "", bondRate: null, bondRateMin: null, bondRateMax: null, bondRateMode: "fixed", bondCurrency: "HUF" });
  }

  function executeSale(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saleTarget) return;
    const quantity = Number(saleForm.quantity);
    const salePrice = Number(saleForm.price);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > availableToSell || !Number.isFinite(salePrice) || salePrice < 0) return;
    let remaining = quantity;
    const next: Holding[] = [];
    for (const holding of holdings) {
      if (remaining > 1e-10 && holding.status === "active" && holdingAssetKey(holding) === saleTarget.key && (saleProfile === "Mindegyik profil" || holding.profile === saleProfile)) {
        const soldQuantity = Math.min(holding.quantity, remaining);
        const leftQuantity = holding.quantity - soldQuantity;
        remaining -= soldQuantity;
        const soldLot: Holding = { ...holding, id: leftQuantity > 1e-10 ? crypto.randomUUID() : holding.id, quantity: soldQuantity, currentPrice: salePrice, status: "closed", closedAt: saleForm.date, closedPrice: salePrice };
        if (leftQuantity > 1e-10) {
          next.push({ ...holding, quantity: leftQuantity });
          next.push(soldLot);
        } else {
          next.push(soldLot);
        }
      } else {
        next.push(holding);
      }
    }
    setHoldings(next);
    setSaleTarget(null);
    setSaleForm({ date: "", quantity: "", price: "" });
  }

  function chooseMarketAsset(asset: MarketAsset) {
    setSelectedAsset(asset);
    setAssetQuery(`${asset.description} · ${asset.displaySymbol}`);
    setAssetResults([]);
    setAssetSearchError("");
    setForm((value) => ({ ...value, name: asset.description, ticker: asset.displaySymbol, marketSymbol: asset.symbol, currentPrice: "" }));
  }

  function chooseBondProduct(product: BondProduct) {
    setForm((value) => ({ ...value, name: product.type, ticker: product.series, bondProductId: product.id, bondType: product.type, bondSeries: product.series, bondRate: product.rate, bondRateMin: product.rateMin, bondRateMax: product.rateMax, bondRateMode: product.rateMode, bondCurrency: product.currency, maturity: product.maturityDate ?? "", buyPrice: product.currentPrice === null ? "" : String(product.currentPrice), currentPrice: product.currentPrice === null ? "" : String(product.currentPrice) }));
  }

  async function forceRefresh() {
    setRefreshError("");
    const socket = marketSocket.current;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "refresh" }));
      setLastRefreshed(Date.now());
    }
    await refreshStockQuotes();
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#home"><span className="brand-mark"><span/><span/><span/></span><span>folio<span className="brand-period">.</span></span></a>
        <div className="nav-caption">MENÜ</div>
        <nav className="nav-list" aria-label="Fő navigáció">
          <a className="nav-item active" href="/"><Icon name="grid"/><span>Áttekintés</span></a>
          <a className="nav-item" href="/transactions"><Icon name="chart"/><span>Tranzakciók</span></a>
          <a className="nav-item" href="/bonds"><Icon name="wallet"/><span>Állampapírok</span></a>
          <a className="nav-item" href="/profiles"><span className="profile-nav-icon">P</span><span>Profilok</span></a>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note"><span className="live-dot"/><div><strong>Portfólió mentve</strong><small>Ez az eszközödön tárolódik</small></div></div>
          <div className="user-card"><div className="avatar">B</div><div className="user-info"><strong>Befektető</strong><small>Személyes fiók</small></div><button className="icon-button tiny" aria-label="További profilbeállítások"><Icon name="dots"/></button></div>
        </div>
      </aside>

      <section className="main-area" id="home">
        <header className="topbar"><div className="breadcrumb">Portfólió <span>/</span> <strong>Áttekintés</strong></div><div className="top-actions"><span className={`market-status ${storageStatus === "error" ? "error" : storageStatus === "connecting" ? "connecting" : "connected"}`}><i/>{storageStatus === "error" ? "MongoDB ment?si hiba" : storageStatus === "connecting" ? "MongoDB kapcsol?dik" : "MongoDB mentve"}</span><span className={`market-status ${feedStatus}`}><i/>{feedStatus === "connected" ? "Finnhub \u00e9l\u0151" : feedStatus === "missing-key" ? "API-kulcs sz\u00fcks\u00e9ges" : feedStatus === "error" ? "Adatkapcsolati hiba" : feedStatus === "idle" ? "Nincs k\u00f6vetett eszk\u00f6z" : "Finnhub kapcsol\u00f3dik"}</span><button className={`refresh-button ${refreshing ? "is-refreshing" : ""}`} onClick={forceRefresh} disabled={refreshing} title="Árfolyamok frissítése" aria-label="Árfolyamok frissítése"><Icon name="refresh" size={16}/><span>{refreshing ? "Frissítés…" : "Frissítés"}</span></button><button className="icon-button notification" aria-label="Értesítések"><Icon name="bell"/><i/></button><div className="top-avatar">B</div></div></header>
        <div className="content-wrap">
          <div className="page-heading"><div><div className="eyebrow">{todayLabel || "PORTFÓLIÓ ÁTTEKINTÉS"}</div><h1>Portfólió-összesítő</h1><p>Kövesd egy helyen, hogyan alakul a portfóliód.</p></div><button className="primary-button" onClick={() => setModal("investment")}><Icon name="plus" size={18}/> Befektetés hozzáadása</button></div>

          <div className="overview-toolbar"><StyledSelect className="profile-picker" ariaLabel="Portfólió nézet szűrése profil szerint" prefix={<><span className="filter-symbol">⌘</span><span>Profil</span></>} value={profile} options={[{ value: "Mindegyik profil", label: "Mindegyik profil" }, ...profiles.map((item) => ({ value: item, label: item }))]} onChange={(value) => { setProfile(value); setListPage(1); }}/><StyledSelect className="profile-picker kind-picker" ariaLabel="Portfólió nézet szűrése eszköztípus szerint" prefix={<span>Típus</span>} value={overviewKind} options={[{ value: "Minden eszköz", label: "Minden eszköz" }, ...(["Állampapír", "Részvény", "Crypto", "Egyéb"] as const).map((item) => ({ value: item, label: item }))]} onChange={(value) => { setOverviewKind(value as AssetKind | "Minden eszköz"); setListPage(1); }}/><button className="text-button" onClick={() => setModal("profile")}><Icon name="plus" size={16}/> Új profil</button><span className="updated-label">{refreshError || (marketItems.length && feedStatus === "connected" ? `Finnhub élő · frissítve ${new Intl.DateTimeFormat("hu-HU", { hour: "2-digit", minute: "2-digit" }).format(new Date(lastRefreshed ?? Date.now()))}` : lastRefreshed ? `Utolsó frissítés: ${new Intl.DateTimeFormat("hu-HU", { hour: "2-digit", minute: "2-digit" }).format(new Date(lastRefreshed))}` : marketItems.length ? "Finnhub élő kapcsolódás folyamatban" : stockSymbolsKey ? "Részvény: napi API-frissítés" : "Nincs aktív piaci eszköz")}</span></div>

          <section className="summary-grid" aria-label="Portfólió összesítő">
            <article className="summary-card total-card"><div className="card-top"><span>Aktív befektetések értéke</span><span className="card-icon dark"><Icon name="wallet" size={18}/></span></div><div className="metric-value">{conversionReady ? compactMoney(currentValue) : "USD/HUF árfolyamra vár"}</div><div className="metric-foot"><span className="positive-pill"><Icon name="arrow" size={13}/> {conversionReady && totalInvested ? `${(gain / totalInvested * 100).toFixed(2)}%` : "—"}</span><span>a bekerülési értékhez képest</span></div></article>
            <article className="summary-card"><div className="card-top"><span>Bekerülési érték</span><span className="card-icon"><Icon name="wallet" size={18}/></span></div><div className="metric-value">{conversionReady ? compactMoney(totalInvested) : "USD/HUF árfolyamra vár"}</div><div className="metric-foot muted">Aktív pozíciók összesen</div></article>
            <article className="summary-card"><div className="card-top"><span>Nem realizált eredmény</span><span className="card-icon green"><Icon name="chart" size={18}/></span></div><div className={`metric-value ${gain >= 0 ? "green-text" : "red-text"}`}>{conversionReady ? `${gain >= 0 ? "+" : "−"}${compactMoney(Math.abs(gain))}` : "—"}</div><div className="metric-foot"><span className={gain >= 0 ? "positive-text" : "negative-text"}>{gain >= 0 ? "▲" : "▼"} {conversionReady && totalInvested ? `${Math.abs(gain / totalInvested * 100).toFixed(2)}%` : "—"}</span><span> összesített változás</span></div></article>
          </section>

          <div className="dashboard-insights">
            <section className="allocation-card"><div className="insight-heading"><div><h2>Eszközosztályok · HUF</h2><p>Aktuális érték forintra számolva</p></div><span className="huf-badge">HUF</span></div><div className="allocation-content"><div className={`allocation-donut ${conversionReady && allocationTotal > 0 ? "" : "allocation-empty"}`} style={conversionReady && allocationTotal > 0 ? { background: `conic-gradient(${allocationGradient})` } : undefined}><div className="allocation-center"><small>ÖSSZESEN</small><strong>{conversionReady ? compactMoney(allocationTotal) : "Árfolyamra vár"}</strong></div></div><div className="allocation-legend">{allocation.map((item) => { const share = allocationTotal > 0 ? item.hufValue / allocationTotal * 100 : 0; return <div className="allocation-line" key={item.key}><i style={{ background: item.color }}/><span className="allocation-label"><strong>{item.label}</strong><small>{item.detail}</small></span><span className="allocation-amount"><strong>{conversionReady ? compactMoney(item.hufValue) : "—"}</strong><small>{share.toFixed(1)}%</small></span></div>; })}</div></div></section>
            <section className="currency-value-panel"><div className="insight-heading"><div><h2>Tényleges devizaérték</h2><p>Átváltás nélküli, eredeti jegyzésben</p></div><span className="insight-icon"><Icon name="chart" size={17}/></span></div><div className="currency-value-grid"><article><span>Állampapír · HUF</span><strong>{money(hufBondValue, "HUF")}</strong><small>Névérték és árfolyam alapján</small></article><article><span>Állampapír · EUR</span><strong>{money(eurBondValue, "EUR")}</strong><small>EMÁP és más eurós sorozat</small></article><article><span>Részvény · USD</span><strong>{money(stockValueUsd, "USD")}</strong><small>{stockItems.length} aktív pozíció</small></article><article><span>Crypto · USD/USDT</span><strong>{compactUsd(cryptoValueUsd)}</strong><small>{cryptoItems.length} aktív pozíció</small></article><article><span>Egyéb · HUF</span><strong>{money(otherValue, "HUF")}</strong><small>{otherItems.length} rögzített összeg</small></article></div><p className="currency-value-note">A HUF-os diagram USD/HUF és EUR/HUF árfolyammal vált. A fenti értékek megőrzik az eszközök eredeti devizáját.</p></section>
          </div>

            {assetSummaries.length > 0 && <section className="aggregate-section"><div className="section-heading"><div><h2>Portfólió-összesítő</h2><p>Összevont mennyiség a felső profil- és eszköztípus-szűrő alapján</p></div><div className="aggregate-header-tools"><span className="profiles-count">{assetSummaries.length} eszköz</span></div></div><div className="market-quotes-section"><div className="market-quotes-heading"><div><h3>Aktuális árfolyamok</h3><p>A kiválasztott profil és eszköztípus alapján · Finnhub</p></div><span className={`market-status ${feedStatus}`}><i/>{feedStatus === "connected" ? "Élő árfolyam" : feedStatus === "missing-key" ? "API-kulcs szükséges" : feedStatus === "error" ? "Adatkapcsolati hiba" : "Kapcsolódás…"}</span></div>{assetSummaries.filter((asset) => asset.kind === "Részvény" || asset.kind === "Crypto").length > 0 ? <div className="market-quotes-grid">{assetSummaries.filter((asset) => asset.kind === "Részvény" || asset.kind === "Crypto").map((asset) => <article className="market-quote-card" key={asset.key}><div className="market-quote-asset"><AssetTypeIcon kind={asset.kind}/><span><strong>{asset.name}</strong><small>{asset.ticker} · {asset.kind}</small></span></div><div className="market-quote-price"><strong>{money(livePrices[asset.marketSymbol ?? ""] ?? asset.currentPrice, "USD")}</strong><small>{asset.kind === "Crypto" ? "USD / USDT egységár" : "USD egységár"}</small><small>{new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 8 }).format(asset.quantity)} db · érték {money(asset.currentValue, "USD")}</small></div></article>)}</div> : <p className="market-quotes-empty">A kiválasztott szűrőben nincs aktív részvény vagy crypto.</p>}</div><div className="aggregate-table-wrap"><table><thead><tr><th>ESZKÖZ</th><th>PROFILOK</th><th className="align-right">BIRTOKOLT MENNYISÉG</th><th className="align-right">JELENLEGI ÉRTÉK</th><th className="align-right">HOZAM</th><th/></tr></thead><tbody>{assetSummaries.map((asset) => { const currency = asset.currency; const returnValue = asset.currentValue - asset.costBasis; const returnPercent = asset.costBasis > 0 ? returnValue / asset.costBasis * 100 : 0; return <tr key={asset.key}><td><div className="asset-cell"><AssetTypeIcon kind={asset.kind}/><span><strong>{asset.name}</strong><small>{asset.ticker} · {asset.kind}</small></span></div></td><td><span className="aggregate-profiles" title={asset.profiles.join(", ")}>{asset.profiles.join(", ")}</span></td><td className="align-right numeric">{new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 8 }).format(asset.quantity)} <span className="unit">{asset.kind === "Állampapír" ? `${asset.currency} névérték` : "db"}</span></td><td className="align-right numeric">{money(asset.currentValue, currency)}</td><td className="align-right"><span className={returnValue >= 0 ? "pnl-badge pnl-up" : "pnl-badge pnl-down"}>{returnValue >= 0 ? "+" : "−"}{Math.abs(returnPercent).toFixed(2)}%</span><small className="aggregate-return-value">{returnValue >= 0 ? "+" : "−"}{money(Math.abs(returnValue), currency)}</small></td><td className="align-right"><button className="sell-button" onClick={() => { setSaleTarget(asset); setSaleProfile(profile); setSaleForm({ date: new Date().toISOString().slice(0, 10), quantity: "", price: String(asset.currentPrice) }); }}>Eladás</button></td></tr>; })}</tbody></table></div></section>}

          <section className="portfolio-section" id="portfolio">
            <div className="section-heading portfolio-heading"><div><h2>Portfólió</h2><p>A befektetéseid áttekintése és kezelése</p></div><a className="outline-button" href="/transactions">Összes tranzakció ?</a></div>
            <div className="table-wrap">
              <div className="table-toolbar"><div className="tabs">{(["Összes", "Állampapír", "Részvény", "Crypto", "Egyéb"] as const).map((item) => <button key={item} className={tab === item ? "tab active-tab" : "tab"} onClick={() => { setTab(item); setListPage(1); }}>{item}{item === "Összes" && <span>{visible.length}</span>}</button>)}</div><div className="table-tools"><span className="updated-label">Legfeljebb 10 pozíció oldalanként</span></div></div>
              <div className="table-scroll"><table><thead><tr><th>ESZKÖZ</th><th>PROFIL</th><th>VÁSÁRLÁS DÁTUMA</th><th className="align-right">MENNYISÉG</th><th className="align-right">BESZERZÉSI ÁR</th><th className="align-right">JELENLEGI ÉRTÉK</th><th className="align-right">HOZAM</th><th/></tr></thead><tbody>{pageVisible.map((item) => {
                const isBond = item.kind === "Állampapír";
                const currentPrice = currentPriceOf(item);
                const pnl = (currentPrice - item.buyPrice) * item.quantity;
                const cost = item.buyPrice * item.quantity;
                const currency = isBond ? item.bondCurrency ?? "HUF" : item.kind === "Egyéb" ? "HUF" : "USD";
                
                return <tr key={item.id}><td><div className="asset-cell"><AssetTypeIcon kind={item.kind}/><span><strong>{item.name}</strong><small>{item.ticker} · {item.kind}</small>{item.recurringAmount && <small className="recurring-indicator">Havi +{money(item.recurringAmount, currency)}</small>}</span></div></td><td><span className="profile-tag">{item.profile}</span></td><td className="date-cell">{dateLabel(item.boughtAt)}</td><td className="align-right numeric">{new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 4 }).format(item.quantity)} <span className="unit">{isBond ? "Ft névérték" : item.kind === "Egyéb" ? "Ft" : "db"}</span></td><td className="align-right numeric">{item.kind === "Egyéb" ? "—" : money(item.buyPrice, currency)}{isBond ? " / 1 Ft" : ""}</td><td className="align-right numeric">{money(item.quantity * currentPrice, currency)}</td><td className="align-right"><span className={pnl >= 0 ? "pnl-badge pnl-up" : "pnl-badge pnl-down"}>{pnl >= 0 ? "+" : "−"}{Math.abs(cost ? pnl / cost * 100 : 0).toFixed(2)}%</span></td><td><div className="row-actions"><button className="icon-button row-menu" title="Pozíció lezárása" onClick={() => { setCloseTarget(item); setCloseForm({ date: new Date().toISOString().slice(0, 10), price: String(currentPrice) }); setModal("close"); }}>✓</button><a className="icon-button row-menu" title="Befektetés szerkesztése" href={"/transactions?edit=" + encodeURIComponent(item.id)}>✎</a><button className="icon-button row-menu delete-action" title="Befektetés törlése" onClick={() => { setDeleteTarget(item); setModal("delete"); }}><Icon name="close" size={15}/></button></div></td></tr>;
              })}</tbody></table>{tableVisible.length === 0 && <div className="empty-state">Itt még nincs aktív befektetés a kiválasztott szűrőkhöz. <button onClick={() => setModal("investment")}>Adj hozzá egyet</button></div>}</div>
              <div className="table-footer"><span>{tableVisible.length ? (listPage - 1) * 10 + 1 : 0}–{Math.min(listPage * 10, tableVisible.length)} / {tableVisible.length} aktív befektetés</span><div className="list-pagination"><button className="outline-button" disabled={listPage <= 1} onClick={() => setListPage((page) => page - 1)}>Előző</button><span>{listPage} / {pageCount}</span><button className="outline-button" disabled={listPage >= pageCount} onClick={() => setListPage((page) => page + 1)}>Következő</button></div></div>
            </div>
          </section>

          <footer className="page-footer"><span>folio<span className="brand-period">.</span> <i>Portfólió áttekintés, egyszerűen.</i></span><span>Az adatok ezen az eszközön tárolódnak.</span></footer>
        </div>
      </section>

      {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><div><div className="eyebrow">PORTFÓLIÓ KEZELÉSE</div><h2 id="modal-title">{modal === "profile" ? "Új profil létrehozása" : modal === "close" ? "Pozíció lezárása" : modal === "delete" ? "Befektetés törlése" : "Befektetés hozzáadása"}</h2></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Bezárás"><Icon name="close"/></button></div>{modal === "profile" ? <form onSubmit={(event) => { event.preventDefault(); const trimmed = newProfile.trim(); if (trimmed && !profiles.includes(trimmed)) { setProfiles((items) => [...items, trimmed]); setProfile(trimmed); setForm((value) => ({ ...value, profile: trimmed })); } setNewProfile(""); setModal(null); }}><label className="form-label">Profil neve<input autoFocus required maxLength={32} placeholder="esim. Nyugdíj-megtakarítás" value={newProfile} onChange={(event) => setNewProfile(event.target.value)}/></label><div className="modal-actions"><button className="outline-button" type="button" onClick={() => setModal(null)}>Mégse</button><button className="primary-button" type="submit"><Icon name="plus" size={16}/> Profil létrehozása</button></div></form> : modal === "close" && closeTarget ? <form onSubmit={(event) => { event.preventDefault(); setHoldings((items) => items.map((holding) => holding.id === closeTarget.id ? { ...holding, status: "closed", closedAt: closeForm.date, closedPrice: Number(closeForm.price) } : holding)); setModal(null); setCloseTarget(null); }}><p className="close-summary">{closeTarget.name} <span>{closeTarget.ticker} · {closeTarget.profile}</span></p><div className="form-grid"><label className="form-label">Lezárás dátuma<input required type="date" value={closeForm.date} onChange={(event) => setCloseForm({ ...closeForm, date: event.target.value })}/></label><label className="form-label">Eladási ár / egység<input required min="0" step="any" type="number" value={closeForm.price} onChange={(event) => setCloseForm({ ...closeForm, price: event.target.value })}/></label></div><p className="form-note">A pozíció kikerül az aktív összesítőből. A lezárási adatok mentve maradnak az eszközödön.</p><div className="modal-actions"><button className="outline-button" type="button" onClick={() => setModal(null)}>Mégse</button><button className="primary-button" type="submit">Pozíció lezárása</button></div></form> : modal === "delete" && deleteTarget ? <div><p className="close-summary">{deleteTarget.name}<span>{deleteTarget.ticker} · {deleteTarget.profile}</span></p><p className="form-note">A törlés eltávolítja ezt a pozíciót a portfóliódból. Ez a művelet nem vonható vissza.</p><div className="modal-actions"><button className="outline-button" type="button" onClick={() => { setModal(null); setDeleteTarget(null); }}>Mégse</button><button className="danger-button" type="button" onClick={() => { setHoldings((items) => items.filter((holding) => holding.id !== deleteTarget.id)); setModal(null); setDeleteTarget(null); }}>Végleges törlés</button></div></div> : <form onSubmit={addHolding}>
  <div className="form-grid">
    <label className="form-label full-span">Profil<StyledSelect ariaLabel="Profil" value={form.profile} options={profiles.map((item) => ({ value: item, label: item }))} onChange={(value) => setForm({ ...form, profile: value })}/></label>
    <label className="form-label full-span">Eszköztípus<StyledSelect ariaLabel="Eszköztípus" value={form.kind} options={["Állampapír", "Részvény", "Crypto", "Egyéb"].map((item) => ({ value: item, label: item }))} onChange={(value) => { const kind = value as AssetKind; setForm({ ...form, kind, taxExempt: kind === "Állampapír", name: "", ticker: "", marketSymbol: "", currentPrice: "", recurringAmount: "", recurringStartDate: "", recurringEndDate: "", bondProductId: "", bondType: "", bondSeries: "", bondRate: null, bondRateMin: null, bondRateMax: null, bondRateMode: "fixed", bondCurrency: "HUF" }); setAssetQuery(""); setSelectedAsset(null); setAssetSearchError(""); }}/></label>
    {form.kind === "Állampapír" ? <>
      <div className="bond-catalog-filters full-span"><label className="form-label">Keresés típusra vagy sorozatra<input type="search" placeholder="pl. BMÁP vagy 2029/N" value={bondSearch} onChange={(event) => setBondSearch(event.target.value)}/></label><label className="form-label">Típus<StyledSelect ariaLabel="Állampapír típusa" value={bondTypeFilter} options={[{ value: "all", label: "Minden típus" }, ...bondTypes.map((type) => ({ value: type, label: type }))]} onChange={setBondTypeFilter}/></label><label className="form-label">Lejárat éve<StyledSelect ariaLabel="Állampapír lejárati éve" value={bondYearFilter} options={[{ value: "all", label: "Minden év" }, ...bondYears.map((year) => ({ value: year, label: year }))]} onChange={setBondYearFilter}/></label><span className="bond-filter-count">{filteredBondProducts.length} / {bondProducts.length} sorozat</span></div>
      <label className="form-label full-span">Hivatalos állampapír-sorozat<StyledSelect ariaLabel="Hivatalos állampapír-sorozat" placeholder={bondCatalogLoading ? "Sorozatok betöltése…" : "Válassz típust és sorozatot"} value={form.bondProductId} options={bondSelectProducts.map((item) => ({ value: item.id, label: `${item.type} · ${item.series} · lejárat ${item.maturityDate} · ${item.rate === null ? "kamat/hozam nincs" : `${item.rate.toLocaleString("hu-HU")}%`}${item.currency === "EUR" ? " · EUR" : ""}` }))} onChange={(value) => { const product = bondProducts.find((item) => item.id === value); if (product) chooseBondProduct(product); else setForm({ ...form, bondProductId: "", name: "", ticker: "", maturity: "", currentPrice: "", buyPrice: "" }); }}/></label>
      {!bondCatalogLoading && !bondCatalogError && filteredBondProducts.length === 0 && <div className="asset-search-message full-span">Nincs találat ezekkel a szűrőkkel.</div>}
      {bondCatalogError && <div className="search-error full-span">{bondCatalogError} <a href="/bonds">Állampapír-tervek és forrásinformáció</a></div>}
      {selectedBondProduct && <div className="selected-asset full-span"><strong>{selectedBondProduct.type} · {selectedBondProduct.series}</strong> · lejárat {selectedBondProduct.maturityDate} · {selectedBondProduct.rateMode === "fixed" ? "fix" : selectedBondProduct.rateMode === "stepped" ? "lépcsős" : selectedBondProduct.rateMode === "discount" ? "diszkont" : "változó"} kamatozás · {selectedBondProduct.rate === null ? "kamatadat nélkül" : `aktuális ${selectedBondProduct.rate.toLocaleString("hu-HU")}%`} · {selectedBondProduct.currentPrice === null ? "nincs hivatalos árfolyam; add meg kézzel" : `${selectedBondProduct.currency} ${selectedBondProduct.currentPrice.toLocaleString("hu-HU", { maximumFractionDigits: 4 })} árfolyam`}</div>}
      {selectedBondProduct && <p className="form-note full-span">Meglévő állampapírnál a mennyiség a jelenleg bent lévő névérték legyen, a vásárlási dátumnál pedig az eredeti vétel dátumát add meg. A terv a vásárlástól számolja az összes kamatot, a korábban kifizetett kuponokat is beleszámítva.</p>}
      {!bondCatalogLoading && !bondCatalogError && bondProducts.length === 0 && <div className="asset-search-message full-span">Az official katalógus nem adott vissza lejáratig futó sorozatot.</div>}
    </> : form.kind === "Egyéb" ? <><label className="form-label full-span">Megnevezés<input required maxLength={64} placeholder="pl. készpénz, megtakarítás" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value, ticker: event.target.value })}/></label><label className="form-label full-span">Összeg (HUF)<input required type="number" min="0.01" step="any" placeholder="Összeg forintban" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value, buyPrice: event.target.value, currentPrice: event.target.value })}/></label><p className="form-note full-span">Ez az összeg rögzített értékként jelenik meg, nem kér hozzá piaci árfolyamot.</p></> : <div className="market-search full-span">
      <label className="form-label">Keresés a Finnhub eszközei között<input type="search" autoComplete="off" placeholder={form.kind === "Crypto" ? "Coin vagy pár, pl. Bitcoin, BTC/USDT" : "Vállalat neve vagy ticker, pl. Apple, AAPL"} value={assetQuery} onChange={(event) => { setAssetQuery(event.target.value); setSelectedAsset(null); setForm((value) => ({ ...value, name: "", ticker: "", marketSymbol: "", currentPrice: "" })); }}/></label>
      {assetSearchLoading && <div className="asset-search-message">Finnhub-eszközök keresése…</div>}
      {assetResults.length > 0 && <div className="asset-results">{assetResults.map((asset) => <button type="button" className="asset-result" key={asset.symbol} onClick={() => chooseMarketAsset(asset)}><span><strong>{asset.description}</strong><small>{asset.displaySymbol} · {asset.kind === "Crypto" ? "Binance" : "US-tőzsde"}</small></span><i>Választás →</i></button>)}</div>}
      {assetQuery.trim().length >= 2 && !assetSearchLoading && assetResults.length === 0 && !assetSearchError && !selectedAsset && <div className="asset-search-message">Nincs találat erre a keresésre.</div>}
      {selectedAsset && <div className="selected-asset">Kiválasztva: <strong>{selectedAsset.description}</strong> · {selectedAsset.displaySymbol}</div>}
      {assetSearchError && <div className="search-error">{assetSearchError}</div>}
    </div>}
    {(form.kind === "Állampapír" || form.kind === "Egyéb") && <div className="recurring-fields full-span"><div><strong>Havi ismétlődő hozzáadás</strong><small>Az első dátumtól havonta bekerül; az esedékes befizetéseket az app megnyitásakor rögzíti.</small></div><label className="form-label">Havi összeg ({form.kind === "Egyéb" ? "HUF" : form.bondCurrency})<input type="number" min="0.01" step="any" placeholder="Opcionális" value={form.recurringAmount} onChange={(event) => setForm({ ...form, recurringAmount: event.target.value })}/></label><label className="form-label">Első befizetés dátuma<input type="date" required={Boolean(form.recurringAmount)} value={form.recurringStartDate} onChange={(event) => setForm({ ...form, recurringStartDate: event.target.value })}/></label><label className="form-label">Utolsó befizetés (opcionális)<input type="date" min={form.recurringStartDate || undefined} value={form.recurringEndDate} onChange={(event) => setForm({ ...form, recurringEndDate: event.target.value })}/></label></div>}
    <label className="form-label">Vásárlás dátuma<input required type="date" value={form.boughtAt} onChange={(event) => setForm({ ...form, boughtAt: event.target.value })}/></label>
    {form.kind !== "Egyéb" && <label className="form-label">Mennyiség<input required type="number" min="0.00000001" step="any" placeholder={form.kind === "Állampapír" ? "Névérték forintban" : "Darabszám"} value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })}/></label>}
    {form.kind !== "Egyéb" && <label className="form-label">Vételi ár / egység<input required type="number" min="0.00000001" step="any" placeholder={form.kind === "Állampapír" ? "Ár 1 Ft névértékre" : "Árfolyam"} value={form.buyPrice} onChange={(event) => setForm({ ...form, buyPrice: event.target.value })}/></label>}
    {form.kind !== "Egyéb" && <label className="form-label">Aktuális árfolyam<input type="number" min="0" step="any" readOnly={form.kind !== "Állampapír"} placeholder={form.kind === "Állampapír" ? selectedBondProduct ? selectedBondProduct.currentPrice === null ? "Nincs adat, add meg kézzel" : "Hivatalos adat, szerkeszthető" : "Válassz sorozatot" : selectedAsset ? form.currentPrice ? "Finnhub élő árfolyam" : feedStatus === "missing-key" ? "Finnhub API-kulcs szükséges" : "Finnhub élő árfolyamra vár" : "Válassz Finnhub-eszközt"} value={form.currentPrice} onChange={(event) => { if (form.kind === "Állampapír") setForm({ ...form, currentPrice: event.target.value }); }}/></label>}
    {form.kind !== "Állampapír" && selectedAsset && !form.currentPrice && <p className="form-note full-span">{feedStatus === "missing-key" ? "A Finnhub API-kulcs hiányzik, ezért élő árfolyam nélkül nem menthető ez az eszköz." : "Várakozás a Finnhub élő árfolyamára. A mentés az ár megérkezéséig nem aktív."}</p>}
    {form.kind === "Állampapír" && <label className="form-label">Lejárat dátuma<input type="date" readOnly value={form.maturity}/></label>}
    <label className="tax-exempt-toggle full-span"><input type="checkbox" checked={form.taxExempt} onChange={(event) => setForm({ ...form, taxExempt: event.target.checked })}/><span><strong>{"Ad\u00f3mentes"}</strong><small>{"Alapérték: állampapírnál igen, részvénynél és cryptónál nem"}</small></span></label>
  </div>
  <p className="form-note">Részvényeknél és cryptónál Finnhub-találatot választasz; a név, ticker és piaci azonosító automatikusan kitöltődik. A mennyiséget, vételi dátumot és vételi árat te adod meg. Az állampapír aktuális ára kézzel rögzíthető.</p>
  <div className="modal-actions"><button className="outline-button" type="button" onClick={() => setModal(null)}>Mégse</button><button className="primary-button" type="submit" disabled={form.kind === "Állampapír" ? !selectedBondProduct : form.kind === "Egyéb" ? !form.name.trim() || !Number.isFinite(Number(form.quantity)) || Number(form.quantity) <= 0 : !selectedAsset || !Number.isFinite(Number(form.currentPrice)) || Number(form.currentPrice) <= 0}><Icon name="plus" size={16}/> Befektetés mentése</button></div>
</form>}</section></div>}
      {saleTarget && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSaleTarget(null); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="sale-title"><div className="modal-heading"><div><div className="eyebrow">RÉSZLEGES ELADÁS</div><h2 id="sale-title">{saleTarget.name} eladása</h2></div><button className="icon-button" aria-label="Bezárás" onClick={() => setSaleTarget(null)}><Icon name="close"/></button></div><p className="close-summary">{saleTarget.ticker} · {saleTarget.kind}<span>{new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 8 }).format(availableToSell)} egység eladható a kiválasztott profilokban</span></p><form onSubmit={executeSale}><div className="form-grid"><label className="form-label full-span">Profil<StyledSelect ariaLabel="Eladás profilja" value={saleProfile} options={[{ value: "Mindegyik profil", label: "Mindegyik profil" }, ...saleTarget.profiles.map((item) => ({ value: item, label: item }))]} onChange={setSaleProfile}/></label><label className="form-label">Eladás dátuma<input required type="date" value={saleForm.date} onChange={(event) => setSaleForm({ ...saleForm, date: event.target.value })}/></label><label className="form-label">Eladott mennyiség<input required type="number" min="0.00000001" max={availableToSell} step="any" value={saleForm.quantity} onChange={(event) => setSaleForm({ ...saleForm, quantity: event.target.value })}/></label><label className="form-label full-span">Eladási ár / egység<input required min="0" step="any" type="number" value={saleForm.price} onChange={(event) => setSaleForm({ ...saleForm, price: event.target.value })}/></label></div><p className="form-note">Az app először a legrégebben vásárolt tételekből vonja le a mennyiséget. Az eladott részek lezárt tranzakcióként megmaradnak a naplóban.</p><div className="modal-actions"><button className="outline-button" type="button" onClick={() => setSaleTarget(null)}>Mégse</button><button className="sell-button" type="submit" disabled={availableToSell <= 0 || !saleForm.quantity || Number(saleForm.quantity) > availableToSell}>Eladás rögzítése</button></div></form></section></div>}
    </main>
  );
}


"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type AssetKind = "Állampapír" | "Részvény" | "Crypto";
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
  closedAt?: string;
  closedPrice?: number;
};

const initialHoldings: Holding[] = [];
type MarketAsset = { symbol: string; displaySymbol: string; description: string; kind: "Részvény" | "Crypto" };

const money = (value: number, currency = "HUF") => new Intl.NumberFormat("hu-HU", { style: "currency", currency, maximumFractionDigits: currency === "HUF" ? 0 : 2 }).format(value);
const compactMoney = (value: number) => new Intl.NumberFormat("hu-HU", { notation: "compact", maximumFractionDigits: 1 }).format(value) + " Ft";
const compactUsd = (value: number) => value === 0 ? "$0" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(value);
const dateLabel = (value: string) => new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "short", day: "numeric" }).format(new Date(`${value}T12:00:00`));
const marketSymbol = (holding: Holding) => {
  if (holding.marketSymbol) return holding.marketSymbol.toUpperCase();
  if (holding.kind !== "Crypto") return holding.ticker.trim().toUpperCase();
  const ticker = holding.ticker.trim().toUpperCase();
  if (ticker.includes(":")) return ticker;
  return `BINANCE:${ticker.endsWith("USDT") ? ticker : `${ticker}USDT`}`;
};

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
  const [profile, setProfile] = useState("Mindegyik profil");
  const [tab, setTab] = useState<"Összes" | AssetKind>("Összes");
  const [modal, setModal] = useState<"investment" | "profile" | "close" | "delete" | null>(null);
  const [closeTarget, setCloseTarget] = useState<Holding | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Holding | null>(null);
  const [closeForm, setCloseForm] = useState({ date: "", price: "" });
  const [ready, setReady] = useState(false);
  const [storageStatus, setStorageStatus] = useState<"connecting" | "saved" | "error">("connecting");
  const [newProfile, setNewProfile] = useState("");
  const [todayLabel, setTodayLabel] = useState("");
  const [feedStatus, setFeedStatus] = useState<"connecting" | "connected" | "missing-key" | "error" | "reconnecting" | "idle">("connecting");
  const [usdHufRate, setUsdHufRate] = useState<number | null>(null);
  const [assetQuery, setAssetQuery] = useState("");
  const [assetResults, setAssetResults] = useState<MarketAsset[]>([]);
  const [selectedAsset, setSelectedAsset] = useState<MarketAsset | null>(null);
  const [assetSearchLoading, setAssetSearchLoading] = useState(false);
  const [assetSearchError, setAssetSearchError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState("");
  const [lastRefreshed, setLastRefreshed] = useState<number | null>(null);
  const marketSocket = useRef<WebSocket | null>(null);
  const [form, setForm] = useState({ profile: "Saját portfólió", kind: "Állampapír" as AssetKind, name: "", ticker: "", marketSymbol: "", boughtAt: "", quantity: "", buyPrice: "", currentPrice: "", maturity: "" });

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
          setProfiles(nextProfiles);
          setHoldings(nextHoldings);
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
    if (!ready || storageStatus === "error") return;
    const timer = window.setTimeout(() => {
      void fetch("/api/portfolio", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profiles, holdings }) })
        .then((response) => { if (!response.ok) throw new Error("MongoDB save failed"); setStorageStatus("saved"); })
        .catch(() => setStorageStatus("error"));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [profiles, holdings, ready, storageStatus]);

  const watchSymbolsKey = useMemo(() => {
    const assets = holdings.filter((item) => item.status === "active" && item.kind !== "Állampapír").map(marketSymbol);
    if (modal === "investment" && selectedAsset) assets.push(selectedAsset.symbol);
    if (assets.length > 0) assets.push("OANDA:USD_HUF");
    return [...new Set(assets.filter(Boolean))].join(",");
  }, [holdings, modal, selectedAsset]);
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
      setHoldings((items) => {
        let changed = false;
        const next = items.map((item) => {
          const price = result.quotes?.[marketSymbol(item)]?.c;
          if (item.status !== "active" || item.kind !== "Részvény" || typeof price !== "number" || price <= 0 || price === item.currentPrice) return item;
          changed = true;
          return { ...item, currentPrice: price };
        });
        return changed ? next : items;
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
    const socket = new WebSocket(`${protocol}//${window.location.host}/api/market/ws`);
    marketSocket.current = socket;
    setFeedStatus("connecting");
    socket.onopen = () => socket.send(JSON.stringify({ type: "subscribe", symbols: watchSymbolsKey.split(",") }));
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(String(event.data)) as { type?: string; status?: string; data?: Array<{ s?: string; p?: number }> };
        if (message.type === "connection") {
          if (message.status === "missing-key") setFeedStatus("missing-key");
          else if (message.status === "connected") setFeedStatus("connected");
          else if (message.status === "error") setFeedStatus("error");
          else setFeedStatus("connecting");
        }
        if (message.type === "trade" && Array.isArray(message.data)) {
          const fxTrade = message.data.find((entry) => entry.s?.toUpperCase() === "OANDA:USD_HUF");
          if (typeof fxTrade?.p === "number" && fxTrade.p > 0) setUsdHufRate(fxTrade.p);
          const selectedTrade = selectedAsset && message.data.find((entry) => entry.s?.toUpperCase() === selectedAsset.symbol.toUpperCase());
          if (selectedTrade && typeof selectedTrade.p === "number" && selectedTrade.p > 0) {
            setForm((value) => value.marketSymbol === selectedAsset?.symbol ? { ...value, currentPrice: String(selectedTrade.p) } : value);
          }
          setHoldings((items) => {
            let changed = false;
            const next = items.map((item) => {
              if (item.status !== "active" || item.kind === "Állampapír") return item;
              const trade = message.data?.find((entry) => entry.s?.toUpperCase() === marketSymbol(item));
              if (!trade || typeof trade.p !== "number" || trade.p <= 0 || trade.p === item.currentPrice) return item;
              changed = true;
              return { ...item, currentPrice: trade.p };
            });
            return changed ? next : items;
          });
        }
      } catch { setFeedStatus("error"); }
    };
    socket.onerror = () => setFeedStatus("error");
    socket.onclose = () => setFeedStatus("reconnecting");
    return () => { if (marketSocket.current === socket) marketSocket.current = null; socket.close(); };
  }, [ready, selectedAsset, watchSymbolsKey]);

  const visible = useMemo(() => holdings.filter((item) => item.status === "active" && (profile === "Mindegyik profil" || item.profile === profile) && (tab === "Összes" || item.kind === tab)), [holdings, profile, tab]);
  const bonds = visible.filter((item) => item.kind === "Állampapír");
  const bondValue = bonds.reduce((sum, item) => sum + item.quantity * item.currentPrice, 0);
  const marketItems = visible.filter((item) => item.kind !== "Állampapír");
  const marketValueUsd = marketItems.reduce((sum, item) => sum + item.quantity * item.currentPrice, 0);
  const conversionReady = marketItems.length === 0 || usdHufRate !== null;
  const marketValueHuf = marketValueUsd * (usdHufRate || 0);
  const totalInvested = bonds.reduce((sum, item) => sum + item.quantity * item.buyPrice, 0) + marketItems.reduce((sum, item) => sum + item.quantity * item.buyPrice * (usdHufRate || 0), 0);
  const currentValue = bondValue + marketValueHuf;
  const gain = currentValue - totalInvested;

  function addHolding(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(form.quantity);
    const bought = Number(form.buyPrice);
    const current = Number(form.currentPrice || form.buyPrice);
    if (!form.name.trim() || !amount || !bought) return;
    setHoldings((items) => [{ id: crypto.randomUUID(), profile: form.profile, name: form.name.trim(), ticker: form.ticker.trim().toUpperCase() || form.name.trim().slice(0, 5).toUpperCase(), ...(form.marketSymbol ? { marketSymbol: form.marketSymbol } : {}), kind: form.kind, boughtAt: form.boughtAt, quantity: amount, buyPrice: bought, currentPrice: current, ...(form.kind === "Állampapír" && form.maturity ? { maturity: form.maturity } : {}), status: "active" }, ...items]);
    setModal(null);
    setSelectedAsset(null);
    setAssetQuery("");
    setForm({ profile: form.profile, kind: form.kind, name: "", ticker: "", marketSymbol: "", boughtAt: new Date().toISOString().slice(0, 10), quantity: "", buyPrice: "", currentPrice: "", maturity: "" });
  }

  function chooseMarketAsset(asset: MarketAsset) {
    setSelectedAsset(asset);
    setAssetQuery(`${asset.description} · ${asset.displaySymbol}`);
    setAssetResults([]);
    setAssetSearchError("");
    setForm((value) => ({ ...value, name: asset.description, ticker: asset.displaySymbol, marketSymbol: asset.symbol, currentPrice: "" }));
  }

  async function forceRefresh() {
    setRefreshError("");
    const request = refreshStockQuotes();
    const socket = marketSocket.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "refresh" }));
    await request;
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#home"><span className="brand-mark"><span/><span/><span/></span><span>folio<span className="brand-period">.</span></span></a>
        <div className="nav-caption">MENÜ</div>
        <nav className="nav-list" aria-label="Fő navigáció">
          <a className="nav-item active" href="#home"><Icon name="grid"/><span>Áttekintés</span></a>
          <a className="nav-item" href="#portfolio"><Icon name="chart"/><span>Portfólió</span><span className="nav-count">{visible.length}</span></a>
          <a className="nav-item" href="#assets"><Icon name="search"/><span>Eszközök</span></a>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note"><span className="live-dot"/><div><strong>Portfólió mentve</strong><small>Ez az eszközödön tárolódik</small></div></div>
          <div className="user-card"><div className="avatar">B</div><div className="user-info"><strong>Befektető</strong><small>Személyes fiók</small></div><button className="icon-button tiny" aria-label="További profilbeállítások"><Icon name="dots"/></button></div>
        </div>
      </aside>

      <section className="main-area" id="home">
        <header className="topbar"><div className="breadcrumb">Portfólió <span>/</span> <strong>Áttekintés</strong></div><div className="top-actions"><span className={`market-status ${storageStatus === "error" ? "error" : storageStatus === "connecting" ? "connecting" : "connected"}`}><i/>{storageStatus === "error" ? "MongoDB ment?si hiba" : storageStatus === "connecting" ? "MongoDB kapcsol?dik" : "MongoDB mentve"}</span><span className={`market-status ${feedStatus}`}><i/>{feedStatus === "connected" ? "Finnhub \u00e9l\u0151" : feedStatus === "missing-key" ? "API-kulcs sz\u00fcks\u00e9ges" : feedStatus === "error" ? "Adatkapcsolati hiba" : feedStatus === "idle" ? "Nincs k\u00f6vetett eszk\u00f6z" : "Finnhub kapcsol\u00f3dik"}</span><button className={`refresh-button ${refreshing ? "is-refreshing" : ""}`} onClick={forceRefresh} disabled={refreshing} title="Árfolyamok frissítése" aria-label="Árfolyamok frissítése"><Icon name="refresh" size={16}/><span>{refreshing ? "Frissítés…" : "Frissítés"}</span></button><button className="icon-button notification" aria-label="Értesítések"><Icon name="bell"/><i/></button><div className="top-avatar">B</div></div></header>
        <div className="content-wrap">
          <div className="page-heading"><div><div className="eyebrow">{todayLabel || "PORTFÓLIÓ ÁTTEKINTÉS"}</div><h1>Jó napot, Befektető <span>✳</span></h1><p>Kövesd egy helyen, hogyan alakul a portfóliód.</p></div><button className="primary-button" onClick={() => setModal("investment")}><Icon name="plus" size={18}/> Befektetés hozzáadása</button></div>

          <div className="overview-toolbar"><div className="period-control"><span className="filter-symbol">⌘</span><label htmlFor="profile-filter">Nézet</label><select id="profile-filter" value={profile} onChange={(event) => setProfile(event.target.value)}><option>Mindegyik profil</option>{profiles.map((item) => <option key={item}>{item}</option>)}</select><Icon name="chevron" size={15}/></div><button className="text-button" onClick={() => setModal("profile")}><Icon name="plus" size={16}/> Új profil</button><span className="updated-label">{refreshError || (lastRefreshed ? `Frissítve: ${new Intl.DateTimeFormat("hu-HU", { hour: "2-digit", minute: "2-digit" }).format(new Date(lastRefreshed))}` : stockSymbolsKey ? "Részvény: automatikus frissítés 24 óránként" : marketItems.length ? "Crypto: élő WebSocket-adat" : "Nincs aktív piaci eszköz")}</span></div>

          <section className="summary-grid" aria-label="Portfólió összesítő">
            <article className="summary-card total-card"><div className="card-top"><span>Aktív befektetések értéke</span><span className="card-icon dark"><Icon name="wallet" size={18}/></span></div><div className="metric-value">{conversionReady ? compactMoney(currentValue) : "USD/HUF árfolyamra vár"}</div><div className="metric-foot"><span className="positive-pill"><Icon name="arrow" size={13}/> {conversionReady && totalInvested ? `${(gain / totalInvested * 100).toFixed(2)}%` : "—"}</span><span>a bekerülési értékhez képest</span></div></article>
            <article className="summary-card"><div className="card-top"><span>Bekerülési érték</span><span className="card-icon"><Icon name="wallet" size={18}/></span></div><div className="metric-value">{conversionReady ? compactMoney(totalInvested) : "USD/HUF árfolyamra vár"}</div><div className="metric-foot muted">Aktív pozíciók összesen</div></article>
            <article className="summary-card"><div className="card-top"><span>Nem realizált eredmény</span><span className="card-icon green"><Icon name="chart" size={18}/></span></div><div className={`metric-value ${gain >= 0 ? "green-text" : "red-text"}`}>{conversionReady ? `${gain >= 0 ? "+" : "−"}${compactMoney(Math.abs(gain))}` : "—"}</div><div className="metric-foot"><span className={gain >= 0 ? "positive-text" : "negative-text"}>{gain >= 0 ? "▲" : "▼"} {conversionReady && totalInvested ? `${Math.abs(gain / totalInvested * 100).toFixed(2)}%` : "—"}</span><span> összesített változás</span></div></article>
          </section>

            <section className="asset-overview"><div className="section-heading"><div><h2>Eszközosztályok</h2><p>Az aktív befektetéseid megoszlása</p></div><button className="subtle-button" onClick={() => setTab("Összes")}>Részletek <span>→</span></button></div><div className="asset-grid"><article className="asset-card bond-card"><div className="asset-card-head"><div className="asset-symbol bond-symbol">₣</div><span className="asset-type">MAGYAR ÁLLAMPAPÍR</span><span className="asset-menu"><Icon name="dots" size={18}/></span></div><div className="asset-amount">{compactMoney(bondValue)}</div><div className="asset-bottom"><div><span className="asset-caption">Lejárati hozamadat</span><strong>{bonds.length ? "Nincs megadva" : "—"}</strong></div><div className="asset-count"><span>{bonds.length.toString().padStart(2, "0")}</span><small>pozíció</small></div></div><div className="asset-progress"><span style={{ width: `${currentValue ? Math.min(100, bondValue / currentValue * 100) : 0}%` }}/></div></article><article className="asset-card market-card"><div className="asset-card-head"><div className="asset-symbol market-symbol">↗</div><span className="asset-type">RÉSZVÉNY &amp; CRYPTO</span><span className="asset-menu"><Icon name="dots" size={18}/></span></div><div className="asset-amount">{compactUsd(marketValueUsd)}</div><div className="asset-bottom"><div><span className="asset-caption">USD-alapú piaci érték</span><strong>{marketItems.length} aktív pozíció</strong></div><div className="asset-count"><span>{marketItems.length.toString().padStart(2, "0")}</span><small>pozíció</small></div></div><div className="asset-progress market-progress"><span style={{ width: `${currentValue ? Math.min(100, marketValueHuf / currentValue * 100) : 0}%` }}/></div></article></div></section>

          <section className="portfolio-section" id="portfolio"><div className="section-heading portfolio-heading"><div><h2>Portfólió</h2><p>A befektetéseid áttekintése és kezelése</p></div><button className="outline-button" onClick={() => setModal("investment")}><Icon name="plus" size={16}/> Új pozíció</button></div><div className="table-wrap"><div className="table-toolbar"><div className="tabs">{(["Összes", "Állampapír", "Részvény", "Crypto"] as const).map((item) => <button key={item} className={tab === item ? "tab active-tab" : "tab"} onClick={() => setTab(item)}>{item}{item === "Összes" && <span>{visible.length}</span>}</button>)}</div><div className="table-tools"><button className="filter-button"><span>☷</span> Szűrés</button><button className="icon-button table-search" aria-label="Keresés"><Icon name="search" size={17}/></button></div></div><div className="table-scroll"><table><thead><tr><th>ESZKÖZ</th><th>PROFIL</th><th>VÁSÁRLÁS DÁTUMA</th><th className="align-right">MENNYISÉG</th><th className="align-right">BESZERZÉSI ÁR</th><th className="align-right">JELENLEGI ÉRTÉK</th><th className="align-right">HOZAM</th><th/></tr></thead><tbody>{visible.map((item) => {
              const isBond = item.kind === "Állampapír";
              const pnl = (item.currentPrice - item.buyPrice) * item.quantity * 1;
              const cost = item.buyPrice * item.quantity * 1;
              const currency = isBond ? "HUF" : "USD";
              return <tr key={item.id}><td><div className="asset-cell"><span className={`ticker-icon ${item.kind === "Állampapír" ? "ticker-bond" : item.kind === "Crypto" ? "ticker-crypto" : "ticker-stock"}`}>{item.kind === "Állampapír" ? "₣" : item.kind === "Crypto" ? "₿" : item.ticker.slice(0, 1)}</span><span><strong>{item.name}</strong><small>{item.ticker} <i>·</i> {item.kind}</small></span></div></td><td><span className="profile-tag">{item.profile}</span></td><td className="date-cell">{dateLabel(item.boughtAt)}</td><td className="align-right numeric">{new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 4 }).format(item.quantity)} <span className="unit">{item.kind === "Állampapír" ? "Ft névérték" : item.kind === "Crypto" ? "db" : "db"}</span></td><td className="align-right numeric">{money(item.buyPrice, currency)}{item.kind === "Állampapír" ? " / 1 Ft" : ""}</td><td className="align-right numeric">{money(item.quantity * item.currentPrice * (isBond ? 1 : 1), isBond ? "HUF" : "USD")}</td><td className="align-right"><span className={`pnl-badge ${pnl >= 0 ? "pnl-up" : "pnl-down"}`}>{pnl >= 0 ? "+" : "−"}{Math.abs(cost ? pnl / cost * 100 : 0).toFixed(2)}%</span></td><td><div className="row-actions"><button className="icon-button row-menu" title="Pozíció lezárása" onClick={() => { setCloseTarget(item); setCloseForm({ date: new Date().toISOString().slice(0, 10), price: String(item.currentPrice) }); setModal("close"); }}>✓</button><button className="icon-button row-menu delete-action" title="Befektetés törlése" onClick={() => { setDeleteTarget(item); setModal("delete"); }}><Icon name="close" size={15}/></button></div></td></tr>;
            })}</tbody></table>{visible.length === 0 && <div className="empty-state">Itt még nincs aktív befektetés. <button onClick={() => setModal("investment")}>Adj hozzá egyet</button></div>}</div><div className="table-footer"><span>{visible.length} befektet\u00e9s megjelen\u00edtve</span><span>{feedStatus === "connected" ? "R\u00e9szv\u00e9ny/crypto: Finnhub \u00e9l\u0151 adatok" : feedStatus === "missing-key" ? "A Finnhub kulcs be\u00e1ll\u00edt\u00e1sa ut\u00e1n friss\u00fclnek az \u00e1rak" : "R\u00e9szv\u00e9ny/crypto: v\u00e1rakoz\u00e1s Finnhub adatokra"} <i>\u00b7</i> Az \u00e1llampap\u00edr-\u00e9rt\u00e9k k\u00e9zi adat</span></div></div></section>
          <footer className="page-footer"><span>folio<span className="brand-period">.</span> <i>Portfólió áttekintés, egyszerűen.</i></span><span>Az adatok ezen az eszközön tárolódnak.</span></footer>
        </div>
      </section>

      {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><div><div className="eyebrow">PORTFÓLIÓ KEZELÉSE</div><h2 id="modal-title">{modal === "profile" ? "Új profil létrehozása" : modal === "close" ? "Pozíció lezárása" : modal === "delete" ? "Befektetés törlése" : "Befektetés hozzáadása"}</h2></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Bezárás"><Icon name="close"/></button></div>{modal === "profile" ? <form onSubmit={(event) => { event.preventDefault(); const trimmed = newProfile.trim(); if (trimmed && !profiles.includes(trimmed)) { setProfiles((items) => [...items, trimmed]); setProfile(trimmed); } setNewProfile(""); setModal(null); }}><label className="form-label">Profil neve<input autoFocus required maxLength={32} placeholder="esim. Nyugdíj-megtakarítás" value={newProfile} onChange={(event) => setNewProfile(event.target.value)}/></label><div className="modal-actions"><button className="outline-button" type="button" onClick={() => setModal(null)}>Mégse</button><button className="primary-button" type="submit"><Icon name="plus" size={16}/> Profil létrehozása</button></div></form> : modal === "close" && closeTarget ? <form onSubmit={(event) => { event.preventDefault(); setHoldings((items) => items.map((holding) => holding.id === closeTarget.id ? { ...holding, status: "closed", closedAt: closeForm.date, closedPrice: Number(closeForm.price) } : holding)); setModal(null); setCloseTarget(null); }}><p className="close-summary">{closeTarget.name} <span>{closeTarget.ticker} · {closeTarget.profile}</span></p><div className="form-grid"><label className="form-label">Lezárás dátuma<input required type="date" value={closeForm.date} onChange={(event) => setCloseForm({ ...closeForm, date: event.target.value })}/></label><label className="form-label">Eladási ár / egység<input required min="0" step="any" type="number" value={closeForm.price} onChange={(event) => setCloseForm({ ...closeForm, price: event.target.value })}/></label></div><p className="form-note">A pozíció kikerül az aktív összesítőből. A lezárási adatok mentve maradnak az eszközödön.</p><div className="modal-actions"><button className="outline-button" type="button" onClick={() => setModal(null)}>Mégse</button><button className="primary-button" type="submit">Pozíció lezárása</button></div></form> : modal === "delete" && deleteTarget ? <div><p className="close-summary">{deleteTarget.name}<span>{deleteTarget.ticker} · {deleteTarget.profile}</span></p><p className="form-note">A törlés eltávolítja ezt a pozíciót a portfóliódból. Ez a művelet nem vonható vissza.</p><div className="modal-actions"><button className="outline-button" type="button" onClick={() => { setModal(null); setDeleteTarget(null); }}>Mégse</button><button className="danger-button" type="button" onClick={() => { setHoldings((items) => items.filter((holding) => holding.id !== deleteTarget.id)); setModal(null); setDeleteTarget(null); }}>Végleges törlés</button></div></div> : <form onSubmit={addHolding}>
  <div className="form-grid">
    <label className="form-label full-span">Profil<select value={form.profile} onChange={(event) => setForm({ ...form, profile: event.target.value })}>{profiles.map((item) => <option key={item}>{item}</option>)}</select></label>
    <label className="form-label full-span">Eszköztípus<select value={form.kind} onChange={(event) => { const kind = event.target.value as AssetKind; setForm({ ...form, kind, name: "", ticker: "", marketSymbol: "", currentPrice: "" }); setAssetQuery(""); setSelectedAsset(null); setAssetSearchError(""); }}><option>Állampapír</option><option>Részvény</option><option>Crypto</option></select></label>
    {form.kind === "Állampapír" ? <>
      <label className="form-label">Állampapír neve<input required placeholder="pl. Diszkont Kincstárjegy" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })}/></label>
      <label className="form-label">Azonosító (opcionális)<input placeholder="pl. DKJ" value={form.ticker} onChange={(event) => setForm({ ...form, ticker: event.target.value })}/></label>
    </> : <div className="market-search full-span">
      <label className="form-label">Keresés a Finnhub eszközei között<input type="search" autoComplete="off" placeholder={form.kind === "Crypto" ? "Coin vagy pár, pl. Bitcoin, BTC/USDT" : "Vállalat neve vagy ticker, pl. Apple, AAPL"} value={assetQuery} onChange={(event) => { setAssetQuery(event.target.value); setSelectedAsset(null); setForm((value) => ({ ...value, name: "", ticker: "", marketSymbol: "", currentPrice: "" })); }}/></label>
      {assetSearchLoading && <div className="asset-search-message">Finnhub-eszközök keresése…</div>}
      {assetResults.length > 0 && <div className="asset-results">{assetResults.map((asset) => <button type="button" className="asset-result" key={asset.symbol} onClick={() => chooseMarketAsset(asset)}><span><strong>{asset.description}</strong><small>{asset.displaySymbol} · {asset.kind === "Crypto" ? "Binance" : "US-tőzsde"}</small></span><i>Választás →</i></button>)}</div>}
      {assetQuery.trim().length >= 2 && !assetSearchLoading && assetResults.length === 0 && !assetSearchError && !selectedAsset && <div className="asset-search-message">Nincs találat erre a keresésre.</div>}
      {selectedAsset && <div className="selected-asset">Kiválasztva: <strong>{selectedAsset.description}</strong> · {selectedAsset.displaySymbol}</div>}
      {assetSearchError && <div className="search-error">{assetSearchError}</div>}
    </div>}
    <label className="form-label">Vásárlás dátuma<input required type="date" value={form.boughtAt} onChange={(event) => setForm({ ...form, boughtAt: event.target.value })}/></label>
    <label className="form-label">Mennyiség<input required type="number" min="0.00000001" step="any" placeholder={form.kind === "Állampapír" ? "Névérték forintban" : "Darabszám"} value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })}/></label>
    <label className="form-label">Vételi ár / egység<input required type="number" min="0.00000001" step="any" placeholder={form.kind === "Állampapír" ? "Ár 1 Ft névértékre" : "Árfolyam"} value={form.buyPrice} onChange={(event) => setForm({ ...form, buyPrice: event.target.value })}/></label>
    <label className="form-label">Jelenlegi ár<input type="number" min="0" step="any" readOnly={form.kind !== "Állampapír"} placeholder={form.kind === "Állampapír" ? "Kézzel megadható" : selectedAsset ? "Finnhub-adat betöltése…" : "Válassz Finnhub-eszközt"} value={form.currentPrice} onChange={(event) => setForm({ ...form, currentPrice: event.target.value })}/></label>
    {form.kind === "Állampapír" && <label className="form-label">Lejárat dátuma<input type="date" value={form.maturity} onChange={(event) => setForm({ ...form, maturity: event.target.value })}/></label>}
  </div>
  <p className="form-note">Részvényeknél és cryptónál Finnhub-találatot választasz; a név, ticker és piaci azonosító automatikusan kitöltődik. A mennyiséget, vételi dátumot és vételi árat te adod meg. Az állampapír aktuális ára kézzel rögzíthető.</p>
  <div className="modal-actions"><button className="outline-button" type="button" onClick={() => setModal(null)}>Mégse</button><button className="primary-button" type="submit" disabled={form.kind !== "Állampapír" && !selectedAsset}><Icon name="plus" size={16}/> Befektetés mentése</button></div>
</form>}</section></div>}
    </main>
  );
}


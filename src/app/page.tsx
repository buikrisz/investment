"use client";

import { useEffect, useMemo, useState } from "react";

type AssetKind = "Állampapír" | "Részvény" | "Crypto";
type Holding = {
  id: string;
  profile: string;
  name: string;
  ticker: string;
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

const initialHoldings: Holding[] = [
  { id: "h1", profile: "Saját portfólió", name: "Prémium Magyar Állampapír", ticker: "PMÁP", kind: "Állampapír", boughtAt: "2025-03-12", quantity: 800000, buyPrice: 1, currentPrice: 1.073, maturity: "2029-03-21", status: "active" },
  { id: "h2", profile: "Saját portfólió", name: "Diszkont Kincstárjegy", ticker: "DKJ", kind: "Állampapír", boughtAt: "2025-10-04", quantity: 500000, buyPrice: 0.965, currentPrice: 1, maturity: "2026-10-07", status: "active" },
  { id: "h3", profile: "Saját portfólió", name: "Apple Inc.", ticker: "AAPL", kind: "Részvény", boughtAt: "2025-07-18", quantity: 4, buyPrice: 198.40, currentPrice: 213.07, status: "active" },
  { id: "h4", profile: "Saját portfólió", name: "Bitcoin", ticker: "BTC", kind: "Crypto", boughtAt: "2025-11-02", quantity: 0.025, buyPrice: 94200, currentPrice: 101320, status: "active" },
  { id: "h5", profile: "Hosszú táv", name: "Microsoft Corporation", ticker: "MSFT", kind: "Részvény", boughtAt: "2025-06-11", quantity: 3, buyPrice: 425.20, currentPrice: 451.86, status: "active" },
];

const money = (value: number, currency = "HUF") => new Intl.NumberFormat("hu-HU", { style: "currency", currency, maximumFractionDigits: currency === "HUF" ? 0 : 2 }).format(value);
const compactMoney = (value: number) => new Intl.NumberFormat("hu-HU", { notation: "compact", maximumFractionDigits: 1 }).format(value) + " Ft";
const dateLabel = (value: string) => new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "short", day: "numeric" }).format(new Date(`${value}T12:00:00`));
const marketSymbol = (holding: Holding) => {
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
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
    chevron: <path d="m7 10 5 5 5-5"/>,
    arrow: <><path d="M7 17 17 7M7 7h10v10"/></>,
    dots: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
  };
  return <svg {...common} aria-hidden="true">{paths[name] ?? paths.grid}</svg>;
}

export default function Home() {
  const [profiles, setProfiles] = useState(["Saját portfólió", "Hosszú táv"]);
  const [holdings, setHoldings] = useState(initialHoldings);
  const [profile, setProfile] = useState("Mindegyik profil");
  const [tab, setTab] = useState<"Összes" | AssetKind>("Összes");
  const [modal, setModal] = useState<"investment" | "profile" | "close" | null>(null);
  const [closeTarget, setCloseTarget] = useState<Holding | null>(null);
  const [closeForm, setCloseForm] = useState({ date: "", price: "" });
  const [ready, setReady] = useState(false);
  const [newProfile, setNewProfile] = useState("");
  const [todayLabel, setTodayLabel] = useState("");
  const [feedStatus, setFeedStatus] = useState<"connecting" | "connected" | "missing-key" | "error" | "reconnecting" | "idle">("connecting");
  const [form, setForm] = useState({ profile: "Saját portfólió", kind: "Állampapír" as AssetKind, name: "", ticker: "", boughtAt: "", quantity: "", buyPrice: "", currentPrice: "", maturity: "" });

  useEffect(() => {
    const saved = localStorage.getItem("investment-dashboard-v1");
    if (saved) {
      try {
        const data = JSON.parse(saved) as { profiles?: string[]; holdings?: Holding[] };
        if (data.profiles?.length) setProfiles(data.profiles);
        if (data.holdings) setHoldings(data.holdings);
      } catch { /* use the starter portfolio if browser storage is invalid */ }
    }
    setForm((value) => ({ ...value, boughtAt: value.boughtAt || new Date().toISOString().slice(0, 10) }));
    setTodayLabel(new Intl.DateTimeFormat("hu-HU", { weekday: "long", year: "numeric", month: "long", day: "numeric" }).format(new Date()).toLocaleUpperCase("hu-HU"));
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) localStorage.setItem("investment-dashboard-v1", JSON.stringify({ profiles, holdings }));
  }, [profiles, holdings, ready]);

  const watchSymbolsKey = useMemo(() => [...new Set(holdings.filter((item) => item.status === "active" && item.kind !== "Állampapír").map(marketSymbol).filter(Boolean))].join(","), [holdings]);
  const stockSymbolsKey = useMemo(() => [...new Set(holdings.filter((item) => item.status === "active" && item.kind === "Részvény").map((item) => item.ticker.trim().toUpperCase()).filter(Boolean))].join(","), [holdings]);

  useEffect(() => {
    if (!ready) return;
    if (!watchSymbolsKey) {
      setFeedStatus("idle");
      return;
    }
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(`${protocol}//${window.location.host}/api/market/ws`);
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
    return () => socket.close();
  }, [ready, watchSymbolsKey]);

  useEffect(() => {
    if (!ready || !stockSymbolsKey) return;
    const controller = new AbortController();
    fetch(`/api/market/quotes?symbols=${encodeURIComponent(stockSymbolsKey)}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return null;
        return await response.json() as { quotes?: Record<string, { c?: number }> };
      })
      .then((result) => {
        if (!result?.quotes) return;
        setHoldings((items) => {
          let changed = false;
          const next = items.map((item) => {
            const price = result.quotes?.[item.ticker.trim().toUpperCase()]?.c;
            if (item.status !== "active" || item.kind !== "Részvény" || typeof price !== "number" || price <= 0 || price === item.currentPrice) return item;
            changed = true;
            return { ...item, currentPrice: price };
          });
          return changed ? next : items;
        });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [ready, stockSymbolsKey]);

  const visible = useMemo(() => holdings.filter((item) => item.status === "active" && (profile === "Mindegyik profil" || item.profile === profile) && (tab === "Összes" || item.kind === tab)), [holdings, profile, tab]);
  const totalInvested = visible.reduce((sum, item) => sum + item.quantity * item.buyPrice * (item.kind === "Állampapír" ? 1 : 365), 0);
  const currentValue = visible.reduce((sum, item) => sum + item.quantity * item.currentPrice * (item.kind === "Állampapír" ? 1 : 365), 0);
  const gain = currentValue - totalInvested;
  const bonds = visible.filter((item) => item.kind === "Állampapír");
  const bondValue = bonds.reduce((sum, item) => sum + item.quantity * item.currentPrice, 0);
  const marketItems = visible.filter((item) => item.kind !== "Állampapír");
  const marketValue = marketItems.reduce((sum, item) => sum + item.quantity * item.currentPrice * 365, 0);

  function addHolding(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(form.quantity);
    const bought = Number(form.buyPrice);
    const current = Number(form.currentPrice || form.buyPrice);
    if (!form.name.trim() || !amount || !bought) return;
    setHoldings((items) => [{ id: crypto.randomUUID(), profile: form.profile, name: form.name.trim(), ticker: form.ticker.trim().toUpperCase() || form.name.trim().slice(0, 5).toUpperCase(), kind: form.kind, boughtAt: form.boughtAt, quantity: amount, buyPrice: bought, currentPrice: current, ...(form.kind === "Állampapír" && form.maturity ? { maturity: form.maturity } : {}), status: "active" }, ...items]);
    setModal(null);
    setForm({ profile: form.profile, kind: form.kind, name: "", ticker: "", boughtAt: new Date().toISOString().slice(0, 10), quantity: "", buyPrice: "", currentPrice: "", maturity: "" });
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
        <header className="topbar"><div className="breadcrumb">Portfólió <span>/</span> <strong>Áttekintés</strong></div><div className="top-actions"><span className={`market-status ${feedStatus}`}><i/>{feedStatus === "connected" ? "Finnhub \u00e9l\u0151" : feedStatus === "missing-key" ? "API-kulcs sz\u00fcks\u00e9ges" : feedStatus === "error" ? "Adatkapcsolati hiba" : feedStatus === "idle" ? "Nincs k\u00f6vetett eszk\u00f6z" : "Finnhub kapcsol\u00f3dik"}</span><button className="icon-button notification" aria-label="Értesítések"><Icon name="bell"/><i/></button><div className="top-avatar">B</div></div></header>
        <div className="content-wrap">
          <div className="page-heading"><div><div className="eyebrow">{todayLabel || "PORTFÓLIÓ ÁTTEKINTÉS"}</div><h1>Jó napot, Befektető <span>✳</span></h1><p>Kövesd egy helyen, hogyan alakul a portfóliód.</p></div><button className="primary-button" onClick={() => setModal("investment")}><Icon name="plus" size={18}/> Befektetés hozzáadása</button></div>

          <div className="overview-toolbar"><div className="period-control"><span className="filter-symbol">⌘</span><label htmlFor="profile-filter">Nézet</label><select id="profile-filter" value={profile} onChange={(event) => setProfile(event.target.value)}><option>Mindegyik profil</option>{profiles.map((item) => <option key={item}>{item}</option>)}</select><Icon name="chevron" size={15}/></div><button className="text-button" onClick={() => setModal("profile")}><Icon name="plus" size={16}/> Új profil</button><span className="updated-label">Frissítve most</span></div>

          <section className="summary-grid" aria-label="Portfólió összesítő">
            <article className="summary-card total-card"><div className="card-top"><span>Aktív befektetések értéke</span><span className="card-icon dark"><Icon name="wallet" size={18}/></span></div><div className="metric-value">{compactMoney(currentValue)}</div><div className="metric-foot"><span className="positive-pill"><Icon name="arrow" size={13}/> {totalInvested ? `${(gain / totalInvested * 100).toFixed(2)}%` : "0,00%"}</span><span>a bekerülési értékhez képest</span></div><div className="mini-chart"><svg viewBox="0 0 380 78" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#b4e5cf" stopOpacity=".42"/><stop offset="1" stopColor="#b4e5cf" stopOpacity="0"/></linearGradient></defs><path d="M0 64 C22 60 28 50 48 54 S75 65 93 47 S123 52 141 43 S164 49 184 34 S206 39 227 30 S251 42 273 27 S303 31 321 16 S350 23 380 7 V78 H0Z" fill="url(#fill)"/><path d="M0 64 C22 60 28 50 48 54 S75 65 93 47 S123 52 141 43 S164 49 184 34 S206 39 227 30 S251 42 273 27 S303 31 321 16 S350 23 380 7" fill="none" stroke="#49a983" strokeWidth="2.5"/></svg></div></article>
            <article className="summary-card"><div className="card-top"><span>Bekerülési érték</span><span className="card-icon"><Icon name="wallet" size={18}/></span></div><div className="metric-value">{compactMoney(totalInvested)}</div><div className="metric-foot muted">Aktív pozíciók összesen</div><div className="small-bars"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div></article>
            <article className="summary-card"><div className="card-top"><span>Nem realizált eredmény</span><span className="card-icon green"><Icon name="chart" size={18}/></span></div><div className={`metric-value ${gain >= 0 ? "green-text" : "red-text"}`}>{gain >= 0 ? "+" : "−"}{compactMoney(Math.abs(gain))}</div><div className="metric-foot"><span className={gain >= 0 ? "positive-text" : "negative-text"}>{gain >= 0 ? "▲" : "▼"} {totalInvested ? `${Math.abs(gain / totalInvested * 100).toFixed(2)}%` : "0,00%"}</span><span> összesített változás</span></div><div className="result-line"><span/><span/><span/><span/><span/><span/><span/><span/><span/><span/><span/><span/><span/><span/><span/></div></article>
          </section>

            <section className="asset-overview"><div className="section-heading"><div><h2>Eszközosztályok</h2><p>Az aktív befektetéseid megoszlása</p></div><button className="subtle-button" onClick={() => setTab("Összes")}>Részletek <span>→</span></button></div><div className="asset-grid"><article className="asset-card bond-card"><div className="asset-card-head"><div className="asset-symbol bond-symbol">₣</div><span className="asset-type">MAGYAR ÁLLAMPAPÍR</span><span className="asset-menu"><Icon name="dots" size={18}/></span></div><div className="asset-amount">{compactMoney(bondValue)}</div><div className="asset-bottom"><div><span className="asset-caption">Becsült érték lejáratkor</span><strong>{compactMoney(bonds.reduce((sum, item) => sum + item.quantity * (item.currentPrice + Math.max(0, item.currentPrice - item.buyPrice)), 0))}</strong></div><div className="asset-count"><span>{bonds.length.toString().padStart(2, "0")}</span><small>pozíció</small></div></div><div className="asset-progress"><span style={{ width: `${currentValue ? Math.min(100, bondValue / currentValue * 100) : 0}%` }}/></div></article><article className="asset-card market-card"><div className="asset-card-head"><div className="asset-symbol market-symbol">↗</div><span className="asset-type">RÉSZVÉNY &amp; CRYPTO</span><span className="asset-menu"><Icon name="dots" size={18}/></span></div><div className="asset-amount">{compactMoney(marketValue)}</div><div className="asset-bottom"><div><span className="asset-caption">USD/HUF becslés: 365 Ft</span><strong>{marketItems.length} aktív pozíció</strong></div><div className="asset-count"><span>{marketItems.length.toString().padStart(2, "0")}</span><small>pozíció</small></div></div><div className="asset-progress market-progress"><span style={{ width: `${currentValue ? Math.min(100, marketValue / currentValue * 100) : 0}%` }}/></div></article></div></section>

          <section className="portfolio-section" id="portfolio"><div className="section-heading portfolio-heading"><div><h2>Portfólió</h2><p>A befektetéseid áttekintése és kezelése</p></div><button className="outline-button" onClick={() => setModal("investment")}><Icon name="plus" size={16}/> Új pozíció</button></div><div className="table-wrap"><div className="table-toolbar"><div className="tabs">{(["Összes", "Állampapír", "Részvény", "Crypto"] as const).map((item) => <button key={item} className={tab === item ? "tab active-tab" : "tab"} onClick={() => setTab(item)}>{item}{item === "Összes" && <span>{visible.length}</span>}</button>)}</div><div className="table-tools"><button className="filter-button"><span>☷</span> Szűrés</button><button className="icon-button table-search" aria-label="Keresés"><Icon name="search" size={17}/></button></div></div><div className="table-scroll"><table><thead><tr><th>ESZKÖZ</th><th>PROFIL</th><th>VÁSÁRLÁS DÁTUMA</th><th className="align-right">MENNYISÉG</th><th className="align-right">BESZERZÉSI ÁR</th><th className="align-right">JELENLEGI ÉRTÉK</th><th className="align-right">HOZAM</th><th/></tr></thead><tbody>{visible.map((item) => {
              const isBond = item.kind === "Állampapír";
              const pnl = (item.currentPrice - item.buyPrice) * item.quantity * (isBond ? 1 : 365);
              const cost = item.buyPrice * item.quantity * (isBond ? 1 : 365);
              const currency = isBond ? "HUF" : "USD";
              return <tr key={item.id}><td><div className="asset-cell"><span className={`ticker-icon ${item.kind === "Állampapír" ? "ticker-bond" : item.kind === "Crypto" ? "ticker-crypto" : "ticker-stock"}`}>{item.kind === "Állampapír" ? "₣" : item.kind === "Crypto" ? "₿" : item.ticker.slice(0, 1)}</span><span><strong>{item.name}</strong><small>{item.ticker} <i>·</i> {item.kind}</small></span></div></td><td><span className="profile-tag">{item.profile}</span></td><td className="date-cell">{dateLabel(item.boughtAt)}</td><td className="align-right numeric">{new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 4 }).format(item.quantity)} <span className="unit">{item.kind === "Állampapír" ? "Ft névérték" : item.kind === "Crypto" ? "db" : "db"}</span></td><td className="align-right numeric">{money(item.buyPrice, currency)}{item.kind === "Állampapír" ? " / 1 Ft" : ""}</td><td className="align-right numeric">{money(item.quantity * item.currentPrice * (isBond ? 1 : 1), isBond ? "HUF" : "USD")}</td><td className="align-right"><span className={`pnl-badge ${pnl >= 0 ? "pnl-up" : "pnl-down"}`}>{pnl >= 0 ? "+" : "−"}{Math.abs(cost ? pnl / cost * 100 : 0).toFixed(2)}%</span></td><td><div className="row-actions"><button className="icon-button row-menu" title="Pozíció lezárása" onClick={() => { setCloseTarget(item); setCloseForm({ date: new Date().toISOString().slice(0, 10), price: String(item.currentPrice) }); setModal("close"); }}>✓</button><button className="icon-button row-menu delete-action" title="Befektetés törlése" onClick={() => setHoldings((items) => items.filter((holding) => holding.id !== item.id))}><Icon name="close" size={15}/></button></div></td></tr>;
            })}</tbody></table>{visible.length === 0 && <div className="empty-state">Itt még nincs aktív befektetés. <button onClick={() => setModal("investment")}>Adj hozzá egyet</button></div>}</div><div className="table-footer"><span>{visible.length} befektet\u00e9s megjelen\u00edtve</span><span>{feedStatus === "connected" ? "R\u00e9szv\u00e9ny/crypto: Finnhub \u00e9l\u0151 adatok" : feedStatus === "missing-key" ? "A Finnhub kulcs be\u00e1ll\u00edt\u00e1sa ut\u00e1n friss\u00fclnek az \u00e1rak" : "R\u00e9szv\u00e9ny/crypto: v\u00e1rakoz\u00e1s Finnhub adatokra"} <i>\u00b7</i> Az \u00e1llampap\u00edr-\u00e9rt\u00e9k k\u00e9zi adat</span></div></div></section>
          <footer className="page-footer"><span>folio<span className="brand-period">.</span> <i>Portfólió áttekintés, egyszerűen.</i></span><span>Az adatok ezen az eszközön tárolódnak.</span></footer>
        </div>
      </section>

      {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><div><div className="eyebrow">PORTFÓLIÓ KEZELÉSE</div><h2 id="modal-title">{modal === "profile" ? "Új profil létrehozása" : modal === "close" ? "Pozíció lezárása" : "Befektetés hozzáadása"}</h2></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Bezárás"><Icon name="close"/></button></div>{modal === "profile" ? <form onSubmit={(event) => { event.preventDefault(); const trimmed = newProfile.trim(); if (trimmed && !profiles.includes(trimmed)) { setProfiles((items) => [...items, trimmed]); setProfile(trimmed); } setNewProfile(""); setModal(null); }}><label className="form-label">Profil neve<input autoFocus required maxLength={32} placeholder="esim. Nyugdíj-megtakarítás" value={newProfile} onChange={(event) => setNewProfile(event.target.value)}/></label><div className="modal-actions"><button className="outline-button" type="button" onClick={() => setModal(null)}>Mégse</button><button className="primary-button" type="submit"><Icon name="plus" size={16}/> Profil létrehozása</button></div></form> : modal === "close" && closeTarget ? <form onSubmit={(event) => { event.preventDefault(); setHoldings((items) => items.map((holding) => holding.id === closeTarget.id ? { ...holding, status: "closed", closedAt: closeForm.date, closedPrice: Number(closeForm.price) } : holding)); setModal(null); setCloseTarget(null); }}><p className="close-summary">{closeTarget.name} <span>{closeTarget.ticker} · {closeTarget.profile}</span></p><div className="form-grid"><label className="form-label">Lezárás dátuma<input required type="date" value={closeForm.date} onChange={(event) => setCloseForm({ ...closeForm, date: event.target.value })}/></label><label className="form-label">Eladási ár / egység<input required min="0" step="any" type="number" value={closeForm.price} onChange={(event) => setCloseForm({ ...closeForm, price: event.target.value })}/></label></div><p className="form-note">A pozíció kikerül az aktív összesítőből. A lezárási adatok mentve maradnak az eszközödön.</p><div className="modal-actions"><button className="outline-button" type="button" onClick={() => setModal(null)}>Mégse</button><button className="primary-button" type="submit">Pozíció lezárása</button></div></form> : <form onSubmit={addHolding}><div className="form-grid"><label className="form-label full-span">Profil<select value={form.profile} onChange={(event) => setForm({ ...form, profile: event.target.value })}>{profiles.map((item) => <option key={item}>{item}</option>)}</select></label><label className="form-label">Eszköztípus<select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as AssetKind })}><option>Állampapír</option><option>Részvény</option><option>Crypto</option></select></label><label className="form-label">Név<input required placeholder={form.kind === "Állampapír" ? "pl. Diszkont Kincstárjegy" : "pl. Apple Inc."} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })}/></label><label className="form-label">Azonosító / ticker<input placeholder="pl. DKJ, AAPL, BTC" value={form.ticker} onChange={(event) => setForm({ ...form, ticker: event.target.value })}/></label><label className="form-label">Vásárlás dátuma<input required type="date" value={form.boughtAt} onChange={(event) => setForm({ ...form, boughtAt: event.target.value })}/></label><label className="form-label">Mennyiség<input required type="number" min="0.00000001" step="any" placeholder={form.kind === "Állampapír" ? "Névérték forintban" : "Darabszám"} value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })}/></label><label className="form-label">Vételi ár / egység<input required type="number" min="0.00000001" step="any" placeholder={form.kind === "Állampapír" ? "Ár 1 Ft névértékre" : "Árfolyam"} value={form.buyPrice} onChange={(event) => setForm({ ...form, buyPrice: event.target.value })}/></label><label className="form-label">Jelenlegi ár<input type="number" min="0" step="any" placeholder="Alapértelmezés: vételi ár" value={form.currentPrice} onChange={(event) => setForm({ ...form, currentPrice: event.target.value })}/></label>{form.kind === "Állampapír" && <label className="form-label">Lejárat dátuma<input type="date" value={form.maturity} onChange={(event) => setForm({ ...form, maturity: event.target.value })}/></label>}</div><p className="form-note">Az árfolyam mezők kézzel megadott bemutató adatokat használnak. Élő piaci adatkapcsolat még nincs beállítva.</p><div className="modal-actions"><button className="outline-button" type="button" onClick={() => setModal(null)}>Mégse</button><button className="primary-button" type="submit"><Icon name="plus" size={16}/> Befektetés mentése</button></div></form>}</section></div>}
    </main>
  );
}


"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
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
  recurringAmount?: number;
  recurringStartDate?: string;
  recurringEndDate?: string;
  bondCurrency?: "HUF" | "EUR";
};
type Portfolio = { profiles: string[]; holdings: Holding[] };
type Draft = Omit<Holding, "quantity" | "buyPrice" | "currentPrice" | "closedPrice" | "recurringAmount"> & { quantity: string; buyPrice: string; currentPrice: string; closedPrice: string; recurringAmount: string };
type Totals = { HUF: { all: number; exempt: number; taxable: number }; USD: { all: number; exempt: number; taxable: number } };

const money = (value: number, currency: string) => new Intl.NumberFormat("hu-HU", { style: "currency", currency, maximumFractionDigits: currency === "HUF" ? 0 : 2 }).format(value);
const initialYear = () => String(new Date().getFullYear());

export default function TransactionsPage() {
  const [portfolio, setPortfolio] = useState<Portfolio>({ profiles: [], holdings: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [profileFilter, setProfileFilter] = useState("Mindegyik profil");
  const [kindFilter, setKindFilter] = useState("Mindegyik típus");
  const [statusFilter, setStatusFilter] = useState("Mindegyik állapot");
  const [page, setPage] = useState(1);
  const [selectedYear, setSelectedYear] = useState("");
  const [reportProfile, setReportProfile] = useState("Mindegyik profil");
  const [editing, setEditing] = useState<Holding | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/portfolio", { cache: "no-store" });
        if (!response.ok) throw new Error("Nem sikerült betölteni a tranzakciókat.");
        const result = await response.json() as { portfolio: Portfolio | null };
        let loaded = result.portfolio;
        if (!loaded) {
          loaded = { profiles: ["Saját portfólió"], holdings: [] };
          const legacy = localStorage.getItem("investment-dashboard-v1");
          if (legacy) {
            try {
              const old = JSON.parse(legacy) as Partial<Portfolio>;
              const holdings = (old.holdings ?? []).filter((item) => !["h1", "h2", "h3", "h4", "h5"].includes(item.id)).map((item) => ({ ...item, taxExempt: typeof item.taxExempt === "boolean" ? item.taxExempt : item.kind === "Állampapír" }));
              const usedProfiles = new Set(holdings.map((item) => item.profile));
              loaded = { profiles: [...new Set(["Saját portfólió", ...(old.profiles ?? []).filter((item) => item !== "Hosszú táv" || usedProfiles.has(item))])], holdings };
            } catch { /* Ignore malformed legacy browser data. */ }
          }
          const migrated = await fetch("/api/portfolio", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(loaded) });
          if (!migrated.ok) throw new Error("Nem sikerült elmenteni a portfóliót.");
        }
        if (cancelled) return;
        setPortfolio(loaded);
        const years = loaded.holdings.flatMap((holding) => holding.status === "closed" && holding.closedAt && typeof holding.closedPrice === "number" ? [holding.closedAt.slice(0, 4)] : []).sort();
        setSelectedYear(years.at(-1) ?? initialYear());
        const id = new URLSearchParams(window.location.search).get("edit");
        const selected = id ? loaded.holdings.find((holding) => holding.id === id) : undefined;
        if (selected) openEditor(selected);
      } catch (loadError) {
        if (!cancelled) { setError(loadError instanceof Error ? loadError.message : "Betöltési hiba."); setSelectedYear(initialYear()); }
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, []);

  function openEditor(holding: Holding) {
    setEditing(holding);
    setDraft({ ...holding, taxExempt: typeof holding.taxExempt === "boolean" ? holding.taxExempt : holding.kind === "Állampapír", quantity: String(holding.quantity), buyPrice: String(holding.buyPrice), currentPrice: String(holding.currentPrice), closedPrice: holding.closedPrice === undefined ? "" : String(holding.closedPrice), recurringAmount: holding.recurringAmount === undefined ? "" : String(holding.recurringAmount), recurringStartDate: holding.recurringStartDate ?? "", recurringEndDate: holding.recurringEndDate ?? "" });
  }

  const filtered = useMemo(() => portfolio.holdings.filter((holding) => {
    const text = `${holding.name} ${holding.ticker} ${holding.marketSymbol ?? ""}`.toLocaleLowerCase("hu");
    return (!query || text.includes(query.toLocaleLowerCase("hu"))) && (profileFilter === "Mindegyik profil" || holding.profile === profileFilter) && (kindFilter === "Mindegyik típus" || holding.kind === kindFilter) && (statusFilter === "Mindegyik állapot" || (statusFilter === "Aktív" ? holding.status === "active" : holding.status === "closed"));
  }), [portfolio.holdings, query, profileFilter, kindFilter, statusFilter]);
  const pageSize = 20;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const shown = filtered.slice((page - 1) * pageSize, page * pageSize);
  const reportYears = useMemo(() => [...new Set([selectedYear, ...portfolio.holdings.flatMap((holding) => holding.status === "closed" && holding.closedAt && typeof holding.closedPrice === "number" ? [holding.closedAt.slice(0, 4)] : [])].filter(Boolean))].sort((a, b) => b.localeCompare(a)), [portfolio.holdings, selectedYear]);
  const annualClosed = portfolio.holdings.filter((holding) => holding.status === "closed" && holding.closedAt?.slice(0, 4) === selectedYear && (reportProfile === "Mindegyik profil" || holding.profile === reportProfile) && typeof holding.closedPrice === "number");
  const annualTotals = annualClosed.reduce<Totals>((totals, holding) => {
    const result = ((holding.closedPrice ?? holding.buyPrice) - holding.buyPrice) * holding.quantity;
    const currency = holding.kind === "Állampapír" || holding.kind === "Egyéb" ? "HUF" : "USD";
    const exempt = holding.taxExempt ?? holding.kind === "Állampapír";
    totals[currency].all += result;
    totals[currency][exempt ? "exempt" : "taxable"] += result;
    return totals;
  }, { HUF: { all: 0, exempt: 0, taxable: 0 }, USD: { all: 0, exempt: 0, taxable: 0 } });

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editing || !draft) return;
    if (draft.recurringAmount && (!Number.isFinite(Number(draft.recurringAmount)) || Number(draft.recurringAmount) <= 0 || !draft.recurringStartDate)) { setError("A havi összeghez adj meg pozitív összeget és első befizetési dátumot."); return; }
    const updated: Holding = { ...editing, profile: draft.profile, name: draft.name.trim(), ticker: draft.ticker.trim().toUpperCase(), boughtAt: draft.boughtAt, quantity: Number(draft.quantity), buyPrice: Number(draft.buyPrice), currentPrice: Number(draft.currentPrice), taxExempt: draft.taxExempt ?? draft.kind === "Állampapír", recurringAmount: draft.recurringAmount ? Number(draft.recurringAmount) : undefined, recurringStartDate: draft.recurringAmount ? draft.recurringStartDate : undefined, recurringEndDate: draft.recurringAmount ? draft.recurringEndDate : undefined, ...(draft.maturity ? { maturity: draft.maturity } : { maturity: undefined }), status: draft.status, ...(draft.closedAt ? { closedAt: draft.closedAt } : { closedAt: undefined }), ...(draft.closedPrice ? { closedPrice: Number(draft.closedPrice) } : { closedPrice: undefined }) };
    const holdings = portfolio.holdings.map((holding) => holding.id === editing.id ? updated : holding);
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/portfolio", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profiles: portfolio.profiles, holdings }) });
      if (!response.ok) throw new Error("Nem sikerült menteni a módosítást.");
      setPortfolio({ ...portfolio, holdings });
      setEditing(null);
      setDraft(null);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Mentési hiba.");
    } finally { setSaving(false); }
  }

  const currencyPair = (huf: number, usd: number) => <div className="currency-pair"><div className={huf >= 0 ? "positive-text" : "negative-text"}><small>HUF</small><strong>{money(huf, "HUF")}</strong></div><div className={usd >= 0 ? "positive-text" : "negative-text"}><small>USD</small><strong>{money(usd, "USD")}</strong></div></div>;

  return <main className="profiles-page">
    <header className="profiles-topbar"><a className="profiles-brand" href="/">folio<span>.</span></a><div className="transaction-nav"><a href="/">← Áttekintés</a><a href="/profiles">Profilok</a></div></header>
    <div className="profiles-content transactions-content"><div className="eyebrow">TELJES BEFEKTETÉSI NAPLÓ</div><div className="profiles-title-row"><div><h1>Tranzakciók</h1><p>Keresd, szűrd és szerkeszd a befektetéseid minden adatát.</p></div><span className="profiles-count">{filtered.length} találat</span></div>
      <section className="tax-report"><div className="tax-report-heading"><div><h2>Éves realizált eredmény</h2><p>HUF és USD külön érték, nincs közöttük átváltás.</p></div><div className="tax-report-controls"><label>Profil<StyledSelect ariaLabel="Éves eredmény profilja" value={reportProfile} options={[{ value: "Mindegyik profil", label: "Mindegyik profil" }, ...portfolio.profiles.map((profile) => ({ value: profile, label: profile }))]} onChange={setReportProfile}/></label><label>Év<StyledSelect ariaLabel="Adókimutatás éve" value={selectedYear} options={reportYears.map((year) => ({ value: year, label: year }))} onChange={setSelectedYear}/></label></div></div><div className="tax-report-cards"><article><span>Teljes realizált eredmény</span>{currencyPair(annualTotals.HUF.all, annualTotals.USD.all)}</article><article><span>Adómentes befektetések eredménye</span>{currencyPair(annualTotals.HUF.exempt, annualTotals.USD.exempt)}</article><article><span>Adókötelesnek jelölt befektetések eredménye</span>{currencyPair(annualTotals.HUF.taxable, annualTotals.USD.taxable)}</article><article><span>Lezárt tételek</span><strong className="closed-count-value">{annualClosed.length}</strong><small>rögzített eladás</small></article></div><p className="tax-report-note">Az eredmény a lezárt mennyiség és a vételi/eladási ár különbségéből számol. A kimutatás nem tartalmaz díjakat, adókulcsot vagy adófizetési becslést.</p></section>
      <section className="transaction-filters"><label className="transaction-search">Keresés<input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Név, ticker vagy piaci azonosító"/></label><label>Profil<StyledSelect ariaLabel="Tranzakciók profil szűrője" value={profileFilter} options={[{ value: "Mindegyik profil", label: "Mindegyik profil" }, ...portfolio.profiles.map((profile) => ({ value: profile, label: profile }))]} onChange={(value) => { setProfileFilter(value); setPage(1); }}/></label><label>Típus<StyledSelect ariaLabel="Tranzakciók eszköztípus szűrője" value={kindFilter} options={["Mindegyik típus", "Állampapír", "Részvény", "Crypto", "Egyéb"].map((item) => ({ value: item, label: item }))} onChange={(value) => { setKindFilter(value); setPage(1); }}/></label><label>Állapot<StyledSelect ariaLabel="Tranzakciók állapot szűrője" value={statusFilter} options={["Mindegyik állapot", "Aktív", "Lezárt"].map((item) => ({ value: item, label: item }))} onChange={(value) => { setStatusFilter(value); setPage(1); }}/></label></section>
      {error && <p className="profiles-error" role="alert">{error}</p>}
      <div className="transaction-table-wrap"><div className="table-scroll"><table><thead><tr><th>ESZKÖZ</th><th>PROFIL</th><th>ÁLLAPOT</th><th>ADÓSTÁTUSZ</th><th>VÁSÁRLÁS</th><th className="align-right">MENNYISÉG</th><th className="align-right">VÉTELI ÁR</th><th className="align-right">JELENLEGI ÁR</th><th className="align-right">ÉRTÉK</th><th/></tr></thead><tbody>{shown.map((holding) => { const currency = holding.kind === "Állampapír" || holding.kind === "Egyéb" ? "HUF" : "USD"; const exempt = holding.taxExempt ?? holding.kind === "Állampapír"; return <tr key={holding.id}><td><div className="asset-cell"><AssetTypeIcon kind={holding.kind}/><span><strong>{holding.name}</strong><small>{holding.ticker} · {holding.kind}</small>{holding.recurringAmount && <small className="recurring-indicator">Havi +{money(holding.recurringAmount, currency)}</small>}</span></div></td><td><span className="profile-tag">{holding.profile}</span></td><td><span className={holding.status === "active" ? "transaction-state active-state" : "transaction-state closed-state"}>{holding.status === "active" ? "Aktív" : "Lezárt"}</span></td><td><span className={exempt ? "transaction-state exempt-state" : "transaction-state taxable-state"}>{exempt ? "Adómentes" : "Adóköteles"}</span></td><td className="date-cell">{holding.boughtAt}</td><td className="align-right numeric">{holding.quantity}{holding.kind === "Egyéb" ? " Ft" : ""}</td><td className="align-right numeric">{holding.kind === "Egyéb" ? "—" : money(holding.buyPrice, currency)}</td><td className="align-right numeric">{holding.kind === "Egyéb" ? "—" : holding.status === "closed" && holding.closedPrice !== undefined ? money(holding.closedPrice, currency) : money(holding.currentPrice, currency)}</td><td className="align-right numeric">{money(holding.quantity * (holding.status === "closed" ? holding.closedPrice ?? holding.currentPrice : holding.currentPrice), currency)}</td><td><button className="outline-button transaction-edit" onClick={() => openEditor(holding)}>Szerkesztés</button></td></tr>; })}</tbody></table>{!loading && filtered.length === 0 && <div className="empty-state">Nincs a szűrőknek megfelelő tranzakció.</div>}{loading && <div className="empty-state">Tranzakciók betöltése…</div>}</div><div className="table-footer"><span>{filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filtered.length)} / {filtered.length} tranzakció</span><div className="list-pagination"><button className="outline-button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Előző</button><span>{page} / {pages}</span><button className="outline-button" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Következő</button></div></div></div>
    </div>
    {editing && draft && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setEditing(null); setDraft(null); } }}><section className="modal-card transaction-editor" role="dialog" aria-modal="true" aria-labelledby="transaction-editor-title"><div className="modal-heading"><div><div className="eyebrow">TRANZAKCIÓ ADATAI</div><h2 id="transaction-editor-title">{editing.name} szerkesztése</h2></div><button className="icon-button" aria-label="Bezárás" onClick={() => { setEditing(null); setDraft(null); }}>×</button></div><form onSubmit={saveEdit}><div className="form-grid"><label className="form-label">Profil<StyledSelect ariaLabel="Szerkesztett tranzakció profilja" value={draft.profile} options={portfolio.profiles.map((profile) => ({ value: profile, label: profile }))} onChange={(value) => setDraft({ ...draft, profile: value })}/></label><label className="form-label">Eszköztípus<input value={draft.kind} readOnly/></label><label className="form-label">Eszköz neve<input required value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })}/></label><label className="form-label">Ticker<input required value={draft.ticker} onChange={(event) => setDraft({ ...draft, ticker: event.target.value })}/></label><label className="form-label">Vásárlás dátuma<input required type="date" value={draft.boughtAt} onChange={(event) => setDraft({ ...draft, boughtAt: event.target.value })}/></label><label className="form-label">{draft.kind === "Egyéb" ? "Összeg (HUF)" : "Mennyiség"}<input required min="0" step="any" type="number" value={draft.quantity} onChange={(event) => setDraft({ ...draft, quantity: event.target.value })}/></label><label className="form-label">Vételi ár / egység<input required min="0" step="any" type="number" readOnly={draft.kind === "Egyéb"} value={draft.buyPrice} onChange={(event) => setDraft({ ...draft, buyPrice: event.target.value })}/></label><label className="form-label">Jelenlegi ár / egység<input required min="0" step="any" type="number" readOnly={draft.kind === "Egyéb"} value={draft.currentPrice} onChange={(event) => setDraft({ ...draft, currentPrice: event.target.value })}/></label>{draft.kind === "Állampapír" && <label className="form-label">Lejárat dátuma<input type="date" value={draft.maturity ?? ""} onChange={(event) => setDraft({ ...draft, maturity: event.target.value })}/></label>}{(draft.kind === "Állampapír" || draft.kind === "Egyéb") && <div className="recurring-fields full-span"><div><strong>Havi ismétlődő hozzáadás</strong><small>Az esedékes havi tételek automatikusan bekerülnek a következő portfólióbetöltéskor. Az összeg törlésével leállíthatod a jövőbeni hozzáadásokat.</small></div><label className="form-label">Havi összeg ({draft.kind === "Egyéb" ? "HUF" : draft.bondCurrency ?? "HUF"})<input type="number" min="0.01" step="any" placeholder="Opcionális" value={draft.recurringAmount} onChange={(event) => setDraft({ ...draft, recurringAmount: event.target.value })}/></label><label className="form-label">Első befizetés dátuma<input type="date" required={Boolean(draft.recurringAmount)} value={draft.recurringStartDate ?? ""} onChange={(event) => setDraft({ ...draft, recurringStartDate: event.target.value })}/></label><label className="form-label">Utolsó befizetés (opcionális)<input type="date" min={draft.recurringStartDate || undefined} value={draft.recurringEndDate ?? ""} onChange={(event) => setDraft({ ...draft, recurringEndDate: event.target.value })}/></label></div>}<label className="form-label">Állapot<StyledSelect ariaLabel="Tranzakció állapota" value={draft.status} options={[{ value: "active", label: "Aktív" }, { value: "closed", label: "Lezárt" }]} onChange={(value) => setDraft({ ...draft, status: value as Holding["status"] })}/></label>{draft.status === "closed" && <><label className="form-label">Lezárás dátuma<input type="date" value={draft.closedAt ?? ""} onChange={(event) => setDraft({ ...draft, closedAt: event.target.value })}/></label><label className="form-label">Eladási ár / egység<input min="0" step="any" type="number" value={draft.closedPrice} onChange={(event) => setDraft({ ...draft, closedPrice: event.target.value })}/></label></>}<label className="tax-exempt-toggle full-span"><input type="checkbox" checked={draft.taxExempt ?? draft.kind === "Állampapír"} onChange={(event) => setDraft({ ...draft, taxExempt: event.target.checked })}/><span><strong>Adómentes</strong><small>Állampapír: igen; részvény és crypto: nem (alapérték)</small></span></label></div><div className="modal-actions"><button className="outline-button" type="button" onClick={() => { setEditing(null); setDraft(null); }}>Mégse</button><button className="primary-button" type="submit" disabled={saving}>{saving ? "Mentés…" : "Módosítások mentése"}</button></div></form></section></div>}
  </main>;
}

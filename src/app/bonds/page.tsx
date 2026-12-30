"use client";

import { useEffect, useMemo, useState } from "react";

type Holding = {
  id: string;
  profile: string;
  name: string;
  ticker: string;
  kind: string;
  boughtAt: string;
  quantity: number;
  buyPrice: number;
  currentPrice: number;
  maturity?: string;
  status: "active" | "closed";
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
type BondProduct = { id: string; type: string; series: string; name: string; maturityDate: string | null; issueDate: string | null; currency: "HUF" | "EUR"; currentPrice: number | null; rate: number | null; rateMin: number | null; rateMax: number | null; rateMode: "fixed" | "variable" | "stepped" | "discount"; rateHistory: Array<{ validFrom: string; validTo: string | null; rate: number }>; underIssue: boolean; tenor: string | null; updatedAt: string };
type Projection = { holding: Holding; product?: BondProduct; maturity: string; currency: "HUF" | "EUR"; rate: number | null; rateMode: NonNullable<Holding["bondRateMode"]>; maturityValue: number; gain: number; yearlyInterest: Array<{ year: number; interest: number }>; points: Array<{ date: string; value: number; interest: number }> };
type Portfolio = { profiles: string[]; holdings: Holding[] };

const money = (value: number, currency: string) => new Intl.NumberFormat("hu-HU", { style: "currency", currency, maximumFractionDigits: currency === "HUF" ? 0 : 2 }).format(value);
const number = (value: number) => new Intl.NumberFormat("hu-HU", { maximumFractionDigits: 8 }).format(value);
const dateText = (date: string) => new Intl.DateTimeFormat("hu-HU", { year: "numeric", month: "short", day: "numeric" }).format(new Date(`${date}T12:00:00`));
const localToday = () => { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; };
const monthlyPaymentDate = (startDate: string, offset: number) => {
  const [startYear, startMonth, startDay] = startDate.split("-").map(Number);
  const absoluteMonth = startYear * 12 + startMonth - 1 + offset;
  const year = Math.floor(absoluteMonth / 12);
  const month = absoluteMonth % 12;
  const day = Math.min(startDay, new Date(year, month + 1, 0).getDate());
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

export default function BondsPage() {
  const [portfolio, setPortfolio] = useState<Portfolio>({ profiles: [], holdings: [] });
  const [products, setProducts] = useState<BondProduct[]>([]);
  const [today, setToday] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetch("/api/portfolio", { cache: "no-store" }).then(async (response) => {
        if (!response.ok) throw new Error("A portfólió betöltése nem sikerült.");
        return response.json() as Promise<{ portfolio: Portfolio | null }>;
      }),
      fetch("/api/bonds/catalog", { cache: "no-store" }).then(async (response) => {
        const result = await response.json() as { products?: BondProduct[]; updatedAt?: string; error?: string };
        if (!response.ok || !result.products) throw new Error(result.error || "Az állampapír-adatok most nem érhetők el.");
        return result;
      }),
    ]).then(([portfolioResult, catalog]) => {
      if (cancelled) return;
      setPortfolio(portfolioResult.portfolio ?? { profiles: ["Saját portfólió"], holdings: [] });
      setProducts(catalog.products ?? []);
      setUpdatedAt(catalog.updatedAt ?? "");
      setToday(localToday());
    }).catch((loadError: unknown) => {
      if (!cancelled) { setError(loadError instanceof Error ? loadError.message : "Betöltési hiba."); setToday(localToday()); }
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const projections = useMemo(() => {
    if (!today) return [];
    const active = portfolio.holdings.filter((holding) => holding.kind === "Állampapír" && holding.status === "active");
    return active.map((holding): Projection | null => {
      const series = holding.bondSeries ?? holding.ticker;
      const product = products.find((item) => item.series === series && (!holding.bondType || item.type === holding.bondType));
      const maturity = holding.maturity || product?.maturityDate;
      if (!maturity) return null;
      const rateMode = product?.rateMode ?? holding.bondRateMode ?? "fixed";
      const rate = product?.rate ?? holding.bondRate ?? null;
      const currency = holding.bondCurrency ?? product?.currency ?? "HUF";
      const principal = holding.quantity;
      const maturityDate = new Date(`${maturity}T12:00:00`);
      const boughtDate = new Date(`${holding.boughtAt}T12:00:00`);
      const todayDate = new Date(`${today}T12:00:00`);
      const termDays = Math.max(1, (maturityDate.getTime() - boughtDate.getTime()) / 86_400_000);
      const purchaseCost = principal * holding.buyPrice;
      const history = product?.rateHistory ?? [];
      const interestBetween = (amount: number, fromDate: Date, date: Date) => {
        const dayCount = Math.max(0, Math.floor((date.getTime() - fromDate.getTime()) / 86_400_000));
        let interest = 0;
        for (let day = 0; day < dayCount; day += 1) {
          const dateKey = new Date(fromDate.getTime() + day * 86_400_000).toISOString().slice(0, 10);
          const period = history.filter((item) => item.validFrom <= dateKey && (!item.validTo || item.validTo >= dateKey)).sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
          interest += amount * (period?.rate ?? rate ?? 0) / 100 / 365.25;
        }
        return interest;
      };
      const interestThrough = (date: Date) => interestBetween(principal, boughtDate, date);
      const baseValueAt = (date: Date) => {
        const elapsed = Math.max(0, (date.getTime() - boughtDate.getTime()) / 86_400_000);
        if (rateMode === "discount") return purchaseCost + (principal - purchaseCost) * Math.min(1, elapsed / termDays);
        return principal + interestThrough(date);
      };
      const recurringPayments: Array<{ date: string; principal: number; cost: number; yearlyInterest: Array<{ year: number; interest: number }> }> = [];
      if (holding.recurringAmount && holding.recurringAmount > 0 && holding.recurringStartDate && holding.buyPrice > 0) {
        for (let offset = 0; offset < 600; offset += 1) {
          const date = monthlyPaymentDate(holding.recurringStartDate, offset);
          if (date > maturity || (holding.recurringEndDate && date > holding.recurringEndDate)) break;
          if (date > today && date >= holding.boughtAt) {
            const paymentDate = new Date(`${date}T12:00:00`);
            const paymentPrincipal = holding.recurringAmount / holding.buyPrice;
            const yearlyInterest: Array<{ year: number; interest: number }> = [];
            for (let year = paymentDate.getFullYear(); year <= maturityDate.getFullYear(); year += 1) {
              const yearStart = new Date(`${year}-01-01T12:00:00`);
              const yearEnd = new Date(`${year + 1}-01-01T12:00:00`);
              const periodStart = yearStart > paymentDate ? yearStart : paymentDate;
              const periodEnd = yearEnd < maturityDate ? yearEnd : maturityDate;
              if (periodEnd <= periodStart) continue;
              const interest = rateMode === "discount"
                ? (holding.recurringAmount + (paymentPrincipal - holding.recurringAmount) * Math.min(1, (periodEnd.getTime() - paymentDate.getTime()) / Math.max(1, maturityDate.getTime() - paymentDate.getTime()))) - (holding.recurringAmount + (paymentPrincipal - holding.recurringAmount) * Math.min(1, (periodStart.getTime() - paymentDate.getTime()) / Math.max(1, maturityDate.getTime() - paymentDate.getTime())))
                : interestBetween(paymentPrincipal, periodStart, periodEnd);
              yearlyInterest.push({ year, interest: Math.max(0, interest) });
            }
            recurringPayments.push({ date, principal: paymentPrincipal, cost: holding.recurringAmount, yearlyInterest });
          }
        }
      }
      const recurringValueAt = (payment: (typeof recurringPayments)[number], date: Date) => {
        const paymentDate = new Date(`${payment.date}T12:00:00`);
        if (date < paymentDate) return 0;
        if (rateMode === "discount") {
          const paymentTermDays = Math.max(1, (maturityDate.getTime() - paymentDate.getTime()) / 86_400_000);
          const elapsed = Math.max(0, (date.getTime() - paymentDate.getTime()) / 86_400_000);
          return payment.cost + (payment.principal - payment.cost) * Math.min(1, elapsed / paymentTermDays);
        }
        const accrued = payment.yearlyInterest.reduce((sum, item) => {
          if (item.year < date.getFullYear()) return sum + item.interest;
          if (item.year > date.getFullYear()) return sum;
          const yearStart = new Date(`${item.year}-01-01T12:00:00`);
          const periodStart = yearStart > paymentDate ? yearStart : paymentDate;
          return sum + interestBetween(payment.principal, periodStart, date);
        }, 0);
        return payment.principal + accrued;
      };
      const valueAt = (date: Date) => baseValueAt(date) + recurringPayments.reduce((sum, payment) => sum + recurringValueAt(payment, date), 0);
      const contributionsThrough = (date: Date) => recurringPayments.filter((payment) => new Date(`${payment.date}T12:00:00`) <= date).reduce((sum, payment) => sum + (rateMode === "discount" ? payment.cost : payment.principal), 0);
      const interestAt = (date: Date) => valueAt(date) - (rateMode === "discount" ? purchaseCost : principal) - contributionsThrough(date);
      const totalInterest = (rateMode === "discount" ? Math.max(0, principal - purchaseCost) : interestThrough(maturityDate)) + recurringPayments.reduce((sum, payment) => sum + payment.yearlyInterest.reduce((total, item) => total + item.interest, 0), 0);
      const yearlyInterest: Projection["yearlyInterest"] = [];
      for (let year = boughtDate.getFullYear(); year <= maturityDate.getFullYear(); year += 1) {
        const yearStart = new Date(`${year}-01-01T12:00:00`);
        const yearEnd = new Date(`${year + 1}-01-01T12:00:00`);
        const periodStart = yearStart > boughtDate ? yearStart : boughtDate;
        const periodEnd = yearEnd < maturityDate ? yearEnd : maturityDate;
        if (periodEnd <= periodStart) continue;
        const interest = rateMode === "discount"
          ? baseValueAt(periodEnd) - baseValueAt(periodStart)
          : interestThrough(periodEnd) - interestThrough(periodStart);
        yearlyInterest.push({ year, interest: Math.max(0, interest) });
      }
      for (const payment of recurringPayments) {
        for (const { year, interest } of payment.yearlyInterest) {
          const existing = yearlyInterest.find((item) => item.year === year);
          if (existing) existing.interest += interest;
          else yearlyInterest.push({ year, interest });
        }
      }
      const points: Projection["points"] = [];
      if (todayDate < maturityDate) points.push({ date: today, value: valueAt(todayDate), interest: interestAt(todayDate) });
      let year = todayDate.getFullYear();
      while (true) {
        const pointDate = new Date(`${year}-12-31T12:00:00`);
        if (pointDate > todayDate && pointDate < maturityDate) points.push({ date: `${year}-12-31`, value: valueAt(pointDate), interest: interestAt(pointDate) });
        if (pointDate >= maturityDate) break;
        year += 1;
        if (year > todayDate.getFullYear() + 50) break;
      }
      points.push({ date: maturity, value: valueAt(maturityDate), interest: totalInterest });
      const maturityValue = points.at(-1)?.value ?? principal;
      return { holding, product, maturity, currency, rate, rateMode, maturityValue, gain: totalInterest, yearlyInterest, points };
    }).filter((item): item is Projection => item !== null).sort((a, b) => a.maturity.localeCompare(b.maturity));
  }, [portfolio.holdings, products, today]);

  const typeBreakdown = useMemo(() => {
    const groups = new Map<string, { type: string; currency: "HUF" | "EUR"; principal: number; maturityValue: number; count: number }>();
    for (const plan of projections) {
      const type = plan.holding.bondType ?? plan.holding.name;
      const key = `${type}:${plan.currency}`;
      const group = groups.get(key) ?? { type, currency: plan.currency, principal: 0, maturityValue: 0, count: 0 };
      group.principal += plan.holding.quantity;
      group.maturityValue += plan.maturityValue;
      group.count += 1;
      groups.set(key, group);
    }
    return [...groups.values()].sort((a, b) => a.type.localeCompare(b.type, "hu") || a.currency.localeCompare(b.currency));
  }, [projections]);

  const yearlyTotals = useMemo(() => {
    const groups = new Map<string, { year: number; currency: "HUF" | "EUR"; interest: number }>();
    for (const plan of projections) {
      for (const item of plan.yearlyInterest) {
        const key = `${item.year}:${plan.currency}`;
        const group = groups.get(key) ?? { year: item.year, currency: plan.currency, interest: 0 };
        group.interest += item.interest;
        groups.set(key, group);
      }
    }
    return [...groups.values()].sort((a, b) => a.year - b.year || a.currency.localeCompare(b.currency));
  }, [projections]);

  const modeLabel = (mode: Projection["rateMode"]) => mode === "fixed" ? "Fix" : mode === "stepped" ? "Lépcsős" : mode === "discount" ? "Diszkont" : "Változó";
  const noPlan = portfolio.holdings.filter((holding) => holding.kind === "Állampapír" && holding.status === "active" && !holding.maturity);

  return <main className="profiles-page">
    <header className="profiles-topbar"><a className="profiles-brand" href="/">folio<span>.</span></a><div className="transaction-nav"><a href="/">← Áttekintés</a><a href="/transactions">Tranzakciók</a><a href="/profiles">Profilok</a></div></header>
    <div className="profiles-content bonds-content"><div className="eyebrow">ÁLLAMPAPÍR-KEZELÉS</div><div className="profiles-title-row"><div><h1>Lejárati tervek</h1><p>Állampapírjaid becsült kamatai és lejáratkori összege, lejáratig tartással.</p></div><a className="primary-button bond-add-button" href="/?add=bond">+ Állampapír hozzáadása</a></div>
      <div className="bond-data-note"><strong>Hivatalos kamat- és sorozatadatok</strong><span>Az allampapir.hu nyilvános adatai alapján, automatikusan frissítve. {updatedAt && `Utolsó adatfrissítés: ${new Intl.DateTimeFormat("hu-HU", { dateStyle: "short", timeStyle: "short" }).format(new Date(updatedAt))}.`}</span></div>
      {error && <p className="profiles-error" role="alert">{error}</p>}
      {loading ? <div className="profiles-empty">Állampapírok betöltése…</div> : projections.length === 0 ? <div className="bond-empty"><h2>Még nincs tervezhető állampapír</h2><p>Válassz hivatalos sorozatot a befektetés hozzáadásakor; a típus, kamat és lejárat automatikusan kitöltődik.</p><a className="primary-button" href="/?add=bond">Állampapír hozzáadása</a></div> : <><section className="bond-analytics-grid" aria-label="Állampapír összesítők">
        <article className="bond-analytics-card"><div className="bond-analytics-heading"><div><h2>Állomány típusonként</h2><p>Névérték és becsült lejáratkori összeg</p></div><span>{typeBreakdown.length} csoport</span></div>{typeBreakdown.length === 0 ? <p className="bond-chart-empty">Nincs megjeleníthető állomány.</p> : <div className="bond-chart-list">{typeBreakdown.map((group) => { const max = Math.max(1, ...typeBreakdown.filter((item) => item.currency === group.currency).map((item) => item.principal)); return <div className="bond-chart-row" key={`${group.type}:${group.currency}`}><div className="bond-chart-label"><strong>{group.type}</strong><span>{group.count} pozíció · {group.currency}</span></div><div className="bond-bar-track" role="img" aria-label={`${group.type}: ${money(group.principal, group.currency)} névérték`}><span style={{ width: `${Math.max(1, group.principal / max * 100)}%` }}/></div><div className="bond-chart-values"><strong>{money(group.principal, group.currency)}</strong><span>lejáratkor {money(group.maturityValue, group.currency)}</span></div></div>; })}</div>}</article>
        <article className="bond-analytics-card"><div className="bond-analytics-heading"><div><h2>Éves kamat összesen</h2><p>Vételtől a lejáratig, pénznemenként</p></div><span>{yearlyTotals.length ? `${Math.min(...yearlyTotals.map((item) => item.year))}–${Math.max(...yearlyTotals.map((item) => item.year))}` : "—"}</span></div>{yearlyTotals.length === 0 ? <p className="bond-chart-empty">Nincs éves kamatadat.</p> : <><div className="bond-chart-legend"><span><i className="bond-huf-dot"/> HUF</span><span><i className="bond-eur-dot"/> EUR</span></div><div className="bond-year-chart">{[...new Set(yearlyTotals.map((item) => item.year))].map((year) => { const huf = yearlyTotals.find((item) => item.year === year && item.currency === "HUF")?.interest ?? 0; const eur = yearlyTotals.find((item) => item.year === year && item.currency === "EUR")?.interest ?? 0; const maxHuf = Math.max(1, ...yearlyTotals.filter((item) => item.currency === "HUF").map((item) => item.interest)); const maxEur = Math.max(1, ...yearlyTotals.filter((item) => item.currency === "EUR").map((item) => item.interest)); return <div className="bond-year-row" key={year}><strong>{year}</strong><div className="bond-year-bars">{huf > 0 && <div className="bond-year-bar-line"><span className="bond-huf-fill" style={{ width: `${Math.max(1, huf / maxHuf * 100)}%` }}/><small>{money(huf, "HUF")}</small></div>}{eur > 0 && <div className="bond-year-bar-line"><span className="bond-eur-fill" style={{ width: `${Math.max(1, eur / maxEur * 100)}%` }}/><small>{money(eur, "EUR")}</small></div>}</div></div>; })}</div><p className="bond-chart-note">A már ismert kamatperiódusokkal számol; a jövőben még nem közölt változó kamatok a jelenlegi kamatszinten becsültek.</p></>}</article>
      </section><section className="bond-plan-list">{projections.map((plan) => {
        const rateText = plan.rate === null ? "Kamatadat nem érhető el" : plan.product && plan.product.rateMin !== null && plan.product.rateMax !== null && plan.product.rateMin !== plan.product.rateMax ? `${plan.product.rateMin.toLocaleString("hu-HU")}–${plan.product.rateMax.toLocaleString("hu-HU")}%` : `${plan.rate.toLocaleString("hu-HU")}%`;
        const daysLeft = Math.max(0, Math.ceil((new Date(`${plan.maturity}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) / 86_400_000));
        return <article className="bond-plan-card" key={plan.holding.id}><div className="bond-plan-head"><div><div className="bond-series-label">{plan.holding.bondType ?? plan.holding.name}</div><h2>{plan.holding.bondSeries ?? plan.holding.ticker}</h2><p>{plan.holding.profile} · vásárlás {plan.holding.boughtAt}{plan.holding.recurringAmount ? ` · Havi +${money(plan.holding.recurringAmount, plan.currency)}` : ""}</p></div><span className="bond-kind-pill">{modeLabel(plan.rateMode)} kamat</span></div><div className="bond-plan-metrics"><div><span>Jelenlegi névérték</span><strong>{money(plan.holding.quantity, plan.currency)}</strong></div><div><span>Aktuális kamat</span><strong>{rateText}</strong></div><div><span>Lejáratig</span><strong>{daysLeft ? `${daysLeft} nap` : "Lejárt"}</strong></div><div><span>Teljes összeg kamatokkal</span><strong>{money(plan.maturityValue, plan.currency)}</strong></div><div><span>Összes kamat a vételtől</span><strong className={plan.gain >= 0 ? "positive-text" : "negative-text"}>{money(plan.gain, plan.currency)}</strong></div></div><details className="bond-projection-details"><summary>Éves kamatterv megnyitása</summary><div className="bond-projection-table"><div className="bond-projection-row bond-projection-header"><span>Dátum</span><span>Tőke + összesített kamat</span><span>Kamat összesen a vételtől</span></div>{plan.points.map((point) => <div className="bond-projection-row" key={point.date}><span>{dateText(point.date)}</span><strong>{money(point.value, plan.currency)}</strong><span>{money(point.interest, plan.currency)}</span></div>)}</div></details><p className="bond-assumption">{plan.rateMode === "discount" ? "A diszkontkincstárjegy terve a vételártól a lejáratkori névértékkel számol; a köztes érték egyenletes becslés." : plan.rateMode === "fixed" ? "A terv a vásárlási dátumtól számolja a fix kamatot. A kifizetett kamatot összesíti, de nem számolja újra befektetett tőkeként." : plan.rateMode === "stepped" ? "A forrásban szereplő múltbeli kamatperiódusokat alkalmazza; a jövőbeni, még nem közölt lépcsőknél a jelenlegi kamat marad becslési alap." : "A forrásban szereplő múltbeli kamatperiódusokat alkalmazza; a még nem ismert jövőbeli változó kamatnál a jelenlegi kamatszinttel becsül."}</p></article>;
      })}</section></>}
      {!loading && noPlan.length > 0 && <p className="profiles-error">{noPlan.length} állampapír pozíciónál nincs lejárat megadva; ezekhez nem készült kamatterv.</p>}
      <p className="bond-method-note">A terv a vásárlási dátumtól a lejáratig összesíti a becsült kamatot. A korábban kifizetett kamat szerepel a teljes hozamban, de nem jelenik meg aktuális kötvényértékként, és nem számít újrabefektetett tőkének.</p>
    </div>
  </main>;
}

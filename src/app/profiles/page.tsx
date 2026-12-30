"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import StyledSelect from "@/components/StyledSelect";

type Holding = {
  id: string;
  profile: string;
  kind: string;
  status: "active" | "closed";
  quantity: number;
  currentPrice: number;
};

type Portfolio = { profiles: string[]; holdings: Holding[] };
const DEFAULT_PROFILE = "Saját portfólió";

export default function ProfilesPage() {
  const [profiles, setProfiles] = useState<string[]>([DEFAULT_PROFILE]);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [loading, setLoading] = useState(true);
  const [storageError, setStorageError] = useState("");
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [transferTo, setTransferTo] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/portfolio", { cache: "no-store" });
        if (!response.ok) throw new Error("Nem sikerült betölteni a profilokat.");
        const result = await response.json() as { portfolio: Portfolio | null };
        let next = result.portfolio;
        if (!next) {
          let migrated: Portfolio = { profiles: [DEFAULT_PROFILE], holdings: [] };
          const legacy = localStorage.getItem("investment-dashboard-v1");
          if (legacy) {
            try {
              const old = JSON.parse(legacy) as Partial<Portfolio>;
              const cleanHoldings = (old.holdings ?? []).filter((item) => !["h1", "h2", "h3", "h4", "h5"].includes(item.id));
              const used = new Set(cleanHoldings.map((item) => item.profile));
              migrated = {
                profiles: [...new Set([DEFAULT_PROFILE, ...(old.profiles ?? []).filter((item) => item !== "Hosszú táv" || used.has(item))])],
                holdings: cleanHoldings,
              };
            } catch { /* Start with an empty default profile if legacy data is invalid. */ }
          }
          const saved = await fetch("/api/portfolio", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(migrated) });
          if (!saved.ok) throw new Error("Nem sikerült elmenteni a profilokat.");
          next = migrated;
        }
        if (!cancelled) {
          setProfiles(next.profiles);
          setHoldings(next.holdings);
        }
      } catch (error) {
        if (!cancelled) setStorageError(error instanceof Error ? error.message : "MongoDB-kapcsolati hiba.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const persist = async (nextProfiles: string[], nextHoldings: Holding[]) => {
    setSaving(true);
    setStorageError("");
    try {
      const response = await fetch("/api/portfolio", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profiles: nextProfiles, holdings: nextHoldings }) });
      if (!response.ok) throw new Error("A módosítás mentése nem sikerült.");
      setProfiles(nextProfiles);
      setHoldings(nextHoldings);
      return true;
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : "MongoDB-kapcsolati hiba.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const finishForm = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (editing) {
      if (profiles.some((profile) => profile.toLocaleLowerCase("hu") === trimmed.toLocaleLowerCase("hu") && profile !== editing)) {
        setStorageError("Már létezik ilyen nevű profil.");
        return;
      }
      const nextProfiles = profiles.map((profile) => profile === editing ? trimmed : profile);
      const nextHoldings = holdings.map((holding) => holding.profile === editing ? { ...holding, profile: trimmed } : holding);
      if (await persist(nextProfiles, nextHoldings)) { setName(""); setEditing(null); }
      return;
    }
    if (profiles.some((profile) => profile.toLocaleLowerCase("hu") === trimmed.toLocaleLowerCase("hu"))) {
      setStorageError("Már létezik ilyen nevű profil.");
      return;
    }
    if (await persist([...profiles, trimmed], holdings)) setName("");
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const nextHoldings = holdings.filter((holding) => holding.profile !== deleting).map((holding) => holding.profile === deleting ? { ...holding, profile: transferTo } : holding);
    // Positions are reassigned when a destination is chosen; otherwise remove them with the profile.
    const reassigned = transferTo ? holdings.map((holding) => holding.profile === deleting ? { ...holding, profile: transferTo } : holding) : nextHoldings;
    if (await persist(profiles.filter((profile) => profile !== deleting), reassigned)) setDeleting(null);
  };

  const stats = useMemo(() => Object.fromEntries(profiles.map((profile) => {
    const items = holdings.filter((holding) => holding.profile === profile);
    return [profile, { total: items.length, active: items.filter((item) => item.status === "active").length, closed: items.filter((item) => item.status === "closed").length }];
  })), [profiles, holdings]);

  return <main className="profiles-page">
    <header className="profiles-topbar"><a className="profiles-brand" href="/">folio<span>.</span></a><a href="/" className="profiles-back">← Vissza az áttekintéshez</a></header>
    <div className="profiles-content">
      <div className="eyebrow">BEFEKTETÉSEK KEZELÉSE</div>
      <div className="profiles-title-row"><div><h1>Profilok</h1><p>Válaszd szét a befektetéseidet külön célok vagy számlák szerint.</p></div><span className="profiles-count">{profiles.length} profil</span></div>

      <section className="profile-create-card">
        <div><h2>{editing ? "Profil átnevezése" : "Új profil"}</h2><p>{editing ? "Az átnevezés a profilhoz tartozó befektetéseket is frissíti." : "Például: Nyugdíj, Rövid táv, Gyerekek."}</p></div>
        <form className="profile-create-form" onSubmit={finishForm}><input aria-label="Profil neve" maxLength={32} placeholder="Profil neve" value={name} onChange={(event) => setName(event.target.value)} required/><button className="primary-button" disabled={saving}>{editing ? "Mentés" : "+ Profil létrehozása"}</button>{editing && <button className="outline-button" type="button" onClick={() => { setEditing(null); setName(""); }}>Mégse</button>}</form>
      </section>

      {storageError && <p className="profiles-error" role="alert">{storageError}</p>}
      {loading ? <div className="profiles-empty">Profilok betöltése…</div> : <section className="profile-list" aria-label="Profilok listája">{profiles.map((profile) => {
        const stat = stats[profile] as { total: number; active: number; closed: number };
        return <article className="profile-card" key={profile}><div className="profile-card-icon">{profile.trim().charAt(0).toLocaleUpperCase("hu") || "P"}</div><div className="profile-card-main"><h2>{profile}</h2><p>{stat.active} aktív befektetés <span>·</span> {stat.closed} lezárt <span>·</span> {stat.total} összesen</p></div><div className="profile-card-actions"><button className="outline-button" onClick={() => { setEditing(profile); setName(profile); setStorageError(""); }}>Átnevezés</button><button className="danger-button" disabled={profiles.length <= 1 || saving} title={profiles.length <= 1 ? "Legalább egy profilnak maradnia kell" : "Profil törlése"} onClick={() => { setDeleting(profile); setTransferTo(profiles.find((item) => item !== profile) ?? ""); setStorageError(""); }}>Törlés</button></div></article>;
      })}</section>}
      <div className="profiles-info"><strong>Hogyan működik?</strong><span>Az egyes befektetéseknél kiválaszthatod, melyik profilhoz tartozzanak. Profil átnevezésekor a befektetések automatikusan követik az új nevet.</span></div>
    </div>

    {deleting && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeleting(null); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="delete-profile-title"><div className="modal-heading"><div><div className="eyebrow">PROFILKEZELÉS</div><h2 id="delete-profile-title">Profil törlése</h2></div><button className="icon-button" aria-label="Bezárás" onClick={() => setDeleting(null)}>×</button></div><p className="close-summary">{deleting}<span>{stats[deleting] ? (stats[deleting] as { total: number }).total : 0} befektetés tartozik ehhez a profilhoz</span></p>{(stats[deleting] as { total: number } | undefined)?.total && profiles.length > 1 ? <label className="form-label">Befektetések áthelyezése ide<StyledSelect ariaLabel="Befektetések áthelyezési célprofilja" value={transferTo} options={profiles.filter((profile) => profile !== deleting).map((profile) => ({ value: profile, label: profile }))} onChange={setTransferTo}/></label> : <p className="form-note">A profil törlése a hozzá tartozó befektetéseket is véglegesen törli.</p>}<div className="modal-actions"><button className="outline-button" onClick={() => setDeleting(null)}>Mégse</button><button className="danger-button" disabled={saving} onClick={() => void confirmDelete()}>{saving ? "Mentés…" : "Profil törlése"}</button></div></section></div>}
  </main>;
}

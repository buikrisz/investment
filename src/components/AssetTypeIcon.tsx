type AssetKind = "Állampapír" | "Részvény" | "Crypto" | "Egyéb";

const iconClass: Record<AssetKind, string> = {
  "Állampapír": "ticker-bond",
  "Részvény": "ticker-stock",
  "Crypto": "ticker-crypto",
  "Egyéb": "ticker-other",
};

export default function AssetTypeIcon({ kind }: { kind: AssetKind }) {
  return <span className={`ticker-icon ${iconClass[kind]}`} role="img" aria-label={kind} title={kind}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {kind === "Részvény" && <><path d="M4 19V5M4 19h16"/><path d="m7 15 3-4 3 2 5-6"/><path d="M15 7h3v3"/></>}
      {kind === "Állampapír" && <><path d="m3 9 9-5 9 5"/><path d="M5 10h14M6 19V11M10 19V11M14 19V11M18 19V11M4 20h16"/></>}
      {kind === "Crypto" && <><circle cx="12" cy="12" r="8.5"/><path d="M9 8h4a2 2 0 0 1 0 4H9h4a2 2 0 0 1 0 4H9M11 6v12M14 6v2M14 16v2"/></>}
      {kind === "Egyéb" && <><rect x="4" y="6" width="16" height="13" rx="2"/><path d="M4 10h16M8 15h.01M12 15h.01M16 15h.01"/><path d="M7 6V4h10v2"/></>}
    </svg>
  </span>;
}

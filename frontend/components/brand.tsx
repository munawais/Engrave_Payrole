export function BrandMark({ className = "" }: { className?: string }) {
  return <svg className={className} width="44" height="44" viewBox="0 0 64 64" fill="none" aria-hidden="true">
    <rect width="64" height="64" rx="19" fill="#6550dc"/>
    <path d="M0 44 47 0h17v64H0V44Z" fill="#503ac5" fillOpacity=".38"/>
    <path d="M17 15h31l-5 8H26v5h16l-5 8H26v6h22l-5 8H17V15Z" fill="white"/>
    <path d="m48 11 1.2 3.8L53 16l-3.8 1.2L48 21l-1.2-3.8L43 16l3.8-1.2L48 11Z" fill="#cfc5ff"/>
  </svg>;
}
export default function Brand({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  return <span className={`brand ${className}`} aria-label="Engrave On Payrole"><BrandMark className="brand-mark"/>{!compact && <span className="brand-wordmark">Engrave On<span>Payrole</span></span>}</span>;
}

/** The Lime POS mark: a lime slice. Drawn here so it stays sharp at any size and follows the theme colours. */
export function LogoMark({ size = 40 }: { size?: number }) {
  const segs = Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4 + Math.PI / 8; return <line key={i} x1={32 + Math.cos(a) * 6} y1={32 + Math.sin(a) * 6} x2={32 + Math.cos(a) * 21} y2={32 + Math.sin(a) * 21} />; });
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle cx="32" cy="32" r="29" fill="#2FB92B" /><circle cx="32" cy="32" r="25" fill="none" stroke="#fff" strokeWidth="3" /><circle cx="32" cy="32" r="22" fill="#B9F04A" opacity=".25" />
      <g stroke="#fff" strokeWidth="3" strokeLinecap="round">{segs}</g><circle cx="32" cy="32" r="4" fill="#fff" />
    </svg>
  );
}
export function Logo({ size = 40, onDark = false }: { size?: number; onDark?: boolean }) {
  return (
    <span className="logo" style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }} aria-label="LimePOS ERP" role="img">
      <LogoMark size={size} />
      <span className="logo-word" style={{ fontSize: size * 0.75 }}><span style={{ color: onDark ? '#B9F04A' : '#2FB92B' }}>Lime</span><span style={{ color: onDark ? '#fff' : 'var(--text)' }}>POS</span><small style={{ color: onDark ? '#fff' : 'var(--text)' }}>ERP</small></span>
    </span>
  );
}

// The Pier mark: a ship's load line. The ring with a line through it shows how
// far a hull may be loaded; here the part below the line is filled, as if afloat.
export function LogoMark({ size = 40 }: { size?: number; scale?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" fill="none" aria-hidden="true">
      <circle cx="48" cy="48" r="27" stroke="currentColor" strokeWidth="8" />
      <path d="M21 48a27 27 0 0 0 54 0z" fill="currentColor" />
      <path d="M4 48h88" stroke="currentColor" strokeWidth="8" />
    </svg>
  );
}

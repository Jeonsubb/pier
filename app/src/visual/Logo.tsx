// The Pier mark: a P folded from one ribbon, in the colours and angles (45° and
// 26.5°) of Busan's city identity. It is our own drawing, not the city's mark.
export function LogoMark({ size = 40 }: { size?: number; scale?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="12 4 76 88" aria-hidden="true">
      <path fill="#5b2083" d="M22 10l18 20v20H22z" />
      <path fill="#d12e7c" d="M22 10h38l20 20H40z" />
      <path fill="#e2679f" d="M40 30h40L60 50H40z" />
      <path fill="#3b86c9" d="M40 50h20L40 60z" />
      <path fill="#1b4094" d="M22 50h18v27L22 86z" />
    </svg>
  );
}

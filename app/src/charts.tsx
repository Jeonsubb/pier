// Charts drawn by hand in SVG: bars with an optional reference mark, and a donut.
import { useEffect, useRef, useState } from "react";

function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(el);
    setWidth(Math.floor(el.getBoundingClientRect().width));
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** A round step for axis ticks: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(max: number, ticks: number): number {
  const rough = max / ticks;
  if (rough <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * power >= rough) return m * power;
  return 10 * power;
}

export type Bar = { key: string; value: number; color: string; marker?: number };

export function BarChart({
  bars,
  height = 170,
  axisLabel,
  selected,
  onSelect,
}: {
  bars: Bar[];
  height?: number;
  axisLabel: (value: number) => string;
  selected?: string | null;
  onSelect?: (key: string | null) => void;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const axisW = 62;
  const top = 8;
  const bottom = 6;
  const plotW = Math.max(0, width - axisW);
  const plotH = height - top - bottom;
  const peak = Math.max(1, ...bars.map((b) => Math.max(b.value, b.marker ?? 0)));
  const step = niceStep(peak, 2);
  const max = Math.ceil(peak / step) * step;
  const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step);
  const band = bars.length ? plotW / bars.length : 0;
  const barW = Math.max(2, Math.min(28, band * 0.62));
  const y = (v: number) => top + plotH - (v / max) * plotH;

  return (
    <div ref={ref} className="chart" style={{ height }} onPointerLeave={() => onSelect?.(null)}>
      {width > 0 && (
        <svg width={width} height={height} role="img">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={0} x2={plotW} y1={y(t)} y2={y(t)} className="chart-grid" />
              <text x={plotW + 8} y={y(t) + 3.5} className="chart-axis">
                {axisLabel(t)}
              </text>
            </g>
          ))}
          {bars.map((b, i) => {
            const cx = i * band + band / 2;
            const h = Math.max(1.5, y(0) - y(b.value));
            const dim = selected != null && selected !== b.key;
            return (
              <g key={b.key} opacity={dim ? 0.42 : 1}>
                <rect x={cx - barW / 2} y={y(0) - h} width={barW} height={h} rx={Math.min(3, barW / 3)} fill={b.color} />
                {b.marker != null && b.marker > 0 && (
                  <rect x={cx - Math.min(7, barW / 2 + 2)} y={y(b.marker) - 1.25} width={Math.min(14, barW + 4)} height={2.5} rx={1.25} className="chart-marker" />
                )}
                <rect
                  x={i * band}
                  y={0}
                  width={band}
                  height={height}
                  fill="transparent"
                  onPointerEnter={() => onSelect?.(b.key)}
                  onPointerDown={() => onSelect?.(b.key)}
                />
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

export type Slice = { key: string; value: number; color: string };

/** Ring split by value, with a small gap between slices. */
export function Donut({ slices, size = 112, inner = 0.62 }: { slices: Slice[]; size?: number; inner?: number }) {
  const total = slices.reduce((s, x) => s + x.value, 0) || 1;
  const r = size / 2;
  const ri = r * inner;
  const gap = slices.length > 1 ? (1.6 * Math.PI) / 180 : 0;
  let angle = -Math.PI / 2;
  const point = (radius: number, a: number) => `${r + radius * Math.cos(a)} ${r + radius * Math.sin(a)}`;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="자산 구성">
      {slices.length === 1 ? (
        <path
          d={`M ${r} 0 A ${r} ${r} 0 1 1 ${r - 0.01} 0 Z M ${r} ${r - ri} A ${ri} ${ri} 0 1 0 ${r + 0.01} ${r - ri} Z`}
          fill={slices[0].color}
          fillRule="evenodd"
        />
      ) : (
        slices.map((s) => {
          const sweep = (s.value / total) * Math.PI * 2;
          const a0 = angle + gap / 2;
          const a1 = angle + sweep - gap / 2;
          angle += sweep;
          if (a1 <= a0) return null;
          const large = a1 - a0 > Math.PI ? 1 : 0;
          const d = [
            `M ${point(r, a0)}`,
            `A ${r} ${r} 0 ${large} 1 ${point(r, a1)}`,
            `L ${point(ri, a1)}`,
            `A ${ri} ${ri} 0 ${large} 0 ${point(ri, a0)}`,
            "Z",
          ].join(" ");
          return <path key={s.key} d={d} fill={s.color} />;
        })
      )}
    </svg>
  );
}

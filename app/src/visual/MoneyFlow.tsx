// Where the revenue of one settled period went: the fixed shares, the operator's
// reserve when there is one, and the investors' share split by units held.
import { useEffect, useRef, useState } from "react";
import { compactWon, units, won } from "../format";
import { Asset, Report } from "../model";
import { reserveOf } from "./extras";

type Holder = { id: string; label: string; units: number };
type Node = { key: string; label: string; sub?: string; amount: number; tone: "brand" | "muted" | "warn" | "ink" };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    setW(Math.floor(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const roleName = (role: number) => (role === 0 ? "운용사" : role === 1 ? "선주" : role === 2 ? "용선자" : "기타");

export function MoneyFlow({ asset, report, holders, height = 260 }: { asset: Asset; report: Report; holders: Holder[]; height?: number }) {
  const [ref, width] = useWidth();
  const revenue = report.revenue;
  const reserve = reserveOf(asset);
  // Middle column: fixed shares (the operator's minus what goes to the reserve), the reserve, investors.
  const mids: Node[] = [];
  for (const s of asset.splits) {
    const amount = Math.floor((revenue * s.bps) / 10_000);
    const withheld = s.role === 0 && reserve ? Math.floor((amount * reserve.bps) / 10_000) : 0;
    mids.push({ key: `split-${s.role}`, label: `${roleName(s.role)} 몫`, sub: `${s.bps / 100}%`, amount: amount - withheld, tone: "muted" });
    if (withheld > 0) mids.push({ key: "reserve", label: "운용사 보증금", sub: `운용사 몫의 ${reserve!.bps / 100}%`, amount: withheld, tone: "warn" });
  }
  const investor = report.investorAmount || Math.floor((revenue * asset.investorShareBps) / 10_000);
  mids.push({ key: "investors", label: "투자자 몫", sub: `${asset.investorShareBps / 100}%`, amount: investor, tone: "brand" });

  // Right column: the largest demo holders and everyone else, pro rata.
  const sorted = [...holders].sort((a, b) => b.units - a.units);
  const top = sorted.slice(0, 3);
  const topUnits = top.reduce((s, h) => s + h.units, 0);
  const rest = Math.max(0, asset.unitsSold - topUnits);
  const per = asset.unitsSold > 0 ? investor / asset.unitsSold : 0;
  const rights: Node[] = top.map((h) => ({ key: h.id, label: h.label, sub: units(h.units), amount: Math.floor(h.units * per), tone: "ink" }));
  if (rest > 0) rights.push({ key: "rest", label: "그 외 보유자", sub: units(rest), amount: Math.floor(rest * per), tone: "muted" });

  // On a phone the holders are listed under the chart instead of drawn as a third column.
  const narrow = width < 560;
  const colW = narrow ? 104 : 168;
  const gap = 10;
  const total = Math.max(1, revenue);
  const H = narrow ? Math.min(height, 200) : height;
  // Each node gets at least enough room for its two label lines; bars keep their true size.
  const minSlot = 34;
  const layout = (nodes: Node[], basis: number) => {
    const room = H - 16 - gap * (nodes.length - 1);
    const raw = nodes.map((nd) => Math.max(6, (nd.amount / Math.max(1, basis)) * room));
    const small = raw.filter((h) => h < minSlot).length;
    const bigTotal = raw.filter((h) => h >= minSlot).reduce((s, h) => s + h, 0);
    const k = bigTotal > 0 ? Math.max(0.2, Math.min(1, (room - small * minSlot) / bigTotal)) : 1;
    const hs = raw.map((h) => (h < minSlot ? h : h * k));
    const slots = hs.map((h) => Math.max(h, minSlot));
    const sum = slots.reduce((s, h) => s + h, 0) + gap * (nodes.length - 1);
    let y = Math.max(0, (H - sum) / 2);
    return nodes.map((nd, i) => {
      const box = { ...nd, y: y + (slots[i] - hs[i]) / 2, h: hs[i] };
      y += slots[i] + gap;
      return box;
    });
  };
  const left = layout([{ key: "rev", label: "정산 수익", sub: "", amount: revenue, tone: "ink" }], revenue);
  const mid = layout(mids, revenue);
  const right = narrow ? [] : layout(rights, investor);
  const x0 = 0;
  const x1 = narrow ? Math.round(width * 0.34) : (width - colW) / 2;
  const x2 = width - colW;
  const barW = 6;

  // Ribbons from the source into each middle node, stacked on the source bar.
  let srcY = left[0].y;
  const ribbons: { d: string; w: number; tone: string; key: string }[] = [];
  for (const m of mid) {
    const w = Math.max(2, (m.amount / total) * left[0].h);
    const ya = srcY + w / 2;
    srcY += w;
    const yb = m.y + m.h / 2;
    const xa = x0 + barW;
    const xb = x1;
    const cx = (xa + xb) / 2;
    ribbons.push({ key: `l-${m.key}`, d: `M${xa},${ya} C${cx},${ya} ${cx},${yb} ${xb},${yb}`, w: Math.min(w, m.h), tone: m.tone });
  }
  const inv = mid.find((m) => m.key === "investors")!;
  let invY = inv.y;
  for (const r of right) {
    const w = Math.max(2, (r.amount / Math.max(1, investor)) * inv.h);
    const ya = invY + w / 2;
    invY += w;
    const yb = r.y + r.h / 2;
    const xa = x1 + barW;
    const xb = x2;
    const cx = (xa + xb) / 2;
    ribbons.push({ key: `r-${r.key}`, d: `M${xa},${ya} C${cx},${ya} ${cx},${yb} ${xb},${yb}`, w: Math.min(w, r.h), tone: "brand" });
  }

  const label = (nd: { label: string; sub?: string; amount: number; y: number; h: number; tone: string }, x: number, anchor: "start" | "end") => (
    <g>
      <text x={x} y={nd.y + nd.h / 2 - 2} className={`mf-label v-${nd.tone}`} textAnchor={anchor}>
        {nd.label}
      </text>
      <text x={x} y={nd.y + nd.h / 2 + 13} className="mf-amount" textAnchor={anchor}>
        {narrow ? compactWon(nd.amount) : won(nd.amount)}
        {nd.sub ? ` · ${nd.sub}` : ""}
      </text>
    </g>
  );

  const flowHeight = narrow ? Math.min(height, 200) : height;
  return (
    <div ref={ref} className="mf">
      {narrow && width > 0 && (
        <p className="mf-total">
          정산 수익 <b className="num">{won(revenue)}</b>
        </p>
      )}
      {width > 0 && (
        <svg width={width} height={flowHeight}>
          {ribbons.map((r, i) => (
            <path
              key={r.key}
              d={r.d}
              className={`mf-ribbon v-${r.tone}`}
              strokeWidth={r.w}
              pathLength={1}
              style={{ animationDelay: `${r.key.startsWith("r-") ? 380 + i * 40 : i * 60}ms` }}
            />
          ))}
          {left.map((n) => (
            <g key={n.key}>
              <rect x={x0} y={n.y} width={barW} height={n.h} rx={3} className="mf-bar v-ink" />
              {!narrow && label({ ...n }, x0 + barW + 8, "start")}
            </g>
          ))}
          {mid.map((n) => (
            <g key={n.key}>
              <rect x={x1} y={n.y} width={barW} height={n.h} rx={3} className={`mf-bar v-${n.tone}`} />
              {label({ ...n }, x1 + barW + 8, "start")}
            </g>
          ))}
          {right.map((n) => (
            <g key={n.key}>
              <rect x={x2} y={n.y} width={barW} height={n.h} rx={3} className={`mf-bar v-${n.tone === "muted" ? "muted" : "brand"}`} />
              {label({ ...n }, x2 + barW + 8, "start")}
            </g>
          ))}
        </svg>
      )}
      {narrow && (
        <div className="mf-holders">
          <p className="caption dim">투자자 몫은 보유 좌수대로 나뉘어요</p>
          {rights.map((r, i) => (
            <div key={r.key} className="mf-holder">
              <span className="mf-holder-name">{r.label}</span>
              <span className="mf-holder-track">
                <i className={r.key === "rest" ? "muted" : ""} style={{ width: `${(r.amount / Math.max(1, investor)) * 100}%`, animationDelay: `${300 + i * 80}ms` }} />
              </span>
              <span className="num mf-holder-amount">
                {won(r.amount)}
                <small>{r.sub}</small>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Where the revenue of one settled period went: one bar cut into the fixed
// shares, the operator's reserve when there is one, and the investors' share.
// Who the investors' share went to opens underneath.
import { units, won } from "../format";
import { Asset, Report } from "../model";
import { reserveOf } from "./extras";

type Holder = { id: string; label: string; units: number };
type Part = { key: string; label: string; note?: string; amount: number; tone: "ink" | "a" | "b" | "warn" };

const roleName = (role: number) => (role === 0 ? "운용사" : role === 1 ? "선주" : role === 2 ? "용선자" : "기타");
const share = (amount: number, total: number) => {
  const p = (amount / Math.max(1, total)) * 100;
  return `${Number(p.toFixed(1))}%`;
};

export function MoneyFlow({
  asset,
  report,
  holders,
  showHolders = false,
}: {
  asset: Asset;
  report: Report;
  holders: Holder[];
  /** Kept for callers that used to size the old chart. */
  height?: number;
  showHolders?: boolean;
}) {
  const revenue = report.revenue;
  const reserve = reserveOf(asset);
  const investor = report.investorAmount || Math.floor((revenue * asset.investorShareBps) / 10_000);

  const parts: Part[] = [{ key: "investors", label: "투자자", amount: investor, tone: "ink" }];
  // The reserve is withheld from the operator's cut: role 0, otherwise the first share (as the program does).
  const operatorAt = Math.max(0, asset.splits.findIndex((s) => s.role === 0));
  asset.splits.forEach((s, i) => {
    const amount = Math.floor((revenue * s.bps) / 10_000);
    const withheld = i === operatorAt && reserve ? Math.floor((amount * reserve.bps) / 10_000) : 0;
    parts.push({ key: `split-${s.role}`, label: roleName(s.role), amount: amount - withheld, tone: i % 2 === 0 ? "a" : "b" });
    if (withheld > 0) parts.push({ key: "reserve", label: "운용사 보증금", amount: withheld, tone: "warn" });
  });

  const sorted = [...holders].sort((a, b) => b.units - a.units);
  const top = sorted.slice(0, 3);
  const rest = Math.max(0, asset.unitsSold - top.reduce((s, h) => s + h.units, 0));
  const per = asset.unitsSold > 0 ? investor / asset.unitsSold : 0;
  const rows = top.map((h) => ({ key: h.id, label: h.label, units: h.units, amount: Math.floor(h.units * per) }));
  if (rest > 0) rows.push({ key: "rest", label: "그 외 보유자", units: rest, amount: Math.floor(rest * per) });
  const most = Math.max(1, ...rows.map((r) => r.amount));

  return (
    <div className="mf2">
      <div className="mf2-head">
        <span>정산 수익</span>
        <strong className="num">{won(revenue)}</strong>
      </div>
      <div className="mf2-bar" role="img" aria-label={parts.map((p) => `${p.label} ${share(p.amount, revenue)}`).join(", ")}>
        {parts.map((p) => (
          <i key={p.key} className={`t-${p.tone}`} style={{ flexGrow: Math.max(p.amount, revenue * 0.01) }} />
        ))}
      </div>
      <ul className="mf2-legend">
        {parts.map((p) => (
          <li key={p.key}>
            <i className={`t-${p.tone}`} />
            <span className="mf2-name">{p.label}</span>
            <span className="mf2-share num">{share(p.amount, revenue)}</span>
            <strong className="num">{won(p.amount)}</strong>
          </li>
        ))}
      </ul>
      {rows.length > 0 && (
        <details className="mf2-more" open={showHolders}>
          <summary>투자자 몫이 나뉜 곳</summary>
          <ul className="mf2-holders">
            {rows.map((r) => (
              <li key={r.key}>
                <span className="mf2-name">{r.label}</span>
                <span className="mf2-track">
                  <i style={{ width: `${Math.max(2, (r.amount / most) * 100)}%` }} />
                </span>
                <strong className="num">{won(r.amount)}</strong>
                <span className="mf2-units num">{units(r.units)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

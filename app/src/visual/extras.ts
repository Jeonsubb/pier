// Optional fields that newer program versions add to the state: the operator's
// performance reserve, trust history, and reference carbon value. They are read
// loosely so the app works with or without them.
import type { AppState, Asset, Report } from "../model";

export type ReserveSlash = { index: number; period?: string; amount: number; at?: number };
export type Reserve = {
  bps: number;
  balance: number;
  slashedTotal: number;
  releasedTotal: number;
  slashes: ReserveSlash[];
};
export type Trust = {
  reports: number;
  settled: number;
  flagged: number;
  rejected: number;
  passRate: number | null;
  avgDeviationBps: number | null;
  slashedTotal: number;
};
export type IssuerTrust = { name: string; assets: number; reports: number; passRate: number | null; flagged: number; rejected: number; slashedTotal: number };
export type Carbon = { tonnes: number; refPriceKrwPerT: number; refPriceLabel?: string; source?: string; valueKrw: number; note?: string };

const n = (v: any) => (v == null || Number.isNaN(Number(v)) ? 0 : Number(v));

export function reserveOf(asset: Asset): Reserve | null {
  const r = (asset as any).reserve;
  if (!r) return null;
  return {
    bps: n(r.bps),
    balance: n(r.balance),
    slashedTotal: n(r.slashedTotal),
    releasedTotal: n(r.releasedTotal),
    slashes: Array.isArray(r.slashes) ? r.slashes.map((s: any) => ({ index: n(s.index), period: s.period, amount: n(s.amount), at: s.at ? n(s.at) : undefined })) : [],
  };
}

/** Trust history of an asset, from the state when present, otherwise from its reports. */
export function trustOf(asset: Asset): Trust {
  const t = (asset as any).trust;
  if (t)
    return {
      reports: n(t.reports),
      settled: n(t.settled),
      flagged: n(t.flagged),
      rejected: n(t.rejected),
      passRate: t.passRate == null ? null : Number(t.passRate),
      avgDeviationBps: t.avgDeviationBps == null ? null : Number(t.avgDeviationBps),
      slashedTotal: n(t.slashedTotal),
    };
  const checked = asset.reports.filter((r) => r.reference > 0);
  const passed = checked.filter((r) => r.deviationBps <= asset.toleranceBps);
  return {
    reports: asset.reports.length,
    settled: asset.reports.filter((r) => r.status === 4).length,
    flagged: checked.length - passed.length,
    rejected: asset.reports.filter((r) => r.status === 3).length,
    passRate: checked.length ? passed.length / checked.length : null,
    avgDeviationBps: checked.length ? checked.reduce((s, r) => s + Math.min(r.deviationBps, 100_000), 0) / checked.length : null,
    slashedTotal: reserveOf(asset)?.slashedTotal ?? 0,
  };
}

export function issuersOf(state: AppState | null): IssuerTrust[] {
  const list = (state as any)?.issuers;
  if (!Array.isArray(list)) return [];
  return list.map((i: any) => ({
    name: String(i.name ?? ""),
    assets: n(i.assets),
    reports: n(i.reports),
    passRate: i.passRate == null ? null : Number(i.passRate),
    flagged: n(i.flagged),
    rejected: n(i.rejected),
    slashedTotal: n(i.slashedTotal),
  }));
}

export function carbonOf(asset: Asset): Carbon | null {
  const c = (asset as any).carbon;
  if (!c) return null;
  return { tonnes: n(c.tonnes), refPriceKrwPerT: n(c.refPriceKrwPerT), refPriceLabel: c.refPriceLabel, source: c.source, valueKrw: n(c.valueKrw), note: c.note };
}

export function reportExtras(r: Report): { slashed: boolean; slashAmount: number | null } {
  const x = r as any;
  return { slashed: !!x.slashed, slashAmount: x.slashAmount == null ? null : n(x.slashAmount) };
}

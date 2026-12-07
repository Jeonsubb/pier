// Shapes of what the app reads (the same JSON the iPhone app gets) and a few derived values.
import type { getState } from "./api";

export type AppState = Awaited<ReturnType<typeof getState>>;
export type Asset = AppState["assets"][number];
export type Report = Asset["reports"][number];
export type Holding = AppState["portfolio"]["holdings"][number];
export type Portfolio = AppState["portfolio"];
export type Activity = AppState["activity"][number];
export type AccountInfo = AppState["accounts"][number];

export const Status = { submitted: 0, verified: 1, flagged: 2, rejected: 3, settled: 4 } as const;

export const soldRatio = (a: Asset) => (a.totalUnits > 0 ? a.unitsSold / a.totalUnits : 0);
export const remainingUnits = (a: Asset) => Math.max(0, a.totalUnits - a.unitsSold);
export const settledReports = (a: Asset) => a.reports.filter((r) => r.status === Status.settled);
export const pendingCount = (a: Asset) => a.waiting.submitted + a.waiting.verified + a.waiting.flagged;
/** Investor payout of one settled period, per unit. */
export const perUnit = (a: Asset, r: Report) => (a.unitsSold > 0 ? r.investorAmount / a.unitsSold : 0);
/** A report over tolerance that is now verified or settled was corrected by the verifier. */
export const wasCorrected = (a: Asset, r: Report) =>
  r.deviationBps > a.toleranceBps && (r.status === Status.verified || r.status === Status.settled);

export const earned = (h: { claimed: number; claimable: number }) => h.claimed + h.claimable;
/** Holdings at cost, cash, and dividends waiting to be collected. */
export const portfolioTotal = (p: Portfolio) => p.invested + p.balance + p.claimable;
export const earnedRatio = (p: Portfolio) => (p.invested > 0 ? earned(p) / p.invested : null);

/** Reference photo by asset type, the same choice the iPhone app makes. */
export function photoOf(a: { assetType: number; id: number }): string {
  if (a.assetType === 1) return "photos/ship.jpg";
  if (a.assetType === 0) return a.id % 2 === 0 ? "photos/solar.jpg" : "photos/solar-2.jpg";
  return "photos/solar-2.jpg";
}

export const shortWallet = (wallet?: string | null) =>
  wallet && wallet.length > 10 ? `${wallet.slice(0, 4)}…${wallet.slice(-4)}` : "";

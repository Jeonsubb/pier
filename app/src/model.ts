// Shapes of what the app reads (the same JSON the iPhone app gets) and a few derived values.
import type { getState } from "./api";

export type AppState = Awaited<ReturnType<typeof getState>>;
export type Asset = AppState["assets"][number];
export type Report = Asset["reports"][number];
export type Holding = AppState["portfolio"]["holdings"][number];
export type Portfolio = AppState["portfolio"];
export type Activity = AppState["activity"][number];
export type AccountInfo = AppState["accounts"][number];
export type Subscription = Portfolio["subscriptions"][number];
export type AssetDoc = Asset["docs"][number];
export type Listing = Asset["listings"][number];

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
/** Holdings at cost, cash, subscription money in escrow, and dividends waiting to be collected. */
export const portfolioTotal = (p: Portfolio) => p.invested + p.balance + p.claimable + (p.pendingSubscriptions ?? 0);
export const earnedRatio = (p: Portfolio) => (p.invested > 0 ? earned(p) / p.invested : null);

/** Reference photo by asset type, the same choice the iPhone app makes. */
export function photoOf(a: { assetType: number; id: number }): string {
  if (a.assetType === 1) return "photos/ship.jpg";
  if (a.assetType === 0) return a.id % 2 === 0 ? "photos/solar.jpg" : "photos/solar-2.jpg";
  return "photos/solar-2.jpg";
}

export const shortWallet = (wallet?: string | null) =>
  wallet && wallet.length > 10 ? `${wallet.slice(0, 4)}…${wallet.slice(-4)}` : "";

// ----- issuance stages -----

// Offering periods are checked against the cluster clock, so countdowns and stages
// follow it too. The offset is refreshed with every state load.
let clockOffset = 0;
export function syncClock(chainNow?: number) {
  if (chainNow) clockOffset = chainNow - Math.floor(Date.now() / 1000);
}
export const nowSec = () => Math.floor(Date.now() / 1000) + clockOffset;

/**
 * Where an asset is in its issuance, as an investor sees it.
 * On chain there are four statuses; an open offering whose period is over is
 * shown as waiting for the close and allocation.
 */
export type Stage = "draft" | "upcoming" | "offering" | "closing" | "issued" | "cancelled" | "redeemed";

export function stageOf(a: Asset, now = nowSec()): Stage {
  if (a.status === 0) return "draft";
  if (a.status === 2) return "issued";
  if (a.status === 3) return "cancelled";
  if (a.status === 4) return "redeemed";
  if (now < a.offeringStart) return "upcoming";
  if (now >= a.offeringEnd) return "closing";
  return "offering";
}

/** List order: what can be subscribed first, then what is running, then the rest. */
export const stageOrder: Record<Stage, number> = { offering: 0, upcoming: 1, closing: 2, issued: 3, draft: 4, redeemed: 5, cancelled: 6 };

export const requestRatio = (a: Asset) => (a.totalUnits > 0 ? a.unitsRequested / a.totalUnits : 0);
export const minRatio = (a: Asset) => (a.totalUnits > 0 ? a.minUnits / a.totalUnits : 0);
/** Share of each subscription that was allocated, once the offering closed. */
export const allocRatio = (a: Asset) => (a.allocDen > 0 ? a.allocNum / a.allocDen : null);
export const subscriptionOf = (p: Portfolio | undefined, assetId: number) => p?.subscriptions.find((s) => s.assetId === assetId);
/** The holder's share of the CO2 avoided by settled output. */
export const myCo2Kg = (a: Asset, units: number) => (a.unitsSold > 0 ? (a.totalCo2Kg * units) / a.unitsSold : 0);
/** Units still in existence: issued minus retired at maturity. */
export const outstandingUnits = (a: Asset) => Math.max(0, a.unitsSold - (a.unitsRetired ?? 0));
export const supplyMatches = (a: Asset) => a.mintSupply != null && a.mintSupply === outstandingUnits(a) && a.unitsSold <= a.totalUnits;

// ----- trading between holders -----

/** Units a holder can still sell or move: not restricted and not already in a sell order. */
export const freeUnits = (h?: { units: number; locked: number; listed?: number }) =>
  h ? Math.max(0, h.units - Math.min(h.locked, h.units) - (h.listed ?? 0)) : 0;
/** Price change of a listing against the issue price. */
export const priceChange = (a: Asset, price: number) => (a.unitPrice > 0 ? price / a.unitPrice - 1 : 0);
/** How many verifiers have attested a report, against the quorum. */
export const attestedText = (a: Asset, r: Report) => `${Math.min(r.attestations?.length ?? 0, a.quorum)}/${a.quorum}`;

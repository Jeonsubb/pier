import { PublicKey } from "@solana/web3.js";
import { AssetStatus, ReportStatus, pda } from "../../sdk";
import {
  SolarSite,
  dayBounds,
  dayOf,
  defaultSite,
  expectedWh,
  fetchIrradiance,
  irradianceUrl,
  nextDay,
  revenueFor,
  simulateMeter,
} from "../../adapters/solar";
import {
  ShipProfile,
  VoyageLeg,
  baselineFuelKg,
  defaultProfile,
  expectedSavingKg,
  legBounds,
  reportedSavingKg,
  savingValue,
  simulateLeg,
} from "../../adapters/ship";
import {
  PROGRAM_ID,
  bytesOfHex,
  clientFor,
  connection,
  giveTestWon,
  keypairOf,
  meterOf,
  nameOfWallet,
  reader,
  sha256Hex,
  walletOf,
  wonBalance,
} from "./chain";
import { day, metric, num, percentOfBps, period, won } from "./format";

// ---------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------

export type ReportView = {
  key: PublicKey;
  index: number;
  start: number;
  end: number;
  metric: number;
  reference: number;
  deviationBps: number;
  revenue: number;
  investorAmount: number;
  status: number;
  dataUri: string;
  dataHash: number[];
  evidenceUri: string;
  submittedAt: number;
  verifiedAt: number;
  settledAt: number;
  attestations: { verifier: string; reference: number }[];
  meterSigned: boolean;
};

export type DocumentView = { kind: number; hash: string };

export type AssetView = {
  key: PublicKey;
  id: number;
  raw: any;
  name: string;
  location: string;
  assetType: number;
  metricUnit: number;
  unitPrice: number;
  totalUnits: number;
  unitsSold: number;
  toleranceBps: number;
  /** Subscriptions are being taken right now. */
  open: boolean;
  status: number;
  offeringStart: number;
  offeringEnd: number;
  minUnits: number;
  approvedAt: number;
  issuedAt: number;
  unitsRequested: number;
  subscriberCount: number;
  allocNum: number;
  allocDen: number;
  escrow: number;
  raised: number;
  supplyCheckedAt: number;
  supplyChecks: number;
  docs: DocumentView[];
  docUri: string;
  co2Factor: number;
  totalCo2G: number;
  verifiers: string[];
  quorum: number;
  meter: string;
  maturityAt: number;
  redeemedAt: number;
  redemptionAmount: number;
  unitsRetired: number;
  reports: ReportView[];
  /** Investor payout over the settled history, scaled to one year, as a share of money invested. */
  annualYield: number | null;
  yieldDays: number;
  waiting: { submitted: number; verified: number; flagged: number };
};

function reportView(entry: { publicKey: PublicKey; account: any }): ReportView {
  const r = entry.account;
  return {
    key: entry.publicKey,
    index: num(r.index),
    start: num(r.periodStart),
    end: num(r.periodEnd),
    metric: num(r.metric),
    reference: num(r.reference),
    deviationBps: r.deviationBps,
    revenue: num(r.revenue),
    investorAmount: num(r.investorAmount),
    status: r.status,
    dataUri: r.dataUri,
    dataHash: r.dataHash,
    evidenceUri: r.evidenceUri,
    submittedAt: num(r.submittedAt),
    verifiedAt: num(r.verifiedAt),
    settledAt: num(r.settledAt),
    attestations: ((r.attestations ?? []) as any[]).map((a) => ({ verifier: nameOfWallet(a.verifier), reference: num(a.reference) })),
    meterSigned: Boolean(r.meterSigned),
  };
}

function assetView(key: PublicKey, raw: any, reports: ReportView[]): AssetView {
  const unitsSold = num(raw.unitsSold);
  const unitPrice = num(raw.unitPrice);
  const settled = reports.filter((r) => r.status === ReportStatus.Settled);
  let annualYield: number | null = null;
  let yieldDays = 0;
  if (settled.length >= 3 && unitsSold > 0) {
    const from = Math.min(...settled.map((r) => r.start));
    const to = Math.max(...settled.map((r) => r.end));
    yieldDays = (to - from) / 86_400;
    const paid = settled.reduce((sum, r) => sum + r.investorAmount, 0);
    if (yieldDays >= 3) annualYield = ((paid / yieldDays) * 365) / (unitsSold * unitPrice);
  }
  const countOf = (status: number) => reports.filter((r) => r.status === status).length;
  const now = Math.floor(Date.now() / 1000);
  const status = raw.status as number;
  const offeringStart = num(raw.offeringStart);
  const offeringEnd = num(raw.offeringEnd);
  const hex = (bytes: number[]) => bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
  return {
    key,
    id: num(raw.id),
    raw,
    name: raw.name,
    location: raw.location,
    assetType: raw.assetType,
    metricUnit: raw.metricUnit,
    unitPrice,
    totalUnits: num(raw.totalUnits),
    unitsSold,
    toleranceBps: raw.toleranceBps,
    open: status === AssetStatus.Offering && now >= offeringStart && now < offeringEnd,
    status,
    offeringStart,
    offeringEnd,
    minUnits: num(raw.minUnits),
    approvedAt: num(raw.approvedAt),
    issuedAt: num(raw.issuedAt),
    unitsRequested: num(raw.unitsRequested),
    subscriberCount: raw.subscriberCount,
    allocNum: num(raw.allocNum),
    allocDen: num(raw.allocDen),
    escrow: num(raw.escrow),
    raised: num(raw.raised),
    supplyCheckedAt: num(raw.supplyCheckedAt),
    supplyChecks: raw.supplyChecks,
    docs: (raw.docs as any[]).map((d) => ({ kind: d.kind, hash: hex(d.hash) })),
    docUri: raw.docUri,
    co2Factor: num(raw.co2Factor),
    totalCo2G: num(raw.totalCo2G),
    verifiers: ((raw.verifiers ?? []) as PublicKey[]).map((v) => nameOfWallet(v)),
    quorum: raw.quorum ?? 1,
    meter: raw.meter ? raw.meter.toBase58() : "",
    maturityAt: num(raw.maturityAt),
    redeemedAt: num(raw.redeemedAt),
    redemptionAmount: num(raw.redemptionAmount),
    unitsRetired: num(raw.unitsRetired),
    reports,
    annualYield,
    yieldDays,
    waiting: {
      submitted: countOf(ReportStatus.Submitted),
      verified: countOf(ReportStatus.Verified),
      flagged: countOf(ReportStatus.Flagged),
    },
  };
}

/** Reports of an asset in one request, using the count already known from the asset. */
async function reportsOf(asset: PublicKey, count: number) {
  if (count <= 0) return [];
  const keys = Array.from({ length: count }, (_, i) => pda.report(asset, i));
  const accounts = await (reader.program.account as any).report.fetchMultiple(keys);
  return keys.map((publicKey, i) => ({ publicKey, account: accounts[i] })).filter((r) => r.account);
}

export async function loadAssets(): Promise<AssetView[]> {
  const assets = await reader.fetchAssets();
  return Promise.all(
    assets.map(async (a) => {
      const reports = (await reportsOf(a.publicKey, num(a.account.reportCount))).map(reportView);
      return assetView(a.publicKey, a.account, reports);
    }),
  );
}

export async function loadAsset(id: number): Promise<AssetView> {
  const key = pda.asset(id);
  const [raw, reports] = await Promise.all([reader.fetchAsset(key), reader.fetchReports(key)]);
  return assetView(key, raw, reports.map(reportView));
}

export type SubscriptionView = {
  asset: AssetView;
  requested: number;
  paid: number;
  allocated: number;
  refunded: number;
  settled: boolean;
};

export type Holding = {
  asset: AssetView;
  units: number;
  locked: number;
  listed: number;
  claimable: number;
  claimed: number;
};

export type Portfolio = {
  wallet: PublicKey;
  record: any | null;
  balance: number;
  holdings: Holding[];
  subscriptions: SubscriptionView[];
  /** Subscription money waiting in escrow for a close. */
  pendingSubscriptions: number;
  invested: number;
  claimable: number;
  claimed: number;
};

export async function loadPortfolio(accountId: string, assets?: AssetView[]): Promise<Portfolio> {
  const wallet = walletOf(accountId);
  const list = assets ?? (await loadAssets());
  // Positions and subscriptions for every asset in two requests; what is
  // claimable is worked out here from the asset's accumulator.
  const accountsApi = reader.program.account as any;
  const [record, balance, positionAccounts, subscriptionAccounts] = await Promise.all([
    reader.fetchInvestor(wallet),
    wonBalance(wallet),
    list.length ? accountsApi.position.fetchMultiple(list.map((a) => pda.position(a.key, wallet))) : [],
    list.length ? accountsApi.subscription.fetchMultiple(list.map((a) => pda.subscription(a.key, wallet))) : [],
  ]);
  const precision = 1_000_000_000_000n;
  const positions = list.map((asset, i) => {
    const position = positionAccounts[i];
    let claimable = 0n;
    if (position) {
      const accumulated = (BigInt(position.units.toString()) * BigInt(asset.raw.accPerUnit.toString())) / precision;
      claimable = BigInt(position.pending.toString()) + accumulated - BigInt(position.rewardDebt.toString());
    }
    return {
      asset,
      units: num(position?.units),
      locked: num(position?.locked),
      listed: num(position?.listed),
      claimable: Number(claimable),
      claimed: num(position?.claimed),
    };
  });
  const subscriptions = list.map((asset, i) => {
    const s = subscriptionAccounts[i];
    return s
      ? {
          asset,
          requested: num(s.requested),
          paid: num(s.paid),
          allocated: num(s.allocated),
          refunded: num(s.refunded),
          settled: Boolean(s.settled),
        }
      : null;
  });
  const subs = subscriptions.filter(Boolean) as SubscriptionView[];
  const holdings = positions.filter((p) => p.units > 0 || p.claimable > 0 || p.claimed > 0);
  return {
    wallet,
    record,
    balance,
    holdings,
    subscriptions: subs,
    pendingSubscriptions: subs.filter((s) => !s.settled).reduce((t, s) => t + s.paid, 0),
    invested: holdings.reduce((s, h) => s + h.units * h.asset.unitPrice, 0),
    claimable: holdings.reduce((s, h) => s + h.claimable, 0),
    claimed: holdings.reduce((s, h) => s + h.claimed, 0),
  };
}

// ---------------------------------------------------------------------
// Activity: what happened on chain, in plain words
// ---------------------------------------------------------------------

export type Activity = {
  signature: string;
  time: number;
  actor: string;
  actorKey: string;
  kind: string;
  text: string;
  asset?: string;
  /** Wallets this entry is about, for per-investor history. */
  parties: string[];
  /** Change in the party's won balance, when the entry has one. */
  amount?: number;
};

const instructionNames: Record<string, string> = {
  InitPlatform: "플랫폼 개설",
  SetIssuer: "발행인 자격 변경",
  SetInvestor: "투자자 자격 변경",
  CreateAsset: "자산 등록",
  Subscribe: "청약 접수",
  ApproveIssuance: "발행 심사 승인",
  FinalizeOffering: "청약 마감",
  SettleSubscription: "배정·발행",
  AttestSupply: "총량 대사",
  SetRestriction: "처분제한 등록",
  ListUnits: "매도 주문",
  CancelListing: "매도 주문 취소",
  BuyListing: "매매 체결",
  RedeemAsset: "만기 상환",
  RetireUnits: "수익권 소각",
  InitReserve: "운용사 보증금 개설",
  SlashReserve: "운용사 보증금 청구",
  ReleaseReserve: "운용사 보증금 반환",
  CloseOffering: "모집 마감",
  WithdrawRaise: "모집금 인출",
  TransferUnits: "수익권 이전",
  ForceTransfer: "강제 이전",
  SubmitReport: "실적 제출",
  VerifyReport: "실적 검증",
  ResolveReport: "확인 필요 건 처리",
  SettleReport: "수익 정산",
  Claim: "배당 수령",
};

const txCache = new Map<string, any>();

export async function loadActivity(assets: AssetView[], limit = 40): Promise<Activity[]> {
  const byKey = new Map(assets.map((a) => [a.key.toBase58(), a]));
  const signatures = await connection.getSignaturesForAddress(PROGRAM_ID, { limit });
  const live = signatures.filter((s) => !s.err);
  // Transactions never change once confirmed, so each is fetched once and kept.
  const missing = live.filter((s) => !txCache.has(s.signature));
  await Promise.all(
    missing.map((s) =>
      connection
        .getTransaction(s.signature, { maxSupportedTransactionVersion: 0, commitment: "confirmed" })
        .then((tx) => {
          if (tx) txCache.set(s.signature, tx);
        })
        .catch(() => undefined),
    ),
  );
  const txs = live.map((s) => txCache.get(s.signature) ?? null);
  const coder = (reader.program as any).coder;
  const out: Activity[] = [];
  live.forEach((s, i) => {
    const tx = txs[i];
    const logs = tx?.meta?.logMessages ?? [];
    const instruction = logs.map((l) => /Program log: Instruction: (\w+)/.exec(l)?.[1]).find(Boolean) ?? "";
    const signer = tx?.transaction.message.staticAccountKeys?.[0]?.toBase58() ?? "";
    const events: { name: string; data: any }[] = [];
    for (const line of logs) {
      if (!line.startsWith("Program data: ")) continue;
      try {
        const event = coder.events.decode(line.slice("Program data: ".length));
        if (event) events.push(event);
      } catch {
        /* not one of ours */
      }
    }
    const base = {
      signature: s.signature,
      time: s.blockTime ?? 0,
      actor: signer ? nameOfWallet(signer) : "",
      actorKey: signer,
      kind: instruction,
    };
    const find = (name: string) => events.find((e) => e.name.toLowerCase() === name.toLowerCase())?.data;
    const assetOf = (data: any) => (data?.asset ? byKey.get(data.asset.toBase58()) : undefined);
    const nameOf = (data: any) => assetOf(data)?.name ?? "자산";
    const reportOf = (data: any) => assetOf(data)?.reports.find((r) => r.index === num(data.index));
    const periodOf = (data: any) => {
      const r = reportOf(data);
      return r ? period(r.start, r.end) : `#${num(data.index)}`;
    };
    const unitOf = (data: any) => assetOf(data)?.metricUnit ?? 2;

    let text = instructionNames[instruction] ?? instruction;
    let asset: string | undefined;
    let parties: string[] = signer ? [signer] : [];
    let amount: number | undefined;

    const subscribed = find("Subscribed");
    const claimed = find("Claimed");
    const moved = find("UnitsTransferred");
    const submitted = find("ReportSubmitted");
    const verified = find("ReportVerified");
    const resolved = find("ReportResolved");
    const settled = find("ReportSettled");
    const created = find("AssetCreated");
    const investorSet = find("InvestorSet");
    const approved = find("IssuanceApproved");
    const finalized = find("OfferingFinalized");
    const allotted = find("SubscriptionSettled");
    const attested = find("SupplyAttested");
    const restricted = find("RestrictionSet");
    const attestation = find("ReportAttested");
    const listed = find("Listed");
    const unlisted = find("ListingCancelled");
    const traded = find("Traded");
    const redeemed = find("AssetRedeemed");
    const retired = find("UnitsRetired");
    const withheld = find("ReserveWithheld");
    const reserveOpened = find("ReserveInitialized");
    const slashed = find("ReserveSlashed");
    const released = find("ReserveReleased");

    if (subscribed) {
      asset = subscribed.asset.toBase58();
      text = `${nameOf(subscribed)} ${num(subscribed.units).toLocaleString("ko-KR")}좌 청약 접수`;
      parties = [subscribed.investor.toBase58()];
      amount = -num(subscribed.cost);
    } else if (claimed) {
      asset = claimed.asset.toBase58();
      text = `${nameOf(claimed)} 배당 수령`;
      parties = [claimed.investor.toBase58()];
      amount = num(claimed.amount);
    } else if (moved) {
      asset = moved.asset.toBase58();
      const units = num(moved.units).toLocaleString("ko-KR");
      text = `${nameOf(moved)} ${units}좌 ${moved.forced ? "강제 이전" : "이전"}: ${nameOfWallet(moved.from)} → ${nameOfWallet(moved.to)}`;
      parties = [moved.from.toBase58(), moved.to.toBase58()];
    } else if (submitted) {
      asset = submitted.asset.toBase58();
      text = `${periodOf(submitted)} 실적 제출: ${metric(submitted.metric, unitOf(submitted))}`;
    } else if (verified) {
      asset = verified.asset.toBase58();
      const passed = verified.status === ReportStatus.Verified;
      text = `${periodOf(verified)} 대조: 편차 ${percentOfBps(verified.deviationBps)}, ${passed ? "통과" : "확인 필요로 정산 보류"}`;
    } else if (resolved) {
      asset = resolved.asset.toBase58();
      text = `${periodOf(resolved)} ${resolved.approved ? `기준값으로 고쳐 승인 (${metric(resolved.metric, unitOf(resolved))})` : "반려"}`;
    } else if (settled) {
      asset = settled.asset.toBase58();
      text = `${periodOf(settled)} 정산: 수익 ${won(settled.revenue)}, 투자자 몫 ${won(settled.investorAmount)}${withheld && num(withheld.amount) > 0 ? `, 운용사 보증금 ${won(withheld.amount)} 적립` : ""}`;
    } else if (created) {
      asset = created.asset.toBase58();
      text = `자산 등록: ${nameOf(created)}`;
    } else if (approved) {
      asset = approved.asset.toBase58();
      text = `${nameOf(approved)} 발행 심사 승인, 청약 ${day(approved.offeringStart)} ~ ${day(approved.offeringEnd)}`;
    } else if (finalized) {
      asset = finalized.asset.toBase58();
      const requested = num(finalized.unitsRequested).toLocaleString("ko-KR");
      text = finalized.issued
        ? `${nameOf(finalized)} 청약 마감: ${requested}좌 청약, ${num(finalized.allocDen) > num(finalized.allocNum) ? "안분배정" : "전량 배정"}`
        : `${nameOf(finalized)} 청약 마감: 최소 모집 미달로 발행 취소`;
    } else if (allotted) {
      asset = allotted.asset.toBase58();
      const got = num(allotted.allocated);
      text = got > 0
        ? `${nameOf(allotted)} ${got.toLocaleString("ko-KR")}좌 배정${num(allotted.refund) > 0 ? `, ${won(allotted.refund)} 환불` : ""}`
        : `${nameOf(allotted)} 청약금 ${won(allotted.refund)} 환불`;
      parties = [allotted.investor.toBase58()];
      amount = num(allotted.refund) || undefined;
    } else if (attested) {
      asset = attested.asset.toBase58();
      text = `${nameOf(attested)} 총량 대사: 토큰 ${num(attested.supply).toLocaleString("ko-KR")}좌 = 장부 발행 수량`;
    } else if (restricted) {
      asset = restricted.asset.toBase58();
      const locked = num(restricted.lockedUnits);
      text = locked > 0
        ? `${nameOf(restricted)} ${nameOfWallet(restricted.investor)} ${locked.toLocaleString("ko-KR")}좌 처분제한 등록`
        : `${nameOf(restricted)} ${nameOfWallet(restricted.investor)} 처분제한 해제`;
      parties = [restricted.investor.toBase58()];
    } else if (slashed) {
      asset = slashed.asset.toBase58();
      text = `${periodOf(slashed)} 과다 보고: 운용사 보증금 ${won(slashed.amount)}을 투자자에게 지급`;
      amount = undefined;
    } else if (reserveOpened) {
      asset = reserveOpened.asset.toBase58();
      text = `${nameOf(reserveOpened)} 운용사 보증금 개설: 운용사 몫의 ${percentOfBps(reserveOpened.bps)}를 정산 때마다 적립`;
    } else if (released) {
      asset = released.asset.toBase58();
      text = `${nameOf(released)} 상환 뒤 운용사 보증금 ${won(released.amount)} 반환`;
    } else if (traded) {
      asset = traded.asset.toBase58();
      const n = num(traded.units).toLocaleString("ko-KR");
      text = `${nameOf(traded)} ${n}좌 매매 체결: ${nameOfWallet(traded.seller)} → ${nameOfWallet(traded.buyer)}, 1좌 ${won(traded.price)}`;
      parties = [traded.seller.toBase58(), traded.buyer.toBase58()];
      amount = num(traded.amount);
    } else if (listed) {
      asset = listed.asset.toBase58();
      text = `${nameOf(listed)} ${nameOfWallet(listed.seller)} 매도 주문 ${num(listed.units).toLocaleString("ko-KR")}좌, 1좌 ${won(listed.price)}`;
      parties = [listed.seller.toBase58()];
    } else if (unlisted) {
      asset = unlisted.asset.toBase58();
      text = `${nameOf(unlisted)} ${nameOfWallet(unlisted.seller)} 매도 주문 취소`;
      parties = [unlisted.seller.toBase58()];
    } else if (redeemed) {
      asset = redeemed.asset.toBase58();
      text = `${nameOf(redeemed)} 만기 상환: ${won(redeemed.finalAmount)}을 ${num(redeemed.units).toLocaleString("ko-KR")}좌에 배분`;
    } else if (retired) {
      asset = retired.asset.toBase58();
      text = `${nameOf(retired)} ${nameOfWallet(retired.holder)} 수익권 ${num(retired.units).toLocaleString("ko-KR")}좌 소각`;
      parties = [retired.holder.toBase58()];
    } else if (attestation && !verified) {
      asset = attestation.asset.toBase58();
      text = `${periodOf(attestation)} ${nameOfWallet(attestation.verifier)} 대조 (${attestation.count}/${attestation.quorum}): 기준값 ${metric(attestation.reference, unitOf(attestation))}`;
    } else if (investorSet) {
      const state = investorSet.status === 1 ? (investorSet.class === 1 ? "전문투자자 승인" : "일반투자자 승인") : "자격 해제";
      text = `${nameOfWallet(investorSet.wallet)} ${state}`;
      parties = [investorSet.wallet.toBase58()];
    }
    out.push({ ...base, text, asset, parties, amount });
  });
  return out;
}

// ---------------------------------------------------------------------
// The other participants: reporter, verifier, issuer
// These run with bundled demo keys so one person can drive the whole cycle.
// ---------------------------------------------------------------------

/** Loads a JSON file published next to the app. The server swaps this for a disk read. */
let jsonLoader: (path: string) => Promise<any> = (path) =>
  fetch(path)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
export function setJsonLoader(loader: (path: string) => Promise<any>) {
  jsonLoader = loader;
}

type Dataset = { asset: string; site?: SolarSite; profile?: ShipProfile; days?: any[]; legs?: any[] } | null;
const datasets = new Map<string, Dataset>();

async function datasetFor(asset: AssetView): Promise<Dataset> {
  const cacheKey = asset.key.toBase58();
  if (datasets.has(cacheKey)) return datasets.get(cacheKey)!;
  const kind = asset.assetType === 0 ? "solar" : asset.assetType === 1 ? "ship" : null;
  let dataset: Dataset = null;
  if (kind) {
    dataset = await jsonLoader(`data/${kind}/index.json`);
    if (dataset && dataset.asset !== cacheKey) dataset = null;
  }
  datasets.set(cacheKey, dataset);
  return dataset;
}

export const canSimulate = (asset: AssetView) => asset.assetType === 0 || asset.assetType === 1;

/**
 * Reporter: submits the next period. Uses prepared meter files while they last,
 * then simulated readings. `inflate` over-reports on purpose, to show what the
 * verifier does with it.
 */
export async function submitNextReport(
  asset: AssetView,
  inflate: boolean,
  tamper = false,
): Promise<{ signature: string; text: string }> {
  // The asset's meter signs every reading. "tamper" changes the figure after
  // signing, as a middleman would, and the program refuses it.
  const meterKey = meterOf(asset.id);
  const sign = tamper ? (metricValue: number) => ({ signedMetric: metricValue }) : () => ({});
  const bump = (metricValue: number) => (tamper ? Math.round(metricValue * 1.3) : metricValue);
  const dataset = await datasetFor(asset);
  const reporter = clientFor("reporter");
  // A rejected report frees its period, so it does not count as taken.
  const live = asset.reports.filter((r) => r.status !== ReportStatus.Rejected);
  const taken = new Set(live.map((r) => r.start));
  const lastEnd = live.length ? Math.max(...live.map((r) => r.end)) : 0;
  const nowSeconds = Math.floor(Date.now() / 1000);

  if (asset.assetType === 0) {
    const site = dataset?.site ?? defaultSite;
    const prepared = !inflate
      ? (dataset?.days ?? []).find(
          (d: any) => d.meteredWh > 0 && !taken.has(dayBounds(d.day).start) && dayBounds(d.day).start >= lastEnd,
        )
      : null;
    if (prepared) {
      const bounds = dayBounds(prepared.day);
      const result = await reporter.submitReport(
        asset.key,
        {
          periodStart: bounds.start,
          periodEnd: bounds.end,
          metric: bump(prepared.meteredWh),
          revenue: prepared.revenue,
          dataHash: prepared.dataHash,
          dataUri: prepared.dataUri,
        },
        meterKey,
        sign(prepared.meteredWh),
      );
      return { signature: result.signature, text: `${day(bounds.start)} 실적 제출: ${metric(prepared.meteredWh, 0)}` };
    }
    const today = dayOf(Math.floor(Date.now() / 1000));
    let target = lastEnd ? dayOf(lastEnd + 60) : today;
    while (taken.has(dayBounds(target).start)) target = nextDay(target);
    if (dayBounds(target).end > nowSeconds) {
      throw new Error("끝난 날의 실적은 모두 제출했습니다. 오늘이 지나면 다음 실적을 제출할 수 있습니다.");
    }
    const hours = await fetchIrradiance(site, target);
    const wobble = 0.97 + ((dayBounds(target).start / 86_400) % 7) / 100;
    const factor = Number((inflate ? wobble * 1.4 : wobble).toFixed(3));
    const meter = simulateMeter(site, hours, factor);
    if (meter.totalWh <= 0) throw new Error("이 날짜의 일사량 자료가 아직 없습니다.");
    const body = JSON.stringify({ asset: asset.key.toBase58(), day: target, unit: "Wh", simulated: true, factor, ...meter });
    const bounds = dayBounds(target);
    const result = await reporter.submitReport(
      asset.key,
      {
        periodStart: bounds.start,
        periodEnd: bounds.end,
        metric: bump(meter.totalWh),
        revenue: revenueFor(site, meter.totalWh),
        dataHash: bytesOfHex(await sha256Hex(body)),
        dataUri: `sim:solar:${target}:${factor}`,
      },
      meterKey,
      sign(meter.totalWh),
    );
    return { signature: result.signature, text: `${day(bounds.start)} 실적 제출: ${metric(meter.totalWh, 0)}${inflate ? " (부풀린 값)" : ""}` };
  }

  if (asset.assetType === 1) {
    const profile = dataset?.profile ?? defaultProfile;
    const prepared = !inflate
      ? (dataset?.legs ?? []).find((l: any) => !taken.has(legBounds(l.leg).start) && legBounds(l.leg).start >= lastEnd)
      : null;
    if (prepared) {
      const bounds = legBounds(prepared.leg);
      const result = await reporter.submitReport(
        asset.key,
        {
          periodStart: bounds.start,
          periodEnd: bounds.end,
          metric: bump(prepared.savingKg),
          revenue: prepared.revenue,
          dataHash: prepared.dataHash,
          dataUri: prepared.dataUri,
        },
        meterKey,
        sign(prepared.savingKg),
      );
      return { signature: result.signature, text: `${prepared.leg.from} → ${prepared.leg.to} 항차 제출: 절감 ${metric(prepared.savingKg, 1)}` };
    }
    const index = asset.reports.length;
    // Prepared legs keep their own schedule; an inflated report takes the next one's slot.
    const nextPrepared = (dataset?.legs ?? []).find(
      (l: any) => !taken.has(legBounds(l.leg).start) && legBounds(l.leg).start >= lastEnd,
    );
    const departure = nextPrepared
      ? legBounds(nextPrepared.leg).start
      : (lastEnd || nowSeconds - 10 * 86_400) + 36 * 3600;
    const rate = inflate ? 0.165 : 0.07 + (index % 4) * 0.006;
    let leg = simulateLeg(profile, index, departure, rate);
    if (nextPrepared) {
      // Same voyage as the prepared leg, with an inflated saving.
      leg = { ...nextPrepared.leg, id: `sim-${index}`, reportedFuelKg: 0 };
      leg.reportedFuelKg = Math.round(baselineFuelKg(profile, leg) * (1 - rate));
    }
    if (legBounds(leg).end > nowSeconds) {
      throw new Error("다음 항차가 아직 끝나지 않았습니다. 도착한 뒤에 실적을 제출할 수 있습니다.");
    }
    const saving = reportedSavingKg(profile, leg);
    const body = JSON.stringify({ asset: asset.key.toBase58(), simulated: true, leg, savingKg: saving });
    const bounds = legBounds(leg);
    const result = await reporter.submitReport(
      asset.key,
      {
        periodStart: bounds.start,
        periodEnd: bounds.end,
        metric: bump(saving),
        revenue: savingValue(profile, saving),
        dataHash: bytesOfHex(await sha256Hex(body)),
        dataUri: `sim:ship:${index}:${rate.toFixed(3)}`,
      },
      meterKey,
      sign(saving),
    );
    return { signature: result.signature, text: `${leg.from} → ${leg.to} 항차 제출: 절감 ${metric(saving, 1)}${inflate ? " (부풀린 값)" : ""}` };
  }
  throw new Error("이 자산 유형은 데모 자료가 연결돼 있지 않습니다.");
}

export type Reference = {
  reference: number;
  evidence: unknown;
  evidenceUri: string;
  source: string;
  hours?: { time: string; wattsPerM2: number }[];
};

/** Verifier: computes the independent reference value for a report. */
export async function computeReference(asset: AssetView, report: ReportView): Promise<Reference> {
  const dataset = await datasetFor(asset);
  if (asset.assetType === 0) {
    const site = dataset?.site ?? defaultSite;
    const target = dayOf(report.start);
    const hours = await fetchIrradiance(site, target);
    const reference = expectedWh(site, hours);
    if (reference <= 0) throw new Error("일사량 자료가 없어 기준값을 계산할 수 없습니다.");
    const url = irradianceUrl(site, target);
    return {
      reference,
      hours,
      evidence: { source: url, site, hourly: hours, expectedWh: reference },
      evidenceUri: url.length <= 160 ? url : `open-meteo:${site.latitude},${site.longitude}:${target}`,
      source: "Open-Meteo 시간별 일사량",
    };
  }
  if (asset.assetType === 1) {
    const profile = dataset?.profile ?? defaultProfile;
    // Distance and speed come from the voyage record, not from the reporter's figure.
    const prepared = (dataset?.legs ?? []).find((l: any) => legBounds(l.leg).start === report.start);
    const leg: VoyageLeg = prepared?.leg ?? simulateLeg(profile, report.index, report.start, 0);
    const reference = expectedSavingKg(profile, leg);
    return {
      reference,
      evidence: { leg: { distanceNm: leg.distanceNm, averageSpeedKnots: leg.averageSpeedKnots }, profile, expectedSavingKg: reference },
      evidenceUri: prepared ? `data/ship/${leg.id}.report.json` : `sim:ship-reference:${report.index}`,
      source: `항차 거리 ${leg.distanceNm.toLocaleString("ko-KR")}해리, 평균 ${leg.averageSpeedKnots}노트`,
    };
  }
  throw new Error("이 자산 유형은 검증 자료가 연결돼 있지 않습니다.");
}

/** Verifier: computes the reference and records the result in one step. */
export async function verifyReport(asset: AssetView, report: ReportView): Promise<{ signature: string; text: string }> {
  const ref = await computeReference(asset, report);
  const hash = await sha256Hex(JSON.stringify(ref.evidence));
  // Two of the three verifiers attest independently; the second completes the quorum.
  let signature = "";
  for (const name of ["verifier", "verifier2"].slice(0, Math.max(1, asset.quorum))) {
    signature = await clientFor(name).verifyReport(asset.key, report.index, ref.reference, bytesOfHex(hash), ref.evidenceUri);
  }
  const deviation = Math.floor((Math.abs(report.metric - ref.reference) * 10_000) / ref.reference);
  const passed = deviation <= asset.toleranceBps;
  return {
    signature,
    text: `기준값 ${metric(ref.reference, asset.metricUnit)}, 편차 ${percentOfBps(deviation)}: ${passed ? "통과" : "허용 범위를 넘어 정산 보류"}`,
  };
}

/** Verifier: closes a flagged report, accepting it at the reference value or rejecting it. */
export async function resolveReport(asset: AssetView, report: ReportView, approve: boolean): Promise<string> {
  const corrected = Math.round((report.revenue * report.reference) / Math.max(1, report.metric));
  const hash = await sha256Hex(`${approve ? "corrected to reference" : "rejected"} ${report.index}`);
  // A correction needs the quorum of verifiers to sign together.
  return clientFor("verifier").resolveReport(
    asset.key,
    report.index,
    approve,
    approve ? report.reference : 0,
    approve ? corrected : 0,
    bytesOfHex(hash),
    asset.quorum > 1 ? [keypairOf("verifier2")] : [],
  );
}

/** Issuer: pays in the revenue of a verified report. In the demo the proceeds arrive as test won first. */
export async function settleReport(asset: AssetView, report: ReportView): Promise<string> {
  await giveTestWon(walletOf("issuer"), report.revenue);
  return clientFor("issuer").settleReport(asset.key, report.index);
}

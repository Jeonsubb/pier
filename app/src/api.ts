// What the investor app sees and can do, in one place.
// The account server serves this over HTTP for the iPhone app; the web app
// calls it directly in the browser. Both get the same JSON.
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, createTransferCheckedInstruction } from "@solana/spl-token";
import { AssetStatus, InvestorClass, InvestorStatus, ReportStatus, pda, unitAccount } from "../../sdk";
import {
  accounts,
  bytesOfHex,
  clientFor,
  config,
  connection,
  explorerUrl,
  giveTestWon,
  hexOf,
  keypairOf,
  meterOf,
  verifierKeys,
  nameOfWallet,
  payoutMint,
  reader,
  sha256Hex,
  walletOf,
} from "./chain";
import {
  AssetView,
  loadActivity,
  loadAssets,
  loadPortfolio,
  resolveReport,
  settleReport,
  submitNextReport,
  verifyReport,
} from "./data";
import { explain } from "./errors";
import { templates } from "./templates";
import { period } from "./format";

const num = (v: any) => Number(v?.toString?.() ?? v ?? 0);

// ----- network fees for the demo wallets -----
//
// Every demo wallet pays its own transaction fees and account rent in SOL.
// So a long demo does not stall on an empty wallet, a wallet that runs low is
// topped up: from the faucet on a local node, otherwise from a funding key
// (the server's own key if it has one, else the demo platform key).

/** Unix time on the cluster. Offering periods are checked against it. */
export async function chainNow(): Promise<number> {
  try {
    const time = await connection.getBlockTime(await connection.getSlot("confirmed"));
    if (time) return time;
  } catch {
    /* fall back to this device's clock */
  }
  return Math.floor(Date.now() / 1000);
}

export const IS_LOCAL = /127\.0\.0\.1|localhost/.test(config.rpcUrl);
const LOW_WATER = 0.03 * LAMPORTS_PER_SOL;
let feeSource: Keypair | null = null;
export function setFeeSource(source: Keypair | null) {
  feeSource = source;
}

export async function ensureFees(name: string) {
  const wallet = walletOf(name);
  if ((await connection.getBalance(wallet)) >= LOW_WATER) return;
  if (IS_LOCAL) {
    const signature = await connection.requestAirdrop(wallet, LAMPORTS_PER_SOL);
    await connection.confirmTransaction(signature, "confirmed");
    return;
  }
  const source = feeSource ?? keypairOf("admin");
  if (source.publicKey.equals(wallet)) return;
  const tx = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: source.publicKey, toPubkey: wallet, lamports: 0.05 * LAMPORTS_PER_SOL }),
  );
  await sendAndConfirmTransaction(connection, tx, [source]);
}

/** Demo keys that sign for each request. */
export function signersOf(name: string, body: any): string[] {
  if (name === "faucet") return ["admin"];
  if (name === "process/submit") return ["reporter"];
  if (name === "process/verify") return ["verifier", "verifier2"];
  if (name === "process/resolve") return ["verifier", "verifier2", "admin"];
  if (name === "process/slash") return ["admin"];
  if (name === "process/init-reserve" || name === "process/release-reserve") return ["issuer"];
  if (name === "process/redeem") return ["issuer", "admin"];
  if (name === "process/retire") return ["admin"];
  if (name === "process/settle") return ["issuer", "admin"];
  if (name === "process/investor") return ["kyc"];
  if (name === "process/force" || name === "process/restrict" || name === "process/finalize") return ["admin"];
  if (name === "process/approve" || name === "process/attest") return ["registrar"];
  if (name === "process/new-asset") return ["issuer"];
  return accounts.some((a) => a.id === body?.account) ? [body.account] : [];
}

export const templateList = templates.map((t, i) => ({ id: i, label: t.label, name: t.name, totalUnits: t.totalUnits }));

/** Names of the filed document kinds, by code. */
export const docKindNames = ["증권신고서", "투자설명서", "기초자산 실사·감정 보고서", "신탁계약서", "운영·절감 계약서"];
export const assetStatusNames = ["심사 대기", "청약", "운용 중", "발행 취소", "상환 완료"];

export type ActionResponse =
  | { ok: true; warn: boolean; text: string; signature: string | null; explorer: string | null }
  | { ok: false; error: string };

/** Runs one named action and answers in the same shape as the HTTP API. */
export async function perform(name: string, body: any): Promise<ActionResponse> {
  const action = actions[name];
  if (!action) return { ok: false, error: "없는 요청입니다." };
  try {
    for (const key of signersOf(name, body)) await ensureFees(key);
    const result = await action(body);
    invalidateActivity();
    return {
      ok: true,
      warn: result.warn ?? false,
      text: result.text,
      signature: result.signature ?? null,
      explorer: result.signature ? explorerUrl("tx", result.signature) : null,
    };
  } catch (err) {
    console.error(`[${name}]`, (err as any)?.message ?? err);
    return { ok: false, error: explain(err) };
  }
}

// ----- carbon reference prices (reference only, never paid out) -----
// SK증권 Global Carbon Market Daily, 2026-11-30: EUA 84.6 EUR/t = 123,476 KRW/t;
// KOC (Korean offset credits from external reduction projects) 29,400 KRW/t.
const carbonPrices = {
  ship: {
    krwPerT: 123_476,
    label: "EU 배출권(EUA) 84.6유로/톤",
    source: "SK증권 Global Carbon Market Daily (2026.11.30), EUA 84.6유로/톤 = 123,476원/톤",
  },
  solar: {
    krwPerT: 29_400,
    label: "국내 외부사업 감축실적(KOC) 29,400원/톤",
    source: "SK증권 Global Carbon Market Daily (2026.11.30), KOC 29,400원/톤",
  },
};

function carbonJson(a: AssetView) {
  const tonnes = a.totalCo2G / 1_000_000;
  const p = a.assetType === 1 ? carbonPrices.ship : carbonPrices.solar;
  return {
    tonnes: Math.round(tonnes * 100) / 100,
    refPriceKrwPerT: p.krwPerT,
    refPriceLabel: p.label,
    source: p.source,
    valueKrw: Math.round(tonnes * p.krwPerT),
    note: "참고 가치이며 배당으로 지급되지 않습니다",
  };
}

type SlashJson = { index: number; period: string; amount: number; deviationBps: number; at: number };
type ReserveJson = {
  bps: number;
  balance: number;
  withheldTotal: number;
  slashedTotal: number;
  releasedTotal: number;
  slashes: SlashJson[];
} | null;

/** How the asset's reported figures held up against verification. */
function trustJson(a: AssetView, reserve: ReserveJson) {
  const decided = a.reports.filter((r) => r.verifiedAt > 0);
  const flagged = decided.filter((r) => r.deviationBps > a.toleranceBps).length;
  const rejected = a.reports.filter((r) => r.status === ReportStatus.Rejected).length;
  const clean = decided.length - flagged;
  const avg = decided.length ? Math.round(decided.reduce((t, r) => t + Math.min(r.deviationBps, 10_000), 0) / decided.length) : 0;
  return {
    reports: a.reports.length,
    decided: decided.length,
    settled: a.reports.filter((r) => r.status === ReportStatus.Settled).length,
    flagged,
    rejected,
    passRate: decided.length ? Math.round((clean / decided.length) * 1000) / 1000 : null,
    avgDeviationBps: avg,
    slashedTotal: reserve?.slashedTotal ?? 0,
  };
}

type ListingJson = { seller: string; sellerLabel: string; units: number; price: number; updatedAt: number };

function assetJson(a: AssetView, supply: number | null, listings: ListingJson[] = [], reserve: ReserveJson = null) {
  const slashByIndex = new Map((reserve?.slashes ?? []).map((s) => [s.index, s]));
  const raw = a.raw;
  return {
    id: a.id,
    address: a.key.toBase58(),
    name: a.name,
    location: a.location,
    assetType: a.assetType,
    metricUnit: a.metricUnit,
    unitPrice: a.unitPrice,
    totalUnits: a.totalUnits,
    unitsSold: a.unitsSold,
    retailCapUnits: num(raw.retailCapUnits),
    toleranceBps: a.toleranceBps,
    open: a.open,
    status: a.status,
    statusName: assetStatusNames[a.status] ?? "",
    offeringStart: a.offeringStart,
    offeringEnd: a.offeringEnd,
    minUnits: a.minUnits,
    approvedAt: a.approvedAt,
    issuedAt: a.issuedAt,
    unitsRequested: a.unitsRequested,
    subscriberCount: a.subscriberCount,
    allocNum: a.allocNum,
    allocDen: a.allocDen,
    escrow: a.escrow,
    raised: a.raised,
    supplyCheckedAt: a.supplyCheckedAt,
    supplyChecks: a.supplyChecks,
    /** Unit tokens in existence, read from the mint, for the supply check. */
    mintSupply: supply,
    docs: a.docs.map((d) => ({
      kind: d.kind,
      name: docKindNames[d.kind] ?? "서류",
      hash: d.hash,
      uri: a.docUri ? `${a.docUri}${d.kind}.json` : null,
    })),
    co2Factor: a.co2Factor,
    totalCo2Kg: Math.round(a.totalCo2G / 1000),
    annualYield: a.annualYield,
    yieldDays: a.yieldDays,
    waiting: a.waiting,
    investorShareBps: raw.investorShareBps,
    splits: (raw.splits as any[]).map((s) => ({ role: s.role, bps: s.bps, name: nameOfWallet(s.recipient) })),
    totalRevenueSettled: num(raw.totalRevenueSettled),
    totalToInvestors: num(raw.totalToInvestors),
    totalMetricVerified: num(raw.totalMetricVerified),
    issuer: nameOfWallet(raw.issuer),
    verifiers: a.verifiers,
    quorum: a.quorum,
    meter: a.meter,
    maturityAt: a.maturityAt,
    redeemedAt: a.redeemedAt,
    redemptionAmount: a.redemptionAmount,
    unitsRetired: a.unitsRetired,
    /** Open sell orders from holders, cheapest first. */
    listings,
    /** Operator performance reserve, or null when the asset has none. */
    reserve,
    trust: trustJson(a, reserve),
    carbon: carbonJson(a),
    unitMint: raw.unitMint.toBase58(),
    docHash: hexOf(raw.docHash),
    explorer: explorerUrl("address", a.key.toBase58()),
    reports: a.reports.map((r) => ({
      index: r.index,
      slashed: slashByIndex.has(r.index),
      slashAmount: slashByIndex.get(r.index)?.amount ?? 0,
      address: r.key.toBase58(),
      start: r.start,
      end: r.end,
      metric: r.metric,
      reference: r.reference,
      deviationBps: r.deviationBps,
      revenue: r.revenue,
      investorAmount: r.investorAmount,
      status: r.status,
      dataUri: r.dataUri,
      evidenceUri: r.evidenceUri,
      submittedAt: r.submittedAt,
      verifiedAt: r.verifiedAt,
      settledAt: r.settledAt,
      attestations: r.attestations,
      meterSigned: r.meterSigned,
      explorer: explorerUrl("address", r.key.toBase58()),
    })),
  };
}

function statusText(record: any): string {
  if (!record) return "승인 기록 없음";
  if (record.status !== InvestorStatus.Approved) return "자격 해제";
  return record.class === InvestorClass.Professional ? "전문투자자" : "일반투자자";
}

// On a public network the activity feed is slow to read (one request per
// transaction), so it is refreshed in the background and the state never waits
// for it; the next poll picks it up.
let activityCache: { at: number; items: Awaited<ReturnType<typeof loadActivity>> } | null = null;
let activityLoading: Promise<void> | null = null;
function activityFor(assets: AssetView[]) {
  if (IS_LOCAL) return loadActivity(assets, 40);
  const stale = !activityCache || Date.now() - activityCache.at > 20_000;
  if (stale && !activityLoading) {
    activityLoading = loadActivity(assets, 20)
      .then((items) => {
        activityCache = { at: Date.now(), items };
      })
      .catch(() => undefined)
      .finally(() => {
        activityLoading = null;
      });
  }
  return Promise.resolve(activityCache?.items ?? []);
}

/** Forces the activity feed to refresh on the next state read (after an action). */
export function invalidateActivity() {
  if (activityCache) activityCache.at = 0;
}

/** Track record per issuer, across all of its assets. */
function issuerSummary(assets: AssetView[], reserves: ReserveJson[], issuerNames: Map<string, string>) {
  const byName = new Map<string, { name: string; assets: number; reports: number; decided: number; clean: number; flagged: number; rejected: number; slashedTotal: number }>();
  assets.forEach((a, i) => {
    const key = (a.raw.issuer as PublicKey).toBase58();
    const name = issuerNames.get(key) || nameOfWallet(a.raw.issuer);
    const t = trustJson(a, reserves[i]);
    const row = byName.get(name) ?? { name, assets: 0, reports: 0, decided: 0, clean: 0, flagged: 0, rejected: 0, slashedTotal: 0 };
    row.assets += 1;
    row.reports += t.reports;
    row.decided += t.decided;
    row.clean += t.decided - t.flagged;
    row.flagged += t.flagged;
    row.rejected += t.rejected;
    row.slashedTotal += t.slashedTotal;
    byName.set(name, row);
  });
  return [...byName.values()].map((r) => ({
    name: r.name,
    assets: r.assets,
    reports: r.reports,
    passRate: r.decided ? Math.round((r.clean / r.decided) * 1000) / 1000 : null,
    flagged: r.flagged,
    rejected: r.rejected,
    slashedTotal: r.slashedTotal,
  }));
}

export async function getState(accountId: string) {
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const assets = await loadAssets();
  const [portfolio, people] = await Promise.all([
    loadPortfolio(account.id, assets),
    // All investor records in one request.
    ((reader.program.account as any).investorRecord.fetchMultiple(accounts.map((a) => pda.investor(walletOf(a.id)))) as Promise<any[]>).then((records) =>
      accounts.map((a, i) => {
        const record = records[i];
        return {
          id: a.id,
          label: a.label,
          hint: a.hint,
          wallet: walletOf(a.id).toBase58(),
          status: statusText(record),
          approved: record?.status === InvestorStatus.Approved,
          professional: record?.class === InvestorClass.Professional,
        };
      }),
    ),
  ]);
  // Token supply of every unit mint in one request (supply sits at byte 36 of a mint).
  let supplies: (number | null)[] = assets.map(() => null);
  try {
    const mints = await connection.getMultipleAccountsInfo(assets.map((asset) => asset.raw.unitMint as PublicKey));
    supplies = mints.map((m) => (m ? Number(m.data.readBigUInt64LE(36)) : null));
  } catch {
    /* shown as unknown */
  }
  // Registered issuer names, one request.
  const issuerKeys = [...new Set(assets.map((x) => (x.raw.issuer as PublicKey).toBase58()))];
  const issuerRecords: any[] = issuerKeys.length
    ? await (reader.program.account as any).issuerRecord.fetchMultiple(issuerKeys.map((k) => pda.issuer(new PublicKey(k))))
    : [];
  const issuerNames = new Map(issuerKeys.map((k, i) => [k, (issuerRecords[i]?.name ?? "").replace(/\s*\(데모\)$/, "")]));
  // Reserves of every asset in one request, slash records of all assets in another.
  const reserveAccounts: any[] = assets.length
    ? await (reader.program.account as any).reserve.fetchMultiple(assets.map((x) => pda.reserve(x.key)))
    : [];
  let slashAccounts: { account: any }[] = [];
  try {
    slashAccounts = await (reader.program.account as any).slashRecord.all();
  } catch {
    slashAccounts = [];
  }
  const reserves: ReserveJson[] = assets.map((asset, i) => {
    const r = reserveAccounts[i];
    if (!r) return null;
    const slashes = slashAccounts
      .filter((s) => s.account.asset.equals(asset.key))
      .map((s) => {
        const index = num(s.account.index);
        const report = asset.reports.find((x) => x.index === index);
        return {
          index,
          period: report ? period(report.start, report.end) : `#${index}`,
          amount: num(s.account.amount),
          deviationBps: s.account.deviationBps,
          at: num(s.account.at),
        };
      })
      .sort((x, y) => y.at - x.at);
    return {
      bps: r.bps,
      balance: num(r.balance),
      withheldTotal: num(r.withheldTotal),
      slashedTotal: num(r.slashedTotal),
      releasedTotal: num(r.releasedTotal),
      slashes,
    };
  });
  const listingsByAsset = await Promise.all(
    assets.map(async (asset) => {
      if (asset.status !== AssetStatus.Issued) return [];
      try {
        return (await reader.fetchListings(asset.key))
          .filter((l) => num(l.account.units) > 0)
          .map((l) => ({
            seller: l.account.seller.toBase58(),
            sellerLabel: nameOfWallet(l.account.seller),
            units: num(l.account.units),
            price: num(l.account.price),
            updatedAt: num(l.account.updatedAt),
          }))
          .sort((x, y) => x.price - y.price);
      } catch {
        return [];
      }
    }),
  );
  // Every demo account's position in every asset, in one request.
  const pairs = assets.flatMap((asset) => accounts.map((a) => ({ asset, a })));
  const positionAccounts: any[] = pairs.length
    ? await (reader.program.account as any).position.fetchMultiple(pairs.map((p) => pda.position(p.asset.key, walletOf(p.a.id))))
    : [];
  const holders = assets.map((asset) => ({
    assetId: asset.id,
    holders: pairs
      .map((p, i) => ({ p, position: positionAccounts[i] }))
      .filter(({ p }) => p.asset.id === asset.id)
      .map(({ p, position }) => ({ id: p.a.id, label: p.a.label, units: num(position?.units) }))
      .filter((h) => h.units > 0),
  }));
  // Last, so a background refresh of the feed never queues ahead of the reads above.
  const activity = await activityFor(assets);
  const mine = portfolio.wallet.toBase58();
  return {
    network: config.cluster === "devnet" ? "솔라나 devnet" : "로컬 테스트 네트워크",
    programId: config.programId,
    account: {
      id: account.id,
      label: account.label,
      hint: account.hint,
      wallet: mine,
      status: statusText(portfolio.record),
    },
    accounts: people,
    portfolio: {
      invested: portfolio.invested,
      claimable: portfolio.claimable,
      claimed: portfolio.claimed,
      balance: portfolio.balance,
      approved: portfolio.record?.status === InvestorStatus.Approved,
      professional: portfolio.record?.class === InvestorClass.Professional,
      pendingSubscriptions: portfolio.pendingSubscriptions,
      subscriptions: portfolio.subscriptions.map((s) => ({
        assetId: s.asset.id,
        requested: s.requested,
        paid: s.paid,
        allocated: s.allocated,
        refunded: s.refunded,
        settled: s.settled,
      })),
      holdings: portfolio.holdings.map((h) => ({
        assetId: h.asset.id,
        units: h.units,
        locked: h.locked,
        listed: h.listed,
        claimable: h.claimable,
        claimed: h.claimed,
      })),
    },
    assets: assets.map((a, i) => assetJson(a, supplies[i], listingsByAsset[i], reserves[i])),
    issuers: issuerSummary(assets, reserves, issuerNames),
    now: await chainNow(),
    holders,
    activity: activity.map((a) => ({
      signature: a.signature,
      time: a.time,
      kind: a.kind,
      actor: a.actor,
      text: a.text,
      assetAddress: a.asset ?? null,
      mine: a.parties.includes(mine),
      amount: a.amount ?? null,
      explorer: explorerUrl("tx", a.signature),
    })),
  };
}

export type Result = { text: string; signature?: string; warn?: boolean };

async function assetById(id: number): Promise<AssetView> {
  const asset = (await loadAssets()).find((a) => a.id === Number(id));
  if (!asset) throw new Error("자산을 찾지 못했습니다.");
  return asset;
}
const reportOf = (asset: AssetView, index: number) => {
  const report = asset.reports.find((r) => r.index === Number(index));
  if (!report) throw new Error("실적 기록을 찾지 못했습니다.");
  return report;
};
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const units = (n: number) => `${Number(n).toLocaleString("ko-KR")}좌`;
const known = (id: string) => {
  if (!accounts.some((a) => a.id === id)) throw new Error("알 수 없는 계정입니다.");
  return id;
};

export /**
 * Charges a caught over-claim to the reserve. Returns null when the asset has
 * no reserve or nothing could be taken, unless `strict`, in which case the
 * program's refusal is passed on.
 */
async function trySlash(asset: AssetView, index: number, strict = false): Promise<{ signature: string; amount: number } | null> {
  const reserve = await reader.fetchReserve(asset.key);
  if (!reserve) {
    if (strict) throw new Error("이 상품에는 운용사 보증금이 없습니다.");
    return null;
  }
  try {
    const signature = await clientFor("admin").slashReserve(asset.key, index);
    const record = await (reader.program.account as any).slashRecord.fetchNullable(pda.slash(asset.key, index));
    return { signature, amount: num(record?.amount) };
  } catch (err) {
    if (strict) throw err;
    return null;
  }
}

const actions: Record<string, (body: any) => Promise<Result>> = {
  // ----- investor -----
  subscribe: async ({ account, assetId, units: n }) => {
    const asset = await assetById(assetId);
    const signature = await clientFor(known(account)).subscribe(asset.key, Number(n));
    return { text: `${units(n)} 청약을 접수했습니다. 청약금은 마감 때까지 보관됩니다`, signature };
  },
  claim: async ({ account, assetId }) => {
    const asset = await assetById(assetId);
    const signature = await clientFor(known(account)).claim(asset.key);
    return { text: "배당을 받았습니다", signature };
  },
  "claim-all": async ({ account }) => {
    const portfolio = await loadPortfolio(known(account));
    let signature: string | undefined;
    let total = 0;
    for (const h of portfolio.holdings) {
      if (h.claimable > 0) {
        signature = await clientFor(account).claim(h.asset.key);
        total += h.claimable;
      }
    }
    if (!signature) throw new Error("받을 배당이 없습니다.");
    return { text: `배당 ${won(total)}을 받았습니다`, signature };
  },
  transfer: async ({ account, assetId, to, units: n }) => {
    const asset = await assetById(assetId);
    const signature = await clientFor(known(account)).transferUnits(asset.key, walletOf(known(to)), Number(n));
    return { text: `${units(n)}를 이전했습니다`, signature };
  },
  "direct-transfer": async ({ account, assetId, to, units: n }) => {
    // Skips the platform on purpose. The token program is expected to refuse it.
    const asset = await assetById(assetId);
    const client = clientFor(known(account));
    const from = walletOf(account);
    const tx = new Transaction().add(
      createTransferCheckedInstruction(
        unitAccount(asset.key, from),
        asset.raw.unitMint as PublicKey,
        unitAccount(asset.key, walletOf(known(to))),
        from,
        Number(n),
        0,
        [],
        TOKEN_2022_PROGRAM_ID,
      ),
    );
    tx.feePayer = from;
    tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
    const signed = await client.provider.wallet.signTransaction(tx);
    const signature = await connection.sendRawTransaction(signed.serialize());
    await connection.confirmTransaction(signature, "confirmed");
    return { text: "직접 전송이 처리됐습니다", signature };
  },
  faucet: async ({ account }) => {
    const signature = await giveTestWon(walletOf(known(account)), 10_000_000);
    return { text: "테스트 원화 1,000만 원이 들어왔습니다", signature };
  },

  // ----- the other participants -----
  "process/submit": async ({ assetId, inflate, tamper }) =>
    submitNextReport(await assetById(assetId), Boolean(inflate), Boolean(tamper)),
  // ----- trading between holders -----
  list: async ({ account, assetId, units: n, price }) => {
    const asset = await assetById(assetId);
    const signature = await clientFor(known(account)).listUnits(asset.key, Number(n), Number(price));
    return { text: `${units(n)}를 1좌 ${won(Number(price))}에 매도 주문했습니다`, signature };
  },
  "cancel-listing": async ({ account, assetId }) => {
    const asset = await assetById(assetId);
    const signature = await clientFor(known(account)).cancelListing(asset.key);
    return { text: "매도 주문을 취소했습니다", signature };
  },
  buy: async ({ account, assetId, seller, units: n, maxPrice }) => {
    const asset = await assetById(assetId);
    const sellerKey = new PublicKey(String(seller));
    const listing = await reader.fetchListing(asset.key, sellerKey);
    if (!listing) throw new Error("매도 주문을 찾지 못했습니다.");
    const price = Number(maxPrice || num(listing.price));
    const signature = await clientFor(known(account)).buyListing(asset.key, sellerKey, Number(n), price);
    return { text: `${units(n)}를 샀습니다. 대금과 수익권이 한 거래에서 함께 오갔습니다`, signature };
  },
  // ----- maturity -----
  "process/redeem": async ({ assetId, amount }) => {
    const asset = await assetById(assetId);
    const finalAmount = Math.max(0, Number(amount || 0));
    if (finalAmount > 0) await giveTestWon(walletOf("issuer"), finalAmount);
    const signature = await clientFor("issuer").redeemAsset(asset.key, finalAmount);
    return { text: `만기 상환을 했습니다. ${won(finalAmount)}이 보유 좌수대로 배분됩니다`, signature };
  },
  "process/retire": async ({ assetId }) => {
    const asset = await assetById(assetId);
    let signature: string | undefined;
    let total = 0;
    for (const p of await reader.fetchPositions(asset.key)) {
      if (num(p.account.units) > 0) {
        signature = await clientFor("admin").retireUnits(asset.key, p.account.investor);
        total += num(p.account.units);
      }
    }
    if (!signature) throw new Error("NothingToRetire");
    return { text: `수익권 ${units(total)}를 소각했습니다. 받을 배당은 그대로 남아 있습니다`, signature };
  },
  "process/verify": async ({ assetId, index }) => {
    const asset = await assetById(assetId);
    const result = await verifyReport(asset, reportOf(asset, index));
    return { ...result, warn: result.text.includes("보류") };
  },
  "process/resolve": async ({ assetId, index, approve }) => {
    const asset = await assetById(assetId);
    let signature = await resolveReport(asset, reportOf(asset, index), Boolean(approve));
    let text = approve ? "기준값으로 고쳐 승인했습니다" : "실적을 반려했습니다";
    // A caught over-claim is charged to the operator's reserve right away.
    const slash = await trySlash(asset, Number(index));
    if (slash) {
      signature = slash.signature;
      text += `. 운용사 보증금에서 ${won(slash.amount)}을 투자자에게 넘겼습니다`;
    }
    return { text, signature };
  },
  "process/init-reserve": async ({ assetId, bps }) => {
    const asset = await assetById(assetId);
    const share = Math.max(0, Math.min(10_000, Number(bps ?? 5_000)));
    const signature = await clientFor("issuer").initReserve(asset.key, share);
    return { text: `운용사 보증금을 열었습니다. 정산 때마다 운용사 몫의 ${share / 100}%를 적립합니다`, signature };
  },
  "process/slash": async ({ assetId, index }) => {
    const asset = await assetById(assetId);
    const slash = await trySlash(asset, Number(index), true);
    return { text: `운용사 보증금에서 ${won(slash!.amount)}을 투자자에게 넘겼습니다`, signature: slash!.signature };
  },
  "process/release-reserve": async ({ assetId }) => {
    const asset = await assetById(assetId);
    const before = await reader.fetchReserve(asset.key);
    const signature = await clientFor("issuer").releaseReserve(asset.key);
    return { text: `남은 운용사 보증금 ${won(num(before?.balance))}을 운용사에 돌려줬습니다`, signature };
  },
  "process/settle": async ({ assetId, index }) => {
    const asset = await assetById(assetId);
    const report = reportOf(asset, index);
    if (report.status !== ReportStatus.Verified) throw new Error("WrongReportStatus");
    const signature = await settleReport(asset, report);
    return { text: `${won(report.revenue)}을 정산했습니다. 투자자 몫이 바로 쌓입니다`, signature };
  },
  "process/investor": async ({ account, approved, professional }) => {
    const signature = await clientFor("kyc").setInvestor(
      walletOf(known(account)),
      approved ? InvestorStatus.Approved : InvestorStatus.Revoked,
      professional ? InvestorClass.Professional : InvestorClass.Retail,
    );
    const label = accounts.find((a) => a.id === account)!.label;
    return { text: `${label}: ${approved ? (professional ? "전문투자자 승인" : "일반투자자 승인") : "자격 해제"}`, signature };
  },
  "process/approve": async ({ assetId }) => {
    const asset = await assetById(assetId);
    const signature = await clientFor("registrar").approveIssuance(asset.key);
    return { text: "발행 심사를 승인했습니다. 청약 기간이 열렸습니다", signature };
  },
  "process/finalize": async ({ assetId }) => {
    // Close the offering, then settle every subscription: allocate and issue, refund the rest.
    let asset = await assetById(assetId);
    let signature: string | undefined;
    if (asset.status === AssetStatus.Offering) signature = await clientFor("admin").finalizeOffering(asset.key);
    asset = await assetById(assetId);
    const pending = (await reader.fetchSubscriptions(asset.key)).filter((s) => !s.account.settled);
    let issued = 0;
    let refunded = 0;
    for (const s of pending) {
      signature = await clientFor("admin").settleSubscription(asset.key, s.account.investor);
      const after = await reader.fetchSubscription(asset.key, s.account.investor);
      issued += num(after?.allocated);
      refunded += num(after?.refunded);
    }
    if (!signature) throw new Error("WrongAssetStatus");
    if (asset.status === AssetStatus.Cancelled) {
      return { text: `최소 모집에 못 미쳐 발행을 취소했습니다. 청약금 ${won(refunded)}을 모두 돌려줬습니다`, signature, warn: true };
    }
    return {
      text: `청약을 마감하고 ${units(issued)}를 발행했습니다${refunded > 0 ? `. 초과 청약금 ${won(refunded)}은 환불했습니다` : ""}`,
      signature,
    };
  },
  "process/attest": async ({ assetId }) => {
    const asset = await assetById(assetId);
    const signature = await clientFor("registrar").attestSupply(asset.key);
    return { text: "토큰 총량과 장부 발행 수량이 일치함을 기록했습니다", signature };
  },
  "process/restrict": async ({ assetId, account, units: n }) => {
    const asset = await assetById(assetId);
    const hash = await sha256Hex(`restriction ${account} ${n}`);
    const signature = await clientFor("admin").setRestriction(asset.key, walletOf(known(account)), Number(n), bytesOfHex(hash));
    return { text: Number(n) > 0 ? `${units(n)}에 처분제한을 등록했습니다` : "처분제한을 해제했습니다", signature };
  },
  "process/force": async ({ assetId, from, to, units: n }) => {
    const asset = await assetById(assetId);
    const hash = await sha256Hex(`forced transfer ${from} ${to} ${n}`);
    const signature = await clientFor("admin").forceTransfer(
      asset.key,
      walletOf(known(from)),
      walletOf(known(to)),
      Number(n),
      bytesOfHex(hash),
    );
    return { text: `${units(n)}를 강제 이전했습니다`, signature };
  },
  "process/new-asset": async ({ template, name, totalUnits, minutes, maturityMinutes }) => {
    const t = templates[Number(template)] ?? templates[0];
    const title = String(name || t.name).slice(0, 30);
    const hash = await sha256Hex(JSON.stringify({ title, location: t.location }));
    const total = Math.max(1, Number(totalUnits || t.totalUnits));
    const docs = await Promise.all(
      t.docs.map(async (kind) => ({ kind, hash: bytesOfHex(await sha256Hex(`${title} ${docKindNames[kind]}`)) })),
    );
    // Offering periods are checked against the cluster clock, which can differ from this device's.
    const now = await chainNow();
    // A short period lets one person watch the whole issuance; otherwise a week.
    const length = Math.max(1, Number(minutes || 3)) * 60;
    // Short demo offerings also mature soon, so redemption can be watched too.
    const maturity = now + length + Math.max(1, Number(maturityMinutes || (length <= 600 ? 10 : 60 * 24 * 365 * 20))) * 60;
    const platform = await reader.fetchPlatform();
    const nextId = num(platform?.assetCount);
    const result = await clientFor("issuer").createAsset(
      {
        assetType: t.assetType,
        name: title,
        location: t.location,
        docHash: bytesOfHex(hash),
        docUri: "",
        docs,
        offeringStart: now - 30,
        offeringEnd: now + length,
        minUnits: Math.max(1, Math.floor(total * 0.6)),
        co2Factor: t.co2Factor,
        unitPrice: 10_000,
        totalUnits: total,
        retailCapUnits: 2_000,
        verifiers: verifierKeys.map((k) => walletOf(k)),
        quorum: 2,
        reporter: walletOf("reporter"),
        meter: meterOf(nextId).publicKey,
        maturityAt: maturity,
        metricUnit: t.metricUnit,
        toleranceBps: t.toleranceBps,
        investorShareBps: t.investorShareBps,
        splits: t.splits.map((s) => ({ recipient: walletOf(s.key), bps: s.bps, role: s.role })),
      },
      payoutMint,
    );
    // Every new asset gets a performance reserve: half of the operator's cut.
    try {
      await clientFor("issuer").initReserve(result.asset, 5_000);
    } catch {
      /* the asset is registered either way */
    }
    return { text: "서류를 등록했습니다. 전자등록기관의 발행 심사를 기다립니다", signature: result.signature };
  },
};

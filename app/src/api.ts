// What the investor app sees and can do, in one place.
// The account server serves this over HTTP for the iPhone app; the web app
// calls it directly in the browser. Both get the same JSON.
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, createTransferCheckedInstruction } from "@solana/spl-token";
import { InvestorClass, InvestorStatus, ReportStatus, unitAccount } from "../../sdk";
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

const num = (v: any) => Number(v?.toString?.() ?? v ?? 0);

// ----- network fees for the demo wallets -----
//
// Every demo wallet pays its own transaction fees and account rent in SOL.
// So a long demo does not stall on an empty wallet, a wallet that runs low is
// topped up: from the faucet on a local node, otherwise from a funding key
// (the server's own key if it has one, else the demo platform key).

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
  if (name === "process/verify" || name === "process/resolve") return ["verifier"];
  if (name === "process/settle") return ["issuer", "admin"];
  if (name === "process/investor") return ["kyc"];
  if (name === "process/force") return ["admin"];
  if (name === "process/new-asset") return ["issuer"];
  return accounts.some((a) => a.id === body?.account) ? [body.account] : [];
}

export const templateList = templates.map((t, i) => ({ id: i, label: t.label, name: t.name, totalUnits: t.totalUnits }));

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

function assetJson(a: AssetView) {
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
    annualYield: a.annualYield,
    yieldDays: a.yieldDays,
    waiting: a.waiting,
    investorShareBps: raw.investorShareBps,
    splits: (raw.splits as any[]).map((s) => ({ role: s.role, bps: s.bps, name: nameOfWallet(s.recipient) })),
    totalRevenueSettled: num(raw.totalRevenueSettled),
    totalToInvestors: num(raw.totalToInvestors),
    totalMetricVerified: num(raw.totalMetricVerified),
    issuer: nameOfWallet(raw.issuer),
    verifier: nameOfWallet(raw.verifier),
    unitMint: raw.unitMint.toBase58(),
    docHash: hexOf(raw.docHash),
    explorer: explorerUrl("address", a.key.toBase58()),
    reports: a.reports.map((r) => ({
      index: r.index,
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
      explorer: explorerUrl("address", r.key.toBase58()),
    })),
  };
}

function statusText(record: any): string {
  if (!record) return "승인 기록 없음";
  if (record.status !== InvestorStatus.Approved) return "자격 해제";
  return record.class === InvestorClass.Professional ? "전문투자자" : "일반투자자";
}

export async function getState(accountId: string) {
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const assets = await loadAssets();
  const [portfolio, activity, people] = await Promise.all([
    loadPortfolio(account.id, assets),
    // The public devnet RPC is rate limited, so read a shorter history there.
    loadActivity(assets, IS_LOCAL ? 40 : 25),
    Promise.all(
      accounts.map(async (a) => {
        const record = await reader.fetchInvestor(walletOf(a.id));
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
  const holders = await Promise.all(
    assets.map(async (asset) => ({
      assetId: asset.id,
      holders: (
        await Promise.all(
          accounts.map(async (a) => {
            const position = await reader.fetchPosition(asset.key, walletOf(a.id));
            return { id: a.id, label: a.label, units: num(position?.units) };
          }),
        )
      ).filter((h) => h.units > 0),
    })),
  );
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
      holdings: portfolio.holdings.map((h) => ({
        assetId: h.asset.id,
        units: h.units,
        claimable: h.claimable,
        claimed: h.claimed,
      })),
    },
    assets: assets.map(assetJson),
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

export const actions: Record<string, (body: any) => Promise<Result>> = {
  // ----- investor -----
  subscribe: async ({ account, assetId, units: n }) => {
    const asset = await assetById(assetId);
    const signature = await clientFor(known(account)).subscribe(asset.key, Number(n));
    return { text: `${units(n)}를 청약했습니다`, signature };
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
  "process/submit": async ({ assetId, inflate }) => submitNextReport(await assetById(assetId), Boolean(inflate)),
  "process/verify": async ({ assetId, index }) => {
    const asset = await assetById(assetId);
    const result = await verifyReport(asset, reportOf(asset, index));
    return { ...result, warn: result.text.includes("보류") };
  },
  "process/resolve": async ({ assetId, index, approve }) => {
    const asset = await assetById(assetId);
    const signature = await resolveReport(asset, reportOf(asset, index), Boolean(approve));
    return { text: approve ? "기준값으로 고쳐 승인했습니다" : "실적을 반려했습니다", signature };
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
  "process/new-asset": async ({ template, name, totalUnits }) => {
    const t = templates[Number(template)] ?? templates[0];
    const title = String(name || t.name).slice(0, 30);
    const hash = await sha256Hex(JSON.stringify({ title, location: t.location }));
    const result = await clientFor("issuer").createAsset(
      {
        assetType: t.assetType,
        name: title,
        location: t.location,
        docHash: bytesOfHex(hash),
        docUri: "",
        unitPrice: 10_000,
        totalUnits: Math.max(1, Number(totalUnits || t.totalUnits)),
        retailCapUnits: 2_000,
        verifier: walletOf("verifier"),
        reporter: walletOf("reporter"),
        metricUnit: t.metricUnit,
        toleranceBps: t.toleranceBps,
        investorShareBps: t.investorShareBps,
        splits: t.splits.map((s) => ({ recipient: walletOf(s.key), bps: s.bps, role: s.role })),
      },
      payoutMint,
    );
    return { text: "자산을 등록했습니다. 바로 청약할 수 있습니다", signature: result.signature };
  },
};

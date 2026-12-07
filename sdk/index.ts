import { AnchorProvider, BN, Program } from "@anchor-lang/core";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import idl from "./pier.json";

export const PROGRAM_ID = new PublicKey((idl as any).address);

export const InvestorStatus = { None: 0, Approved: 1, Revoked: 2 } as const;
export const InvestorClass = { Retail: 0, Professional: 1 } as const;
export const ReportStatus = {
  Submitted: 0,
  Verified: 1,
  Flagged: 2,
  Rejected: 3,
  Settled: 4,
} as const;

/** Issuance stage of an asset. */
export const AssetStatus = { Draft: 0, Offering: 1, Issued: 2, Cancelled: 3 } as const;
/** Kinds of filed documents (only hashes go on chain). */
export const DocKind = {
  RegistrationStatement: 0,
  Prospectus: 1,
  DueDiligence: 2,
  TrustAgreement: 3,
  OperatingAgreement: 4,
} as const;

/** Asset type codes. On-chain rules are shared; the code picks the off-chain verification adapter. */
export const AssetType = { RooftopSolar: 0, ShipEnergySaving: 1, WarehouseStock: 2 } as const;
/** Unit of the reported metric. */
export const MetricUnit = { WattHour: 0, FuelKilogram: 1, Count: 2 } as const;

export type SplitInput = { recipient: PublicKey; bps: number; role: number };
export type DocumentInput = { kind: number; hash: number[] };

export type CreateAssetInput = {
  assetType: number;
  name: string;
  location: string;
  docHash: number[];
  docUri: string;
  docs: DocumentInput[];
  /** Unix seconds. */
  offeringStart: number;
  offeringEnd: number;
  minUnits: bigint | number;
  unitPrice: bigint | number;
  totalUnits: bigint | number;
  retailCapUnits: bigint | number;
  verifier: PublicKey;
  reporter: PublicKey;
  metricUnit: number;
  toleranceBps: number;
  investorShareBps: number;
  splits: SplitInput[];
  /** Grams of CO2 avoided per 1,000 metric units. */
  co2Factor: bigint | number;
};

export type SubmitReportInput = {
  periodStart: number;
  periodEnd: number;
  metric: bigint | number;
  revenue: bigint | number;
  dataHash: number[];
  dataUri: string;
};

type SignerWallet = {
  publicKey: PublicKey;
  signTransaction<T extends Transaction | VersionedTransaction>(tx: T): Promise<T>;
  signAllTransactions<T extends Transaction | VersionedTransaction>(txs: T[]): Promise<T[]>;
};

const u64 = (n: bigint | number) => new BN(n.toString());
const le8 = (n: bigint | number) => u64(n).toArrayLike(Buffer, "le", 8);
const text = (s: string) => Buffer.from(s);

export const pda = {
  platform: () => PublicKey.findProgramAddressSync([text("platform")], PROGRAM_ID)[0],
  issuer: (wallet: PublicKey) =>
    PublicKey.findProgramAddressSync([text("issuer"), wallet.toBuffer()], PROGRAM_ID)[0],
  investor: (wallet: PublicKey) =>
    PublicKey.findProgramAddressSync([text("investor"), wallet.toBuffer()], PROGRAM_ID)[0],
  asset: (id: bigint | number) =>
    PublicKey.findProgramAddressSync([text("asset"), le8(id)], PROGRAM_ID)[0],
  unitMint: (asset: PublicKey) =>
    PublicKey.findProgramAddressSync([text("unit_mint"), asset.toBuffer()], PROGRAM_ID)[0],
  payoutVault: (asset: PublicKey) =>
    PublicKey.findProgramAddressSync([text("payout_vault"), asset.toBuffer()], PROGRAM_ID)[0],
  raiseVault: (asset: PublicKey) =>
    PublicKey.findProgramAddressSync([text("raise_vault"), asset.toBuffer()], PROGRAM_ID)[0],
  position: (asset: PublicKey, wallet: PublicKey) =>
    PublicKey.findProgramAddressSync(
      [text("position"), asset.toBuffer(), wallet.toBuffer()],
      PROGRAM_ID,
    )[0],
  subscription: (asset: PublicKey, wallet: PublicKey) =>
    PublicKey.findProgramAddressSync(
      [text("subscription"), asset.toBuffer(), wallet.toBuffer()],
      PROGRAM_ID,
    )[0],
  report: (asset: PublicKey, index: bigint | number) =>
    PublicKey.findProgramAddressSync(
      [text("report"), asset.toBuffer(), le8(index)],
      PROGRAM_ID,
    )[0],
};

/** The holder's unit token account (Token-2022 associated account). */
export function unitAccount(asset: PublicKey, wallet: PublicKey): PublicKey {
  return getAssociatedTokenAddressSync(pda.unitMint(asset), wallet, true, TOKEN_2022_PROGRAM_ID);
}

export function keypairWallet(keypair: Keypair): SignerWallet {
  const sign = <T extends Transaction | VersionedTransaction>(tx: T): T => {
    if (tx instanceof VersionedTransaction) tx.sign([keypair]);
    else tx.partialSign(keypair);
    return tx;
  };
  return {
    publicKey: keypair.publicKey,
    signTransaction: async (tx) => sign(tx),
    signAllTransactions: async (txs) => txs.map(sign),
  };
}

const moreCompute = (units: number) => [ComputeBudgetProgram.setComputeUnitLimit({ units })];

export class PierClient {
  readonly program: Program<any>;
  readonly provider: AnchorProvider;
  private payoutProgramCache = new Map<string, PublicKey>();

  constructor(connection: Connection, wallet: SignerWallet) {
    this.provider = new AnchorProvider(connection, wallet as any, {
      commitment: "confirmed",
      preflightCommitment: "confirmed",
    });
    this.program = new Program(idl as any, this.provider);
  }

  static fromKeypair(connection: Connection, keypair: Keypair): PierClient {
    return new PierClient(connection, keypairWallet(keypair));
  }

  /** Account fetchers, loosely typed because the IDL is loaded as plain JSON. */
  private get accounts(): any {
    return this.program.account;
  }

  get wallet(): PublicKey {
    return this.provider.wallet.publicKey;
  }

  get connection(): Connection {
    return this.provider.connection;
  }

  /** Token program that owns a mint (classic SPL Token or Token-2022). */
  async tokenProgramOf(mint: PublicKey): Promise<PublicKey> {
    const key = mint.toBase58();
    const cached = this.payoutProgramCache.get(key);
    if (cached) return cached;
    const info = await this.connection.getAccountInfo(mint);
    if (!info) throw new Error(`Mint not found: ${key}`);
    this.payoutProgramCache.set(key, info.owner);
    return info.owner;
  }

  async payoutAccount(payoutMint: PublicKey, owner: PublicKey): Promise<PublicKey> {
    const program = await this.tokenProgramOf(payoutMint);
    return getAssociatedTokenAddressSync(payoutMint, owner, true, program);
  }

  // ----- platform, issuers, investors -----

  initPlatform(kycAuthority: PublicKey, registrar: PublicKey): Promise<string> {
    return this.program.methods
      .initPlatform(kycAuthority, registrar)
      .accountsPartial({
        admin: this.wallet,
        platform: pda.platform(),
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  setIssuer(wallet: PublicKey, approved: boolean, name: string): Promise<string> {
    return this.program.methods
      .setIssuer(wallet, approved, name)
      .accountsPartial({
        admin: this.wallet,
        platform: pda.platform(),
        issuerRecord: pda.issuer(wallet),
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  setInvestor(wallet: PublicKey, status: number, investorClass: number): Promise<string> {
    return this.program.methods
      .setInvestor(wallet, status, investorClass)
      .accountsPartial({
        kycAuthority: this.wallet,
        platform: pda.platform(),
        investorRecord: pda.investor(wallet),
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  // ----- assets -----

  async createAsset(
    input: CreateAssetInput,
    payoutMint: PublicKey,
  ): Promise<{ signature: string; asset: PublicKey; id: bigint }> {
    const platform = await this.accounts.platform.fetch(pda.platform());
    const id = BigInt(platform.assetCount.toString());
    const asset = pda.asset(id);
    const signature = await this.program.methods
      .createAsset({
        assetType: input.assetType,
        name: input.name,
        location: input.location,
        docHash: input.docHash,
        docUri: input.docUri,
        docs: input.docs,
        offeringStart: new BN(input.offeringStart),
        offeringEnd: new BN(input.offeringEnd),
        minUnits: u64(input.minUnits),
        unitPrice: u64(input.unitPrice),
        totalUnits: u64(input.totalUnits),
        retailCapUnits: u64(input.retailCapUnits),
        verifier: input.verifier,
        reporter: input.reporter,
        metricUnit: input.metricUnit,
        toleranceBps: input.toleranceBps,
        investorShareBps: input.investorShareBps,
        splits: input.splits,
        co2Factor: u64(input.co2Factor),
      })
      .accountsPartial({
        issuer: this.wallet,
        platform: pda.platform(),
        issuerRecord: pda.issuer(this.wallet),
        asset,
        unitMint: pda.unitMint(asset),
        payoutMint,
        payoutVault: pda.payoutVault(asset),
        raiseVault: pda.raiseVault(asset),
        token2022Program: TOKEN_2022_PROGRAM_ID,
        payoutTokenProgram: await this.tokenProgramOf(payoutMint),
        systemProgram: SystemProgram.programId,
      })
      .preInstructions(moreCompute(400_000))
      .rpc();
    return { signature, asset, id };
  }

  /** Registrar: approves the filing and opens the offering period. */
  approveIssuance(asset: PublicKey): Promise<string> {
    return this.program.methods
      .approveIssuance()
      .accountsPartial({ registrar: this.wallet, platform: pda.platform(), asset })
      .rpc();
  }

  /** Investor: subscribes during the offering period. Money waits in escrow until the close. */
  async subscribe(asset: PublicKey, units: bigint | number): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .subscribe(u64(units))
      .accountsPartial({
        investor: this.wallet,
        investorRecord: pda.investor(this.wallet),
        asset,
        subscription: pda.subscription(asset, this.wallet),
        payoutMint: a.payoutMint,
        investorPayout: await this.payoutAccount(a.payoutMint, this.wallet),
        raiseVault: a.raiseVault,
        payoutTokenProgram: await this.tokenProgramOf(a.payoutMint),
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  /** Anyone: closes an offering whose period has ended (issue or cancel). */
  finalizeOffering(asset: PublicKey): Promise<string> {
    return this.program.methods
      .finalizeOffering()
      .accountsPartial({ caller: this.wallet, asset })
      .rpc();
  }

  /** Anyone: issues one subscriber's allocated units and refunds the rest. */
  async settleSubscription(asset: PublicKey, investor: PublicKey): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .settleSubscription()
      .accountsPartial({
        caller: this.wallet,
        investor,
        investorRecord: pda.investor(investor),
        asset,
        subscription: pda.subscription(asset, investor),
        unitMint: a.unitMint,
        investorUnits: unitAccount(asset, investor),
        position: pda.position(asset, investor),
        payoutMint: a.payoutMint,
        investorPayout: await this.payoutAccount(a.payoutMint, investor),
        raiseVault: a.raiseVault,
        token2022Program: TOKEN_2022_PROGRAM_ID,
        payoutTokenProgram: await this.tokenProgramOf(a.payoutMint),
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .preInstructions(moreCompute(400_000))
      .rpc();
  }

  /** Registrar: checks token supply against the register and records the check. */
  async attestSupply(asset: PublicKey): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .attestSupply()
      .accountsPartial({ registrar: this.wallet, platform: pda.platform(), asset, unitMint: a.unitMint })
      .rpc();
  }

  /** Platform admin: records a disposal restriction (pledge, attachment) on a holding. */
  setRestriction(asset: PublicKey, investor: PublicKey, lockedUnits: bigint | number, reasonHash: number[]): Promise<string> {
    return this.program.methods
      .setRestriction(u64(lockedUnits), reasonHash)
      .accountsPartial({
        admin: this.wallet,
        platform: pda.platform(),
        asset,
        position: pda.position(asset, investor),
      })
      .rpc();
  }

  async withdrawRaise(asset: PublicKey, amount: bigint | number): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .withdrawRaise(u64(amount))
      .accountsPartial({
        issuer: this.wallet,
        asset,
        payoutMint: a.payoutMint,
        raiseVault: a.raiseVault,
        issuerPayout: await this.payoutAccount(a.payoutMint, this.wallet),
        payoutTokenProgram: await this.tokenProgramOf(a.payoutMint),
      })
      .rpc();
  }

  async transferUnits(asset: PublicKey, to: PublicKey, units: bigint | number): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .transferUnits(u64(units))
      .accountsPartial({
        from: this.wallet,
        to,
        fromRecord: pda.investor(this.wallet),
        toRecord: pda.investor(to),
        asset,
        unitMint: a.unitMint,
        fromUnits: unitAccount(asset, this.wallet),
        toUnits: unitAccount(asset, to),
        fromPosition: pda.position(asset, this.wallet),
        toPosition: pda.position(asset, to),
        token2022Program: TOKEN_2022_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .preInstructions(moreCompute(400_000))
      .rpc();
  }

  async forceTransfer(
    asset: PublicKey,
    from: PublicKey,
    to: PublicKey,
    units: bigint | number,
    reasonHash: number[],
  ): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .forceTransfer(u64(units), reasonHash)
      .accountsPartial({
        admin: this.wallet,
        platform: pda.platform(),
        from,
        to,
        toRecord: pda.investor(to),
        asset,
        unitMint: a.unitMint,
        fromUnits: unitAccount(asset, from),
        toUnits: unitAccount(asset, to),
        fromPosition: pda.position(asset, from),
        toPosition: pda.position(asset, to),
        token2022Program: TOKEN_2022_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .preInstructions(moreCompute(400_000))
      .rpc();
  }

  // ----- reports -----

  async submitReport(
    asset: PublicKey,
    input: SubmitReportInput,
  ): Promise<{ signature: string; report: PublicKey; index: bigint }> {
    const a = await this.accounts.asset.fetch(asset);
    const index = BigInt(a.reportCount.toString());
    const report = pda.report(asset, index);
    const signature = await this.program.methods
      .submitReport({
        periodStart: new BN(input.periodStart),
        periodEnd: new BN(input.periodEnd),
        metric: u64(input.metric),
        revenue: u64(input.revenue),
        dataHash: input.dataHash,
        dataUri: input.dataUri,
      })
      .accountsPartial({
        reporter: this.wallet,
        asset,
        report,
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    return { signature, report, index };
  }

  verifyReport(
    asset: PublicKey,
    index: bigint | number,
    reference: bigint | number,
    evidenceHash: number[],
    evidenceUri: string,
  ): Promise<string> {
    return this.program.methods
      .verifyReport(u64(reference), evidenceHash, evidenceUri)
      .accountsPartial({ verifier: this.wallet, asset, report: pda.report(asset, index) })
      .rpc();
  }

  resolveReport(
    asset: PublicKey,
    index: bigint | number,
    approve: boolean,
    adjustedMetric: bigint | number,
    adjustedRevenue: bigint | number,
    evidenceHash: number[],
  ): Promise<string> {
    return this.program.methods
      .resolveReport(approve, u64(adjustedMetric), u64(adjustedRevenue), evidenceHash)
      .accountsPartial({ verifier: this.wallet, asset, report: pda.report(asset, index) })
      .rpc();
  }

  async settleReport(asset: PublicKey, index: bigint | number): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    const splitAccounts = await Promise.all(
      (a.splits as SplitInput[]).map(async (split) => ({
        pubkey: await this.payoutAccount(a.payoutMint, split.recipient),
        isSigner: false,
        isWritable: true,
      })),
    );
    return this.program.methods
      .settleReport()
      .accountsPartial({
        issuer: this.wallet,
        asset,
        report: pda.report(asset, index),
        payoutMint: a.payoutMint,
        payerPayout: await this.payoutAccount(a.payoutMint, this.wallet),
        payoutVault: a.payoutVault,
        payoutTokenProgram: await this.tokenProgramOf(a.payoutMint),
      })
      .remainingAccounts(splitAccounts)
      .preInstructions(moreCompute(300_000))
      .rpc();
  }

  async claim(asset: PublicKey): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .claim()
      .accountsPartial({
        investor: this.wallet,
        asset,
        position: pda.position(asset, this.wallet),
        payoutMint: a.payoutMint,
        payoutVault: a.payoutVault,
        investorPayout: await this.payoutAccount(a.payoutMint, this.wallet),
        payoutTokenProgram: await this.tokenProgramOf(a.payoutMint),
      })
      .rpc();
  }

  // ----- reads -----

  fetchPlatform() {
    return this.accounts.platform.fetchNullable(pda.platform());
  }

  fetchAsset(asset: PublicKey) {
    return this.accounts.asset.fetch(asset);
  }

  async fetchAssets(): Promise<{ publicKey: PublicKey; account: any }[]> {
    const all = await this.accounts.asset.all();
    return all.sort((x: any, y: any) => Number(x.account.id) - Number(y.account.id));
  }

  async fetchReports(asset: PublicKey): Promise<{ publicKey: PublicKey; account: any }[]> {
    const a = await this.accounts.asset.fetch(asset);
    const count = Number(a.reportCount);
    const keys = Array.from({ length: count }, (_, i) => pda.report(asset, i));
    const accounts = await this.accounts.report.fetchMultiple(keys);
    return keys
      .map((publicKey, i) => ({ publicKey, account: accounts[i] }))
      .filter((r) => r.account);
  }

  fetchPosition(asset: PublicKey, wallet: PublicKey) {
    return this.accounts.position.fetchNullable(pda.position(asset, wallet));
  }

  fetchSubscription(asset: PublicKey, wallet: PublicKey) {
    return this.accounts.subscription.fetchNullable(pda.subscription(asset, wallet));
  }

  async fetchSubscriptions(asset: PublicKey): Promise<{ publicKey: PublicKey; account: any }[]> {
    return this.accounts.subscription.all([{ memcmp: { offset: 8, bytes: asset.toBase58() } }]);
  }

  fetchInvestor(wallet: PublicKey) {
    return this.accounts.investorRecord.fetchNullable(pda.investor(wallet));
  }

  fetchIssuer(wallet: PublicKey) {
    return this.accounts.issuerRecord.fetchNullable(pda.issuer(wallet));
  }

  /** What a holder could claim right now: stored pending plus what accrued since. */
  async claimable(asset: PublicKey, wallet: PublicKey): Promise<bigint> {
    const [a, p] = await Promise.all([this.fetchAsset(asset), this.fetchPosition(asset, wallet)]);
    if (!p) return 0n;
    const precision = 1_000_000_000_000n;
    const accumulated = (BigInt(p.units.toString()) * BigInt(a.accPerUnit.toString())) / precision;
    return BigInt(p.pending.toString()) + accumulated - BigInt(p.rewardDebt.toString());
  }
}

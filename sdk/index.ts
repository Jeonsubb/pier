import { AnchorProvider, BN, Program } from "@anchor-lang/core";
import {
  ComputeBudgetProgram,
  Connection,
  Ed25519Program,
  SYSVAR_INSTRUCTIONS_PUBKEY,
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
export const AssetStatus = { Draft: 0, Offering: 1, Issued: 2, Cancelled: 3, Redeemed: 4 } as const;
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
  /** One to three independent verifiers; `quorum` of them must attest each report. */
  verifiers: PublicKey[];
  quorum: number;
  reporter: PublicKey;
  /** Device key of the asset's meter; every report must carry its signature. */
  meter: PublicKey;
  /** Unix seconds after which the issuer may redeem the asset. */
  maturityAt: number;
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

/** The bytes a meter signs for one period. Must match the program's meter_message. */
export function meterMessage(
  asset: PublicKey,
  periodStart: number,
  periodEnd: number,
  metric: bigint | number,
  dataHash: number[],
): Uint8Array {
  const out = Buffer.alloc(13 + 32 + 8 + 8 + 8 + 32);
  let o = out.write("pier-meter-v1", 0, "ascii");
  asset.toBuffer().copy(out, o);
  o += 32;
  out.writeBigInt64LE(BigInt(periodStart), o);
  o += 8;
  out.writeBigInt64LE(BigInt(periodEnd), o);
  o += 8;
  out.writeBigUInt64LE(BigInt(metric), o);
  o += 8;
  Buffer.from(dataHash).copy(out, o);
  return new Uint8Array(out);
}

/** A meter's signature check over one report, to go right before submitReport. */
export function meterSignatureInstruction(meter: Keypair, message: Uint8Array) {
  return Ed25519Program.createInstructionWithPrivateKey({ privateKey: meter.secretKey, message });
}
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
  reserve: (asset: PublicKey) => PublicKey.findProgramAddressSync([text("reserve"), asset.toBuffer()], PROGRAM_ID)[0],
  reserveVault: (asset: PublicKey) =>
    PublicKey.findProgramAddressSync([text("reserve_vault"), asset.toBuffer()], PROGRAM_ID)[0],
  slash: (asset: PublicKey, index: bigint | number) =>
    PublicKey.findProgramAddressSync([text("slash"), asset.toBuffer(), le8(index)], PROGRAM_ID)[0],
  listing: (asset: PublicKey, seller: PublicKey) =>
    PublicKey.findProgramAddressSync([text("listing"), asset.toBuffer(), seller.toBuffer()], PROGRAM_ID)[0],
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
        verifiers: input.verifiers,
        quorum: input.quorum,
        reporter: input.reporter,
        meter: input.meter,
        maturityAt: new BN(input.maturityAt),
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

  /**
   * Submits one period. `meter` signs the reported figures; the program refuses
   * a report without that signature or with figures that differ from what was
   * signed. `signedMetric` lets a demo show a value changed after signing.
   */
  async submitReport(
    asset: PublicKey,
    input: SubmitReportInput,
    meter: Keypair | null,
    options: { signedMetric?: bigint | number } = {},
  ): Promise<{ signature: string; report: PublicKey; index: bigint }> {
    const a = await this.accounts.asset.fetch(asset);
    const index = BigInt(a.reportCount.toString());
    const report = pda.report(asset, index);
    const pre = meter
      ? [
          meterSignatureInstruction(
            meter,
            meterMessage(asset, input.periodStart, input.periodEnd, options.signedMetric ?? input.metric, input.dataHash),
          ),
        ]
      : [];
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
        instructions: SYSVAR_INSTRUCTIONS_PUBKEY,
        systemProgram: SystemProgram.programId,
      })
      .preInstructions(pre)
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

  /** Closes a flagged report. Other verifiers co-sign to meet the quorum. */
  resolveReport(
    asset: PublicKey,
    index: bigint | number,
    approve: boolean,
    adjustedMetric: bigint | number,
    adjustedRevenue: bigint | number,
    evidenceHash: number[],
    coSigners: Keypair[] = [],
  ): Promise<string> {
    return this.program.methods
      .resolveReport(approve, u64(adjustedMetric), u64(adjustedRevenue), evidenceHash)
      .accountsPartial({ verifier: this.wallet, asset, report: pda.report(asset, index) })
      .remainingAccounts(coSigners.map((k) => ({ pubkey: k.publicKey, isSigner: true, isWritable: false })))
      .signers(coSigners)
      .rpc();
  }

  // ----- operator performance reserve -----

  /** Issuer: opens the reserve; `bps` of the operator's cut is withheld at each settlement. */
  async initReserve(asset: PublicKey, bps: number): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .initReserve(bps)
      .accountsPartial({
        issuer: this.wallet,
        asset,
        reserve: pda.reserve(asset),
        payoutMint: a.payoutMint,
        reserveVault: pda.reserveVault(asset),
        payoutTokenProgram: await this.tokenProgramOf(a.payoutMint),
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  /** Anyone: charges a caught over-claim to the reserve, crediting the unit holders. */
  async slashReserve(asset: PublicKey, index: bigint | number): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .slashReserve(u64(index))
      .accountsPartial({
        caller: this.wallet,
        asset,
        report: pda.report(asset, index),
        reserve: pda.reserve(asset),
        reserveVault: pda.reserveVault(asset),
        payoutVault: a.payoutVault,
        payoutMint: a.payoutMint,
        slashRecord: pda.slash(asset, index),
        payoutTokenProgram: await this.tokenProgramOf(a.payoutMint),
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  /** Issuer: after redemption, takes back what is left in the reserve. */
  async releaseReserve(asset: PublicKey): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .releaseReserve()
      .accountsPartial({
        issuer: this.wallet,
        asset,
        reserve: pda.reserve(asset),
        reserveVault: pda.reserveVault(asset),
        payoutMint: a.payoutMint,
        issuerPayout: await this.payoutAccount(a.payoutMint, this.wallet),
        payoutTokenProgram: await this.tokenProgramOf(a.payoutMint),
      })
      .rpc();
  }

  fetchReserve(asset: PublicKey) {
    return this.accounts.reserve.fetchNullable(pda.reserve(asset));
  }

  async fetchSlashes(asset: PublicKey): Promise<{ publicKey: PublicKey; account: any }[]> {
    return this.accounts.slashRecord.all([{ memcmp: { offset: 8, bytes: asset.toBase58() } }]);
  }

  // ----- trading between approved holders -----

  listUnits(asset: PublicKey, units: bigint | number, price: bigint | number): Promise<string> {
    return this.program.methods
      .listUnits(u64(units), u64(price))
      .accountsPartial({
        seller: this.wallet,
        sellerRecord: pda.investor(this.wallet),
        asset,
        position: pda.position(asset, this.wallet),
        listing: pda.listing(asset, this.wallet),
        systemProgram: SystemProgram.programId,
      })
      .rpc();
  }

  cancelListing(asset: PublicKey): Promise<string> {
    return this.program.methods
      .cancelListing()
      .accountsPartial({
        seller: this.wallet,
        asset,
        position: pda.position(asset, this.wallet),
        listing: pda.listing(asset, this.wallet),
      })
      .rpc();
  }

  /** Buys from a listing: payment and units move in one instruction. */
  async buyListing(asset: PublicKey, seller: PublicKey, units: bigint | number, maxPrice: bigint | number): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .buyListing(u64(units), u64(maxPrice))
      .accountsPartial({
        buyer: this.wallet,
        seller,
        buyerRecord: pda.investor(this.wallet),
        sellerRecord: pda.investor(seller),
        asset,
        listing: pda.listing(asset, seller),
        unitMint: a.unitMint,
        sellerUnits: unitAccount(asset, seller),
        buyerUnits: unitAccount(asset, this.wallet),
        sellerPosition: pda.position(asset, seller),
        buyerPosition: pda.position(asset, this.wallet),
        payoutMint: a.payoutMint,
        buyerPayout: await this.payoutAccount(a.payoutMint, this.wallet),
        sellerPayout: await this.payoutAccount(a.payoutMint, seller),
        token2022Program: TOKEN_2022_PROGRAM_ID,
        payoutTokenProgram: await this.tokenProgramOf(a.payoutMint),
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .preInstructions(moreCompute(400_000))
      .rpc();
  }

  // ----- maturity -----

  async redeemAsset(asset: PublicKey, finalAmount: bigint | number): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .redeemAsset(u64(finalAmount))
      .accountsPartial({
        issuer: this.wallet,
        asset,
        payoutMint: a.payoutMint,
        payerPayout: await this.payoutAccount(a.payoutMint, this.wallet),
        payoutVault: a.payoutVault,
        payoutTokenProgram: await this.tokenProgramOf(a.payoutMint),
      })
      .rpc();
  }

  async retireUnits(asset: PublicKey, holder: PublicKey): Promise<string> {
    const a = await this.accounts.asset.fetch(asset);
    return this.program.methods
      .retireUnits()
      .accountsPartial({
        caller: this.wallet,
        holder,
        asset,
        unitMint: a.unitMint,
        holderUnits: unitAccount(asset, holder),
        position: pda.position(asset, holder),
        token2022Program: TOKEN_2022_PROGRAM_ID,
      })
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
    // With a performance reserve, part of the operator's cut goes into it.
    const reserve = await this.fetchReserve(asset);
    if (reserve) {
      splitAccounts.push(
        { pubkey: pda.reserve(asset), isSigner: false, isWritable: true },
        { pubkey: reserve.vault, isSigner: false, isWritable: true },
      );
    }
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

  fetchListing(asset: PublicKey, seller: PublicKey) {
    return this.accounts.listing.fetchNullable(pda.listing(asset, seller));
  }

  async fetchListings(asset: PublicKey): Promise<{ publicKey: PublicKey; account: any }[]> {
    return this.accounts.listing.all([{ memcmp: { offset: 8, bytes: asset.toBase58() } }]);
  }

  async fetchPositions(asset: PublicKey): Promise<{ publicKey: PublicKey; account: any }[]> {
    return this.accounts.position.all([{ memcmp: { offset: 8, bytes: asset.toBase58() } }]);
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

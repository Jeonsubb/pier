// End-to-end check against a local validator.
// Covers: registry, filing and review, subscription period with escrow, allocation and
// refunds, cancellation, supply attestation, holder restrictions, report verification,
// settlement, payout and CO2 accounting.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  createMint,
  createTransferCheckedInstruction,
  getAccount,
  getMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
} from "@solana/spl-token";
import { Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  AssetStatus,
  AssetType,
  CreateAssetInput,
  DocKind,
  InvestorClass,
  InvestorStatus,
  MetricUnit,
  PierClient,
  ReportStatus,
  pda,
  unitAccount,
} from "../sdk";

const RPC_URL = process.env.RPC_URL ?? "http://127.0.0.1:8899";
const connection = new Connection(RPC_URL, "confirmed");
const sha256 = (s: string) => Array.from(createHash("sha256").update(s).digest());

let passed = 0;
const ok = (label: string) => {
  passed += 1;
  console.log(`  ok  ${label}`);
};

async function fund(keypair: Keypair, sol = 5) {
  const sig = await connection.requestAirdrop(keypair.publicKey, sol * LAMPORTS_PER_SOL);
  await connection.confirmTransaction(sig, "confirmed");
}

async function expectFailure(label: string, run: () => Promise<unknown>, contains?: string) {
  try {
    await run();
  } catch (err: any) {
    const message = `${err?.error?.errorCode?.code ?? ""} ${err?.message ?? err} ${(err?.logs ?? []).join(" ")}`;
    if (contains) assert.ok(message.includes(contains), `${label}: expected "${contains}" in: ${message}`);
    if (process.env.SHOW_ERRORS) console.log("     ", message.slice(0, 300));
    ok(`${label} is refused${contains ? ` (${contains})` : ""}`);
    return;
  }
  assert.fail(`${label}: expected a failure, but it went through`);
}

async function main() {
  const admin = Keypair.generate();
  const kyc = Keypair.generate();
  const registrar = Keypair.generate();
  const issuer = Keypair.generate();
  const operator = Keypair.generate();
  const verifier = Keypair.generate();
  const verifier2 = Keypair.generate();
  const verifier3 = Keypair.generate();
  const reporter = Keypair.generate();
  const meter = Keypair.generate(); // the device key of the asset's meter
  const erin = Keypair.generate(); // retail, buys on the secondary market
  const alice = Keypair.generate(); // retail
  const bob = Keypair.generate(); // retail
  const carol = Keypair.generate(); // professional
  const dave = Keypair.generate(); // retail, revoked before the close
  const mallory = Keypair.generate(); // never approved

  console.log("funding wallets");
  await Promise.all(
    [admin, kyc, registrar, issuer, operator, verifier, verifier2, verifier3, reporter, alice, bob, carol, dave, erin, mallory].map((k) => fund(k)),
  );

  const as = (k: Keypair) => PierClient.fromKeypair(connection, k);
  const balance = async (mint: PublicKey, owner: PublicKey) => {
    const ata = await getOrCreateAssociatedTokenAccount(connection, admin, mint, owner, true);
    return (await getAccount(connection, ata.address)).amount;
  };
  const chainNow = async () => (await connection.getBlockTime(await connection.getSlot("confirmed"))) ?? 0;
  const waitUntil = async (ts: number) => {
    while ((await chainNow()) < ts) await new Promise((r) => setTimeout(r, 1000));
  };

  // Payout token: a test won-pegged token with 0 decimals to keep the numbers readable.
  const payoutMint = await createMint(connection, admin, admin.publicKey, null, 0);
  for (const k of [issuer, operator, alice, bob, carol, dave, erin, mallory]) {
    const ata = await getOrCreateAssociatedTokenAccount(connection, admin, payoutMint, k.publicKey);
    await mintTo(connection, admin, payoutMint, ata.address, admin, 100_000_000);
  }

  const start = await chainNow();
  const end = start + 25;
  const maturity = end + 100;
  const filing = [
    { kind: DocKind.RegistrationStatement, hash: sha256("registration statement") },
    { kind: DocKind.Prospectus, hash: sha256("prospectus") },
    { kind: DocKind.DueDiligence, hash: sha256("site survey and appraisal") },
  ];
  const args = (over: Partial<CreateAssetInput> = {}): CreateAssetInput => ({
    assetType: AssetType.RooftopSolar,
    name: "미음산단 A동 지붕 태양광",
    location: "부산 강서구 미음산단",
    docHash: sha256("asset documents"),
    docUri: "https://example.org/asset-0.json",
    docs: filing,
    offeringStart: start - 5,
    offeringEnd: end,
    minUnits: 600,
    unitPrice: 10_000,
    totalUnits: 1_000,
    retailCapUnits: 300,
    verifiers: [verifier.publicKey, verifier2.publicKey, verifier3.publicKey],
    quorum: 2,
    reporter: reporter.publicKey,
    meter: meter.publicKey,
    maturityAt: maturity,
    metricUnit: MetricUnit.WattHour,
    toleranceBps: 500,
    investorShareBps: 8_000,
    splits: [{ recipient: operator.publicKey, bps: 2_000, role: 0 }],
    co2Factor: 459, // g CO2 per kWh of grid power displaced
    ...over,
  });

  console.log("platform");
  await as(admin).initPlatform(kyc.publicKey, registrar.publicKey);
  await expectFailure(
    "registering an asset before issuer approval",
    () => as(issuer).createAsset(args({ name: "x" }), payoutMint),
    "AccountNotInitialized",
  );
  await as(admin).setIssuer(issuer.publicKey, true, "테스트 운용사");
  await expectFailure(
    "approving an investor without the KYC key",
    () => as(admin).setInvestor(alice.publicKey, InvestorStatus.Approved, InvestorClass.Retail),
    "Unauthorized",
  );
  for (const k of [alice, bob, dave, erin]) await as(kyc).setInvestor(k.publicKey, InvestorStatus.Approved, InvestorClass.Retail);
  await as(kyc).setInvestor(carol.publicKey, InvestorStatus.Approved, InvestorClass.Professional);
  ok("platform, issuer and investor registry set up");

  console.log("filing and review");
  await expectFailure(
    "shares that do not add up to 100%",
    () => as(issuer).createAsset(args({ investorShareBps: 8_000, splits: [{ recipient: operator.publicKey, bps: 1_000, role: 0 }] }), payoutMint),
    "SplitsMustSumToWhole",
  );
  await expectFailure("a minimum above the total", () => as(issuer).createAsset(args({ minUnits: 1_001 }), payoutMint), "InvalidArgument");
  await expectFailure("a quorum larger than the verifier set", () => as(issuer).createAsset(args({ quorum: 4 }), payoutMint), "InvalidArgument");
  await expectFailure("a maturity before the offering ends", () => as(issuer).createAsset(args({ maturityAt: end - 1 }), payoutMint), "InvalidArgument");
  const { asset, id } = await as(issuer).createAsset(args(), payoutMint);
  // Two more offerings that close at the same time: one misses its minimum, one loses a subscriber.
  const { asset: thin } = await as(issuer).createAsset(args({ name: "모집 미달 상품", minUnits: 500 }), payoutMint);
  const { asset: small } = await as(issuer).createAsset(args({ name: "소형 상품", totalUnits: 100, minUnits: 10, retailCapUnits: 100 }), payoutMint);
  const { asset: unfiled } = await as(issuer).createAsset(args({ name: "서류 없음", docs: [] }), payoutMint);
  assert.equal(id, 0n);
  const created = await as(issuer).fetchAsset(asset);
  assert.equal(created.status, AssetStatus.Draft);
  assert.equal(created.docs.length, 3);
  assert.equal(created.unitMint.toBase58(), pda.unitMint(asset).toBase58());
  assert.equal((await connection.getAccountInfo(created.unitMint))?.owner.toBase58(), TOKEN_2022_PROGRAM_ID.toBase58());
  ok("asset filed with document hashes and a Token-2022 unit mint, waiting for review");

  await expectFailure("subscribing before the registrar's review", () => as(alice).subscribe(asset, 10), "OfferingClosed");
  await expectFailure("approving an issuance without the registrar key", () => as(issuer).approveIssuance(asset), "Unauthorized");
  await expectFailure("approving an issuance with no documents filed", () => as(registrar).approveIssuance(unfiled), "MissingDocuments");
  for (const a of [asset, thin, small]) await as(registrar).approveIssuance(a);
  assert.equal((await as(issuer).fetchAsset(asset)).status, AssetStatus.Offering);
  ok("the registrar's approval opens the subscription period");

  console.log("subscription period");
  await as(alice).subscribe(asset, 200);
  await as(alice).subscribe(asset, 100);
  await as(bob).subscribe(asset, 300);
  await as(carol).subscribe(asset, 900); // over the retail limit, allowed for a professional
  await expectFailure("a retail subscriber going over the per-person limit", () => as(alice).subscribe(asset, 1), "RetailCapExceeded");
  await expectFailure("an unapproved wallet subscribing", () => as(mallory).subscribe(asset, 10), "AccountNotInitialized");
  await as(alice).subscribe(thin, 100);
  await as(alice).subscribe(small, 50);
  await as(dave).subscribe(small, 50);
  let a0 = await as(issuer).fetchAsset(asset);
  assert.equal(a0.unitsRequested.toString(), "1500");
  assert.equal(a0.subscriberCount, 3);
  assert.equal(a0.escrow.toString(), "15000000");
  assert.equal((await getMint(connection, created.unitMint, "confirmed", TOKEN_2022_PROGRAM_ID)).supply, 0n);
  assert.equal(await balance(payoutMint, alice.publicKey), 100_000_000n - 3_000_000n - 1_000_000n - 500_000n);
  ok("subscriptions wait in escrow; nothing is issued before the close");

  await expectFailure("closing the offering before the period ends", () => as(carol).finalizeOffering(asset), "OfferingNotEnded");
  await expectFailure("settling a subscription before the close", () => as(carol).settleSubscription(asset, alice.publicKey), "WrongAssetStatus");
  await as(kyc).setInvestor(dave.publicKey, InvestorStatus.Revoked, InvestorClass.Retail);
  await waitUntil(end + 1);
  await expectFailure("subscribing after the period ended", () => as(bob).subscribe(asset, 1), "NotInOfferingWindow");

  console.log("close, allocation, issuance");
  // Anyone can run the close and the settlements; here an outsider does it.
  for (const a of [asset, thin, small]) await as(mallory).finalizeOffering(a);
  a0 = await as(issuer).fetchAsset(asset);
  assert.equal(a0.status, AssetStatus.Issued);
  assert.equal(a0.allocNum.toString(), "1000");
  assert.equal(a0.allocDen.toString(), "1500");
  const before = await Promise.all([alice, bob, carol].map((k) => balance(payoutMint, k.publicKey)));
  for (const k of [alice, bob, carol]) await as(mallory).settleSubscription(asset, k.publicKey);
  const after = await Promise.all([alice, bob, carol].map((k) => balance(payoutMint, k.publicKey)));
  assert.deepEqual(after.map((x, i) => x - before[i]), [1_000_000n, 1_000_000n, 3_000_000n]);
  const units = async (k: Keypair, a = asset) => (await as(k).fetchPosition(a, k.publicKey))?.units.toString() ?? "0";
  assert.deepEqual([await units(alice), await units(bob), await units(carol)], ["200", "200", "600"]);
  const aliceUnits = await getAccount(connection, unitAccount(asset, alice.publicKey), "confirmed", TOKEN_2022_PROGRAM_ID);
  assert.equal(aliceUnits.amount, 200n);
  assert.equal(aliceUnits.isFrozen, true);
  a0 = await as(issuer).fetchAsset(asset);
  assert.equal(a0.unitsSold.toString(), "1000");
  assert.equal(a0.escrow.toString(), "0");
  assert.equal(a0.raised.toString(), "10000000");
  ok("oversubscribed 1,500 for 1,000: allocated 2/3 each, the excess refunded, units issued frozen");
  await expectFailure("settling the same subscription twice", () => as(mallory).settleSubscription(asset, alice.publicKey), "AlreadySettled");

  const thinAsset = await as(issuer).fetchAsset(thin);
  assert.equal(thinAsset.status, AssetStatus.Cancelled);
  const aliceBeforeRefund = await balance(payoutMint, alice.publicKey);
  await as(mallory).settleSubscription(thin, alice.publicKey);
  assert.equal((await balance(payoutMint, alice.publicKey)) - aliceBeforeRefund, 1_000_000n);
  assert.equal(await units(alice, thin), "0");
  await expectFailure("the issuer taking money from a cancelled offering", () => as(issuer).withdrawRaise(thin, 1), "WrongAssetStatus");
  await expectFailure("reporting on an asset that was never issued", () =>
    as(reporter).submitReport(thin, { periodStart: start - 86_400, periodEnd: start - 1, metric: 1, revenue: 1, dataHash: sha256("t"), dataUri: "" }, meter),
    "WrongAssetStatus");
  ok("an offering below its minimum is cancelled and every subscriber is refunded in full");

  const daveBefore = await balance(payoutMint, dave.publicKey);
  await as(mallory).settleSubscription(small, dave.publicKey);
  await as(mallory).settleSubscription(small, alice.publicKey);
  assert.equal((await balance(payoutMint, dave.publicKey)) - daveBefore, 500_000n);
  assert.equal(await units(dave, small), "0");
  assert.equal(await units(alice, small), "50");
  ok("a subscriber who lost approval before the close gets a full refund, not units");

  await expectFailure("a supply check without the registrar key", () => as(admin).attestSupply(asset), "Unauthorized");
  await as(registrar).attestSupply(asset);
  assert.equal((await as(issuer).fetchAsset(asset)).supplyChecks, 1);
  ok("the registrar attests that token supply matches the issued units");
  await expectFailure("redeeming before maturity", () => as(issuer).redeemAsset(asset, 1), "NotMatured");

  await expectFailure("moving units outside the program", async () => {
    const tx = new Transaction().add(
      createTransferCheckedInstruction(
        unitAccount(asset, alice.publicKey),
        created.unitMint,
        unitAccount(asset, bob.publicKey),
        alice.publicKey,
        10,
        0,
        [],
        TOKEN_2022_PROGRAM_ID,
      ),
    );
    await sendAndConfirmTransaction(connection, tx, [alice]);
  }, "frozen");

  console.log("report 0: within tolerance");
  const now = await chainNow();
  const day = 86_400;
  const base = now - 10 * day; // three finished days, well in the past
  await expectFailure(
    "a report from a key that is not the data source",
    () =>
      as(issuer).submitReport(asset, {
        periodStart: base,
        periodEnd: base + day,
        metric: 1_000,
        revenue: 1_000_000,
        dataHash: sha256("r0"),
        dataUri: "",
      }, meter),
    "Unauthorized",
  );
  await expectFailure(
    "a report for a period that has not ended",
    () =>
      as(reporter).submitReport(asset, {
        periodStart: now,
        periodEnd: now + day,
        metric: 1_000,
        revenue: 1_000_000,
        dataHash: sha256("future"),
        dataUri: "",
      }, meter),
    "PeriodNotOver",
  );
  const r0 = { periodStart: base, periodEnd: base + day, metric: 1_000, revenue: 1_000_000, dataHash: sha256("r0"), dataUri: "https://example.org/r0.csv" };
  await expectFailure("a report with no meter signature", () => as(reporter).submitReport(asset, r0, null), "MeterSignatureMissing");
  await expectFailure("a report signed by a key that is not the asset's meter", () => as(reporter).submitReport(asset, r0, Keypair.generate()), "MeterSignatureMismatch");
  await expectFailure("a report whose figure was changed after the meter signed", () => as(reporter).submitReport(asset, { ...r0, metric: 1_400 }, meter, { signedMetric: 1_000 }), "MeterSignatureMismatch");
  await as(reporter).submitReport(asset, r0, meter);
  assert.equal((await as(issuer).fetchReports(asset))[0].account.meterSigned, true);
  ok("only figures signed by the asset's own meter get on chain");
  await expectFailure(
    "reporting the same period twice",
    () =>
      as(reporter).submitReport(asset, {
        periodStart: base,
        periodEnd: base + day,
        metric: 1_000,
        revenue: 1_000_000,
        dataHash: sha256("r0-again"),
        dataUri: "",
      }, meter),
    "PeriodOverlaps",
  );
  await expectFailure("settling before verification", () => as(issuer).settleReport(asset, 0), "WrongReportStatus");
  await expectFailure("an attestation from a key outside the verifier set", () => as(issuer).verifyReport(asset, 0, 1_020, sha256("x"), ""), "NotAVerifier");
  await as(verifier).verifyReport(asset, 0, 1_020, sha256("e0"), "https://example.org/e0.json");
  let reports = await as(issuer).fetchReports(asset);
  assert.equal(reports[0].account.status, ReportStatus.Submitted);
  await expectFailure("the same verifier attesting twice", () => as(verifier).verifyReport(asset, 0, 1_020, sha256("e0"), ""), "AlreadyAttested");
  await expectFailure("settling with one of two attestations", () => as(issuer).settleReport(asset, 0), "WrongReportStatus");
  await as(verifier2).verifyReport(asset, 0, 1_020, sha256("e0b"), "https://example.org/e0b.json");
  reports = await as(issuer).fetchReports(asset);
  ok("one verifier is not enough; the second attestation completes the quorum");
  assert.equal(reports[0].account.status, ReportStatus.Verified);
  assert.equal(reports[0].account.deviationBps, 196);
  const operatorBefore = await balance(payoutMint, operator.publicKey);
  await as(issuer).settleReport(asset, 0);
  assert.equal((await balance(payoutMint, operator.publicKey)) - operatorBefore, 200_000n);
  // 800,000 over 1,000 units = 800 per unit.
  assert.equal(await as(alice).claimable(asset, alice.publicKey), 160_000n);
  assert.equal(await as(bob).claimable(asset, bob.publicKey), 160_000n);
  assert.equal(await as(carol).claimable(asset, carol.publicKey), 480_000n);
  ok("verified report settles: 20% to the operator, 80% credited to units pro rata");
  await expectFailure("settling the same report twice", () => as(issuer).settleReport(asset, 0), "WrongReportStatus");

  const aliceBefore = await balance(payoutMint, alice.publicKey);
  await as(alice).claim(asset);
  assert.equal((await balance(payoutMint, alice.publicKey)) - aliceBefore, 160_000n);
  await expectFailure("claiming with nothing credited", () => as(alice).claim(asset), "NothingToClaim");
  ok("holder claims the credited payout once");

  console.log("transfer between approved holders");
  await as(alice).transferUnits(asset, bob.publicKey, 100);
  assert.equal(await units(alice), "100");
  assert.equal(await units(bob), "300");
  // Bob keeps what he earned before the transfer, and gains nothing retroactively.
  assert.equal(await as(bob).claimable(asset, bob.publicKey), 160_000n);
  await expectFailure("transferring to an unapproved wallet", () => as(alice).transferUnits(asset, mallory.publicKey, 10), "AccountNotInitialized");
  await expectFailure("a transfer that breaks the retail cap", () => as(alice).transferUnits(asset, bob.publicKey, 1), "RetailCapExceeded");
  ok("units move only through the program, with payout history kept straight");

  console.log("disposal restriction");
  await expectFailure("a restriction set by someone other than the platform admin", () => as(issuer).setRestriction(asset, bob.publicKey, 50, sha256("pledge")), "Unauthorized");
  await as(admin).setRestriction(asset, bob.publicKey, 50, sha256("pledge to a lender"));
  await expectFailure("transferring restricted units", () => as(bob).transferUnits(asset, carol.publicKey, 260), "UnitsLocked");
  await as(bob).transferUnits(asset, carol.publicKey, 250);
  assert.equal(await units(bob), "50");
  assert.equal(await units(carol), "850");
  ok("restricted units stay put; the rest can move");

  console.log("report 1: outside tolerance");
  await as(reporter).submitReport(asset, {
    periodStart: base + day,
    periodEnd: base + 2 * day,
    metric: 1_500,
    revenue: 1_500_000,
    dataHash: sha256("r1"),
    dataUri: "https://example.org/r1.csv",
  }, meter);
  await as(verifier).verifyReport(asset, 1, 1_000, sha256("e1"), "https://example.org/e1.json");
  await as(verifier3).verifyReport(asset, 1, 1_000, sha256("e1c"), "https://example.org/e1c.json");
  reports = await as(issuer).fetchReports(asset);
  assert.equal(reports[1].account.status, ReportStatus.Flagged);
  assert.equal(reports[1].account.deviationBps, 5_000);
  await expectFailure("settling a flagged report", () => as(issuer).settleReport(asset, 1), "WrongReportStatus");
  await expectFailure(
    "resolving a report without the verifier key",
    () => as(issuer).resolveReport(asset, 1, true, 1_000, 1_000_000, sha256("n1")),
    "NotAVerifier",
  );
  await expectFailure("a correction signed by one verifier alone", () => as(verifier).resolveReport(asset, 1, true, 1_000, 1_000_000, sha256("n1")), "QuorumNotMet");
  await as(verifier).resolveReport(asset, 1, true, 1_000, 1_000_000, sha256("n1"), [verifier2]);
  await as(issuer).settleReport(asset, 1);
  // 800 per unit again. Alice 100, Bob 50, Carol 850.
  assert.equal(await as(alice).claimable(asset, alice.publicKey), 80_000n);
  assert.equal(await as(bob).claimable(asset, bob.publicKey), 200_000n);
  assert.equal(await as(carol).claimable(asset, carol.publicKey), 1_160_000n);
  // Two settled periods of 1,000 Wh at 459 g per kWh.
  assert.equal((await as(issuer).fetchAsset(asset)).totalCo2G.toString(), "918");
  ok("flagged report is blocked until the verifier corrects it; CO2 counts only settled output");

  console.log("report 2: rejected");
  await as(reporter).submitReport(asset, {
    periodStart: base + 2 * day,
    periodEnd: base + 3 * day,
    metric: 9_000,
    revenue: 9_000_000,
    dataHash: sha256("r2"),
    dataUri: "",
  }, meter);
  await as(verifier).verifyReport(asset, 2, 1_000, sha256("e2"), "");
  await as(verifier2).verifyReport(asset, 2, 1_000, sha256("e2b"), "");
  await as(verifier3).resolveReport(asset, 2, false, 0, 0, sha256("n2"), [verifier]);
  await expectFailure("settling a rejected report", () => as(issuer).settleReport(asset, 2), "WrongReportStatus");
  ok("rejected report never pays out");
  // Rejecting the latest report frees its period for a corrected one.
  await as(reporter).submitReport(asset, {
    periodStart: base + 2 * day,
    periodEnd: base + 3 * day,
    metric: 1_010,
    revenue: 1_000_000,
    dataHash: sha256("r2-corrected"),
    dataUri: "",
  }, meter);
  await as(verifier).verifyReport(asset, 3, 1_000, sha256("e3"), "");
  await as(verifier2).verifyReport(asset, 3, 1_010, sha256("e3b"), "");
  reports = await as(issuer).fetchReports(asset);
  assert.equal(reports[3].account.status, ReportStatus.Verified);
  ok("a corrected report can replace the rejected one for the same period");

  console.log("forced transfer");
  await expectFailure(
    "a forced transfer by someone other than the platform admin",
    () => as(issuer).forceTransfer(asset, bob.publicKey, carol.publicKey, 50, sha256("court order")),
    "Unauthorized",
  );
  // A court order can move restricted units; the restriction shrinks with the holding.
  await as(admin).forceTransfer(asset, bob.publicKey, carol.publicKey, 50, sha256("court order"));
  const bobPosition = (await as(bob).fetchPosition(asset, bob.publicKey))!;
  assert.equal(bobPosition.units.toString(), "0");
  assert.equal(bobPosition.locked.toString(), "0");
  assert.equal(await units(carol), "900");
  assert.equal(await as(bob).claimable(asset, bob.publicKey), 200_000n);
  assert.equal(await as(carol).claimable(asset, carol.publicKey), 1_160_000n);
  ok("platform admin can move units on a recorded legal ground");

  console.log("after issuance and revocation");
  await expectFailure("subscribing after issuance", () => as(carol).subscribe(asset, 1), "OfferingClosed");
  await as(kyc).setInvestor(alice.publicKey, InvestorStatus.Revoked, InvestorClass.Retail);
  await expectFailure("a revoked holder transferring", () => as(alice).transferUnits(asset, carol.publicKey, 10), "InvestorNotApproved");
  await as(alice).claim(asset); // a revoked holder can still collect what is already theirs
  ok("revoked holder is frozen in place but keeps what was earned");

  console.log("accounting");
  await as(bob).claim(asset);
  await as(carol).claim(asset);
  const finalAsset = await as(issuer).fetchAsset(asset);
  const vault = (await getAccount(connection, finalAsset.payoutVault)).amount;
  const claimed = await Promise.all(
    [alice, bob, carol].map(async (k) => BigInt((await as(k).fetchPosition(asset, k.publicKey))!.claimed.toString())),
  );
  const totalClaimed = claimed.reduce((a, b) => a + b, 0n);
  assert.equal(BigInt(finalAsset.totalToInvestors.toString()), 1_600_000n);
  assert.equal(totalClaimed + vault, 1_600_000n);
  assert.equal(finalAsset.unitsSold.toString(), "1000");
  ok(`credited ${finalAsset.totalToInvestors} = claimed ${totalClaimed} + left in vault ${vault}`);

  const issuerBefore = await balance(payoutMint, issuer.publicKey);
  await as(issuer).withdrawRaise(asset, 10_000_000);
  assert.equal((await balance(payoutMint, issuer.publicKey)) - issuerBefore, 10_000_000n);
  await expectFailure("withdrawing more than was raised", () => as(issuer).withdrawRaise(asset, 1), "InvalidArgument");
  await as(registrar).attestSupply(asset);
  ok("issuer takes exactly the money for issued units; supply still matches after transfers");

  console.log("operator performance reserve");
  // On the small asset (Alice holds all 50 issued units): half of the operator's
  // 20% cut is withheld at each settlement; caught over-claims go to holders.
  await expectFailure("a reserve opened by someone other than the issuer", () => as(carol).initReserve(small, 5_000), "Unauthorized");
  await as(issuer).initReserve(small, 5_000);
  const rday = 86_400;
  const rbase = (await chainNow()) - 20 * rday;
  const submitOn = (i: number, metric: number, revenue: number, tag: string) =>
    as(reporter).submitReport(small, { periodStart: rbase + i * rday, periodEnd: rbase + (i + 1) * rday, metric, revenue, dataHash: sha256(tag), dataUri: "" }, meter);
  const attest = async (index: number, reference: number) => {
    await as(verifier).verifyReport(small, index, reference, sha256("ra" + index), "");
    await as(verifier2).verifyReport(small, index, reference, sha256("rb" + index), "");
  };
  const operatorWon = await balance(payoutMint, operator.publicKey);
  await submitOn(0, 1_000, 1_000_000, "A");
  await attest(0, 1_000);
  await as(issuer).settleReport(small, 0);
  assert.equal((await balance(payoutMint, operator.publicKey)) - operatorWon, 100_000n);
  let reserve = await as(issuer).fetchReserve(small);
  assert.equal(reserve.balance.toString(), "100000");
  assert.equal(await as(alice).claimable(small, alice.publicKey), 800_000n);
  ok("settlement withholds half of the operator's cut into the reserve; holders get their full share");

  await expectFailure("charging a clean report to the reserve", () => as(mallory).slashReserve(small, 0), "NotSlashable");
  // B: inflated by half, rejected by two verifiers.
  await submitOn(1, 1_500, 1_500_000, "B");
  await attest(1, 1_000);
  await as(verifier).resolveReport(small, 1, false, 0, 0, sha256("reject B"), [verifier2]);
  await as(mallory).slashReserve(small, 1);
  reserve = await as(issuer).fetchReserve(small);
  assert.equal(reserve.balance.toString(), "0");
  assert.equal(reserve.slashedTotal.toString(), "100000");
  assert.equal(await as(alice).claimable(small, alice.publicKey), 900_000n);
  ok("a rejected over-claim moves the reserve to the holders, capped by what the reserve holds");
  await expectFailure("charging the same report twice", () => as(mallory).slashReserve(small, 1));

  // C: the same period, inflated again, corrected by two verifiers, settled, then charged.
  await submitOn(1, 1_500, 1_500_000, "C");
  await attest(2, 1_000);
  await as(verifier).resolveReport(small, 2, true, 1_000, 1_000_000, sha256("correct C"), [verifier2]);
  await as(issuer).settleReport(small, 2);
  await as(mallory).slashReserve(small, 2);
  assert.equal(await as(alice).claimable(small, alice.publicKey), 1_800_000n);
  reserve = await as(issuer).fetchReserve(small);
  assert.equal(reserve.slashedTotal.toString(), "200000");
  ok("a corrected over-claim is charged too: the operator pays for the over-tolerance report");

  await submitOn(2, 1_000, 1_000_000, "D");
  await attest(3, 1_010);
  await as(issuer).settleReport(small, 3);
  assert.equal(await as(alice).claimable(small, alice.publicKey), 2_600_000n);
  await expectFailure("releasing the reserve before redemption", () => as(issuer).releaseReserve(small), "WrongAssetStatus");

  console.log("trading between holders");
  // Carol (900) lists 300 at 12,000. Erin buys; payment and units move together.
  await as(carol).listUnits(asset, 300, 12_000);
  await expectFailure("listing more than the free units", () => as(carol).listUnits(asset, 601, 12_000), "NotEnoughUnits");
  await expectFailure("moving listed units by plain transfer", () => as(carol).transferUnits(asset, bob.publicKey, 650), "UnitsListed");
  await expectFailure("an unapproved wallet buying", () => as(mallory).buyListing(asset, carol.publicKey, 10, 12_000), "AccountNotInitialized");
  await expectFailure("buying above the buyer's price limit", () => as(erin).buyListing(asset, carol.publicKey, 10, 11_000), "PriceTooHigh");
  // Anchor refuses the same account as both sides before the program's own SelfTrade check.
  await expectFailure("a seller buying their own listing", () => as(carol).buyListing(asset, carol.publicKey, 10, 12_000), "ConstraintDuplicateMutableAccount");
  await expectFailure("buying more than is listed", () => as(erin).buyListing(asset, carol.publicKey, 301, 12_000), "NotEnoughUnits");
  const carolWon = await balance(payoutMint, carol.publicKey);
  const erinWon = await balance(payoutMint, erin.publicKey);
  await as(erin).buyListing(asset, carol.publicKey, 200, 12_000);
  assert.equal((await balance(payoutMint, carol.publicKey)) - carolWon, 2_400_000n);
  assert.equal(erinWon - (await balance(payoutMint, erin.publicKey)), 2_400_000n);
  assert.equal(await units(carol), "700");
  assert.equal(await units(erin), "200");
  const erinTokens = await getAccount(connection, unitAccount(asset, erin.publicKey), "confirmed", TOKEN_2022_PROGRAM_ID);
  assert.equal(erinTokens.amount, 200n);
  assert.equal(erinTokens.isFrozen, true);
  assert.equal((await as(carol).fetchListing(asset, carol.publicKey)).units.toString(), "100");
  await as(carol).cancelListing(asset);
  assert.equal((await as(carol).fetchPosition(asset, carol.publicKey))!.listed.toString(), "0");
  await as(registrar).attestSupply(asset);
  ok("a trade moves payment and units in one instruction; listed units stay put until cancelled");

  console.log("maturity");
  await waitUntil(maturity + 1);
  await expectFailure("a redemption by someone other than the issuer", () => as(carol).redeemAsset(asset, 1), "Unauthorized");
  await mintTo(connection, admin, payoutMint, (await getOrCreateAssociatedTokenAccount(connection, admin, payoutMint, issuer.publicKey)).address, admin, 5_000_000);
  await as(issuer).redeemAsset(asset, 5_000_000); // residual value, 5,000 per unit over 1,000 units
  assert.equal((await as(issuer).fetchAsset(asset)).status, AssetStatus.Redeemed);
  assert.equal(await as(carol).claimable(asset, carol.publicKey), 3_500_000n);
  assert.equal(await as(erin).claimable(asset, erin.publicKey), 1_000_000n);
  await expectFailure("a transfer after redemption", () => as(carol).transferUnits(asset, erin.publicKey, 1), "WrongAssetStatus");
  await expectFailure("a listing after redemption", () => as(carol).listUnits(asset, 1, 1), "WrongAssetStatus");
  await expectFailure("a report after redemption", () => as(reporter).submitReport(asset, { periodStart: base + 4 * day, periodEnd: base + 5 * day, metric: 1, revenue: 1, dataHash: sha256("late"), dataUri: "" }, meter), "WrongAssetStatus");
  await as(mallory).retireUnits(asset, carol.publicKey);
  assert.equal((await getMint(connection, created.unitMint, "confirmed", TOKEN_2022_PROGRAM_ID)).supply, 300n);
  await expectFailure("retiring the same holding twice", () => as(mallory).retireUnits(asset, carol.publicKey), "NothingToRetire");
  await as(registrar).attestSupply(asset);
  const carolBefore = await balance(payoutMint, carol.publicKey);
  await as(carol).claim(asset);
  assert.equal((await balance(payoutMint, carol.publicKey)) - carolBefore, 3_500_000n);
  ok("at maturity the final amount is credited pro rata, units are burned, and what was earned stays claimable");

  await as(issuer).redeemAsset(small, 0);
  const issuerBeforeRelease = await balance(payoutMint, issuer.publicKey);
  await as(issuer).releaseReserve(small);
  assert.equal((await balance(payoutMint, issuer.publicKey)) - issuerBeforeRelease, 100_000n);
  reserve = await as(issuer).fetchReserve(small);
  assert.equal(reserve.balance.toString(), "0");
  assert.equal(reserve.releasedTotal.toString(), "100000");
  ok("after redemption the issuer takes back what is left in the reserve");

  console.log(`\nall ${passed} checks passed`);
}

main().catch((err) => {
  console.error("\nFAILED:", err?.message ?? err);
  if (err?.logs) console.error(err.logs.join("\n"));
  process.exit(1);
});

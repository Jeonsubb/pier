// End-to-end check against a local validator.
// Covers: registry, issuance, holder restrictions, report verification, settlement, payout.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  createMint,
  createTransferCheckedInstruction,
  getAccount,
  getOrCreateAssociatedTokenAccount,
  mintTo,
} from "@solana/spl-token";
import { Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import {
  AssetType,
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
    ok(`${label} is refused${contains ? ` (${contains})` : ""}`);
    return;
  }
  assert.fail(`${label}: expected a failure, but it went through`);
}

async function main() {
  const admin = Keypair.generate();
  const kyc = Keypair.generate();
  const issuer = Keypair.generate();
  const operator = Keypair.generate();
  const verifier = Keypair.generate();
  const reporter = Keypair.generate();
  const alice = Keypair.generate(); // retail
  const bob = Keypair.generate(); // retail
  const carol = Keypair.generate(); // professional
  const mallory = Keypair.generate(); // never approved

  console.log("funding wallets");
  await Promise.all(
    [admin, kyc, issuer, operator, verifier, reporter, alice, bob, carol, mallory].map((k) => fund(k)),
  );

  const as = (k: Keypair) => PierClient.fromKeypair(connection, k);
  const balance = async (mint: PublicKey, owner: PublicKey) => {
    const ata = await getOrCreateAssociatedTokenAccount(connection, admin, mint, owner, true);
    return (await getAccount(connection, ata.address)).amount;
  };

  // Payout token: a test won-pegged token with 0 decimals to keep the numbers readable.
  const payoutMint = await createMint(connection, admin, admin.publicKey, null, 0);
  for (const k of [issuer, operator, alice, bob, carol, mallory]) {
    const ata = await getOrCreateAssociatedTokenAccount(connection, admin, payoutMint, k.publicKey);
    await mintTo(connection, admin, payoutMint, ata.address, admin, 100_000_000);
  }

  console.log("platform");
  await as(admin).initPlatform(kyc.publicKey);
  await expectFailure(
    "registering an asset before issuer approval",
    () =>
      as(issuer).createAsset(
        {
          assetType: AssetType.RooftopSolar,
          name: "x",
          location: "x",
          docHash: sha256("x"),
          docUri: "",
          unitPrice: 1,
          totalUnits: 1,
          retailCapUnits: 0,
          verifier: verifier.publicKey,
          reporter: reporter.publicKey,
          metricUnit: MetricUnit.WattHour,
          toleranceBps: 0,
          investorShareBps: 10_000,
          splits: [],
        },
        payoutMint,
      ),
    "AccountNotInitialized",
  );
  await as(admin).setIssuer(issuer.publicKey, true, "테스트 운용사");
  await expectFailure(
    "approving an investor without the KYC key",
    () => as(admin).setInvestor(alice.publicKey, InvestorStatus.Approved, InvestorClass.Retail),
    "Unauthorized",
  );
  await as(kyc).setInvestor(alice.publicKey, InvestorStatus.Approved, InvestorClass.Retail);
  await as(kyc).setInvestor(bob.publicKey, InvestorStatus.Approved, InvestorClass.Retail);
  await as(kyc).setInvestor(carol.publicKey, InvestorStatus.Approved, InvestorClass.Professional);
  ok("platform, issuer and investor registry set up");

  console.log("asset");
  await expectFailure(
    "shares that do not add up to 100%",
    () =>
      as(issuer).createAsset(
        {
          assetType: AssetType.RooftopSolar,
          name: "bad",
          location: "bad",
          docHash: sha256("bad"),
          docUri: "",
          unitPrice: 10_000,
          totalUnits: 1_000,
          retailCapUnits: 300,
          verifier: verifier.publicKey,
          reporter: reporter.publicKey,
          metricUnit: MetricUnit.WattHour,
          toleranceBps: 500,
          investorShareBps: 8_000,
          splits: [{ recipient: operator.publicKey, bps: 1_000, role: 0 }],
        },
        payoutMint,
      ),
    "SplitsMustSumToWhole",
  );
  const { asset, id } = await as(issuer).createAsset(
    {
      assetType: AssetType.RooftopSolar,
      name: "미음산단 A동 지붕 태양광",
      location: "부산 강서구 미음산단",
      docHash: sha256("asset documents"),
      docUri: "https://example.org/asset-0.json",
      unitPrice: 10_000,
      totalUnits: 1_000,
      retailCapUnits: 300,
      verifier: verifier.publicKey,
      reporter: reporter.publicKey,
      metricUnit: MetricUnit.WattHour,
      toleranceBps: 500,
      investorShareBps: 8_000,
      splits: [{ recipient: operator.publicKey, bps: 2_000, role: 0 }],
    },
    payoutMint,
  );
  assert.equal(id, 0n);
  const created = await as(issuer).fetchAsset(asset);
  assert.equal(created.name, "미음산단 A동 지붕 태양광");
  assert.equal(created.unitMint.toBase58(), pda.unitMint(asset).toBase58());
  const mintInfo = await connection.getAccountInfo(created.unitMint);
  assert.equal(mintInfo?.owner.toBase58(), TOKEN_2022_PROGRAM_ID.toBase58());
  ok("asset registered with a Token-2022 unit mint");

  console.log("subscription");
  await as(alice).subscribe(asset, 300);
  await as(bob).subscribe(asset, 100);
  const aliceUnits = await getAccount(connection, unitAccount(asset, alice.publicKey), "confirmed", TOKEN_2022_PROGRAM_ID);
  assert.equal(aliceUnits.amount, 300n);
  assert.equal(aliceUnits.isFrozen, true);
  assert.equal(await balance(payoutMint, alice.publicKey), 100_000_000n - 3_000_000n);
  ok("approved investors subscribe; unit accounts stay frozen at rest");

  await expectFailure("a retail holder going over the cap", () => as(alice).subscribe(asset, 1), "RetailCapExceeded");
  await expectFailure("an unapproved wallet subscribing", () => as(mallory).subscribe(asset, 10), "AccountNotInitialized");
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
  const now = Math.floor(Date.now() / 1000);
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
      }),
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
      }),
    "PeriodNotOver",
  );
  await as(reporter).submitReport(asset, {
    periodStart: base,
    periodEnd: base + day,
    metric: 1_000,
    revenue: 1_000_000,
    dataHash: sha256("r0"),
    dataUri: "https://example.org/r0.csv",
  });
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
      }),
    "PeriodOverlaps",
  );
  await expectFailure("settling before verification", () => as(issuer).settleReport(asset, 0), "WrongReportStatus");
  await as(verifier).verifyReport(asset, 0, 1_020, sha256("e0"), "https://example.org/e0.json");
  let reports = await as(issuer).fetchReports(asset);
  assert.equal(reports[0].account.status, ReportStatus.Verified);
  assert.equal(reports[0].account.deviationBps, 196);
  const operatorBefore = await balance(payoutMint, operator.publicKey);
  await as(issuer).settleReport(asset, 0);
  assert.equal((await balance(payoutMint, operator.publicKey)) - operatorBefore, 200_000n);
  assert.equal(await as(alice).claimable(asset, alice.publicKey), 600_000n);
  assert.equal(await as(bob).claimable(asset, bob.publicKey), 200_000n);
  ok("verified report settles: 20% to the operator, 80% credited to units pro rata");
  await expectFailure("settling the same report twice", () => as(issuer).settleReport(asset, 0), "WrongReportStatus");

  const aliceBefore = await balance(payoutMint, alice.publicKey);
  await as(alice).claim(asset);
  assert.equal((await balance(payoutMint, alice.publicKey)) - aliceBefore, 600_000n);
  await expectFailure("claiming with nothing credited", () => as(alice).claim(asset), "NothingToClaim");
  ok("holder claims the credited payout once");

  console.log("transfer between approved holders");
  await as(alice).transferUnits(asset, bob.publicKey, 100);
  assert.equal((await as(alice).fetchPosition(asset, alice.publicKey))!.units.toString(), "200");
  assert.equal((await as(bob).fetchPosition(asset, bob.publicKey))!.units.toString(), "200");
  // Bob keeps what he earned before the transfer, and gains nothing retroactively.
  assert.equal(await as(bob).claimable(asset, bob.publicKey), 200_000n);
  await expectFailure("transferring to an unapproved wallet", () => as(alice).transferUnits(asset, mallory.publicKey, 10), "AccountNotInitialized");
  await expectFailure("a transfer that breaks the retail cap", () => as(alice).transferUnits(asset, bob.publicKey, 150), "RetailCapExceeded");
  ok("units move only through the program, with payout history kept straight");

  console.log("report 1: outside tolerance");
  await as(reporter).submitReport(asset, {
    periodStart: base + day,
    periodEnd: base + 2 * day,
    metric: 1_500,
    revenue: 1_500_000,
    dataHash: sha256("r1"),
    dataUri: "https://example.org/r1.csv",
  });
  await as(verifier).verifyReport(asset, 1, 1_000, sha256("e1"), "https://example.org/e1.json");
  reports = await as(issuer).fetchReports(asset);
  assert.equal(reports[1].account.status, ReportStatus.Flagged);
  assert.equal(reports[1].account.deviationBps, 5_000);
  await expectFailure("settling a flagged report", () => as(issuer).settleReport(asset, 1), "WrongReportStatus");
  await expectFailure(
    "resolving a report without the verifier key",
    () => as(issuer).resolveReport(asset, 1, true, 1_000, 1_000_000, sha256("n1")),
    "Unauthorized",
  );
  await as(verifier).resolveReport(asset, 1, true, 1_000, 1_000_000, sha256("n1"));
  await as(issuer).settleReport(asset, 1);
  // 800,000 over 400 units = 2,000 per unit. Alice and Bob now hold 200 each.
  assert.equal(await as(alice).claimable(asset, alice.publicKey), 400_000n);
  assert.equal(await as(bob).claimable(asset, bob.publicKey), 600_000n);
  ok("flagged report is blocked until the verifier corrects it");

  console.log("report 2: rejected");
  await as(reporter).submitReport(asset, {
    periodStart: base + 2 * day,
    periodEnd: base + 3 * day,
    metric: 9_000,
    revenue: 9_000_000,
    dataHash: sha256("r2"),
    dataUri: "",
  });
  await as(verifier).verifyReport(asset, 2, 1_000, sha256("e2"), "");
  await as(verifier).resolveReport(asset, 2, false, 0, 0, sha256("n2"));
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
  });
  await as(verifier).verifyReport(asset, 3, 1_000, sha256("e3"), "");
  reports = await as(issuer).fetchReports(asset);
  assert.equal(reports[3].account.status, ReportStatus.Verified);
  ok("a corrected report can replace the rejected one for the same period");

  console.log("forced transfer");
  await expectFailure(
    "a forced transfer by someone other than the platform admin",
    () => as(issuer).forceTransfer(asset, bob.publicKey, carol.publicKey, 50, sha256("court order")),
    "Unauthorized",
  );
  await as(admin).forceTransfer(asset, bob.publicKey, carol.publicKey, 50, sha256("court order"));
  assert.equal((await as(bob).fetchPosition(asset, bob.publicKey))!.units.toString(), "150");
  assert.equal((await as(carol).fetchPosition(asset, carol.publicKey))!.units.toString(), "50");
  assert.equal(await as(bob).claimable(asset, bob.publicKey), 600_000n);
  assert.equal(await as(carol).claimable(asset, carol.publicKey), 0n);
  ok("platform admin can move units on a recorded legal ground");

  console.log("professional investor and revocation");
  await as(carol).subscribe(asset, 500); // over the retail cap, allowed for a professional
  await as(kyc).setInvestor(bob.publicKey, InvestorStatus.Revoked, InvestorClass.Retail);
  await expectFailure("a revoked holder transferring", () => as(bob).transferUnits(asset, alice.publicKey, 10), "InvestorNotApproved");
  await as(bob).claim(asset); // a revoked holder can still collect what is already theirs
  ok("professional class skips the retail cap; revoked holder is frozen in place");

  console.log("accounting");
  const finalAsset = await as(issuer).fetchAsset(asset);
  await as(alice).claim(asset);
  const vault = (await getAccount(connection, finalAsset.payoutVault)).amount;
  const claimed = await Promise.all(
    [alice, bob, carol].map(async (k) =>
      BigInt((await as(k).fetchPosition(asset, k.publicKey))!.claimed.toString()),
    ),
  );
  const totalClaimed = claimed.reduce((a, b) => a + b, 0n);
  assert.equal(BigInt(finalAsset.totalToInvestors.toString()), 1_600_000n);
  assert.equal(totalClaimed + vault, 1_600_000n);
  assert.equal(finalAsset.unitsSold.toString(), "900");
  ok(`credited ${finalAsset.totalToInvestors} = claimed ${totalClaimed} + left in vault ${vault}`);

  const issuerBefore = await balance(payoutMint, issuer.publicKey);
  await as(issuer).withdrawRaise(asset, 9_000_000);
  assert.equal((await balance(payoutMint, issuer.publicKey)) - issuerBefore, 9_000_000n);
  await expectFailure("withdrawing more than was raised", () => as(issuer).withdrawRaise(asset, 1), "InvalidArgument");
  await as(issuer).closeOffering(asset);
  await expectFailure("subscribing after the offering closed", () => as(carol).subscribe(asset, 1), "OfferingClosed");
  ok("issuer withdraws exactly what was raised; closed offering takes no more");

  console.log(`\nall ${passed} checks passed`);
}

main().catch((err) => {
  console.error("\nFAILED:", err?.message ?? err);
  if (err?.logs) console.error(err.logs.join("\n"));
  process.exit(1);
});

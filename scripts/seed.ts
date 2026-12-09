// Sets up a demo deployment: platform, demo wallets, a test won token, two assets
// (rooftop solar and a ship energy-saving device), subscriptions and a history of reports.
//
//   RPC_URL=http://127.0.0.1:28899 npx tsx scripts/seed.ts
//
// On a local validator SOL comes from airdrops. Elsewhere it is sent from the
// funder keypair (FUNDER, default ~/.config/solana/id.json).

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo } from "@solana/spl-token";
import { demoMeter } from "../sdk/demo";
import { makeConnection } from "../sdk/connection";
import {
  AssetStatus,
  AssetType,
  DocKind,
  InvestorClass,
  InvestorStatus,
  MetricUnit,
  PROGRAM_ID,
  PierClient,
  ReportStatus,
} from "../sdk";
import {
  SolarSite,
  dayBounds,
  expectedWh,
  fetchIrradiance,
  irradianceUrl,
  revenueFor,
} from "../adapters/solar";
import {
  ShipProfile,
  VoyageLeg,
  baselineFuelKg,
  expectedSavingKg,
  legBounds,
  reportedSavingKg,
  savingValue,
} from "../adapters/ship";

const RPC_URL = process.env.RPC_URL ?? "http://127.0.0.1:28899";
const IS_LOCAL = /127\.0\.0\.1|localhost/.test(RPC_URL);
const CLUSTER = IS_LOCAL ? "localnet" : RPC_URL.includes("devnet") ? "devnet" : "custom";
const ROOT = path.resolve(import.meta.dirname, "..");
const DEMO_DIR = path.join(ROOT, "app/src/demo");
const DATA_DIR = path.join(ROOT, "app/public/data");
const KEYS_FILE = path.join(DEMO_DIR, "keys.json");

const connection = makeConnection(RPC_URL, "confirmed");
const sha256 = (data: string | Buffer) => Array.from(createHash("sha256").update(data).digest());

const ROLES = [
  "admin",
  "kyc",
  "registrar",
  "issuer",
  "verifier",
  "verifier2",
  "verifier3",
  "reporter",
  "investorA",
  "investorB",
  "investorC",
  "investorD",
  "shipOwner",
  "charterer",
] as const;
type Role = (typeof ROLES)[number];

function loadOrCreateKeys(): Record<Role, Keypair> {
  fs.mkdirSync(DEMO_DIR, { recursive: true });
  let stored: Record<string, number[]> = {};
  if (fs.existsSync(KEYS_FILE)) stored = JSON.parse(fs.readFileSync(KEYS_FILE, "utf8"));
  const keys = {} as Record<Role, Keypair>;
  for (const role of ROLES) {
    keys[role] = stored[role] ? Keypair.fromSecretKey(Uint8Array.from(stored[role])) : Keypair.generate();
    stored[role] = Array.from(keys[role].secretKey);
  }
  fs.writeFileSync(KEYS_FILE, JSON.stringify(stored));
  return keys;
}

function loadFunder(): Keypair {
  const file = process.env.FUNDER ?? path.join(os.homedir(), ".config/solana/id.json");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8"))));
}

async function fundSol(funder: Keypair, to: PublicKey, sol: number) {
  const have = await connection.getBalance(to);
  const want = Math.round(sol * LAMPORTS_PER_SOL);
  if (have >= want) return;
  if (IS_LOCAL) {
    const sig = await connection.requestAirdrop(to, want - have);
    await connection.confirmTransaction(sig, "confirmed");
    return;
  }
  const tx = new Transaction().add(
    SystemProgram.transfer({ fromPubkey: funder.publicKey, toPubkey: to, lamports: want - have }),
  );
  await sendAndConfirmTransaction(connection, tx, [funder]);
}

/** Small deterministic generator, so the simulated meter values are reproducible. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function writeJson(relative: string, value: unknown): { hash: number[]; uri: string } {
  const file = path.join(DATA_DIR, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const body = JSON.stringify(value, null, 1);
  fs.writeFileSync(file, body);
  return { hash: sha256(body), uri: `data/${relative}` };
}

function daysBack(count: number, endOffset: number): string[] {
  // Local calendar days in Asia/Seoul, oldest first, ending `endOffset` days before today.
  const out: string[] = [];
  const nowKst = new Date(Date.now() + 9 * 3600 * 1000);
  for (let i = count - 1 + endOffset; i >= endOffset; i--) {
    const d = new Date(nowKst.getTime() - i * 86_400_000);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

// Filed documents. The files are short demo stand-ins; their hashes go on chain,
// so anyone can fetch a file and check it against the asset.
const docTitles: Record<number, string> = {
  [DocKind.RegistrationStatement]: "증권신고서",
  [DocKind.Prospectus]: "투자설명서",
  [DocKind.DueDiligence]: "기초자산 실사·감정 보고서",
  [DocKind.TrustAgreement]: "신탁계약서",
  [DocKind.OperatingAgreement]: "운영·절감 계약서",
};
function fileDocs(folder: string, title: string, kinds: number[], facts: Record<string, unknown>) {
  const docs = kinds.map((kind) => {
    const file = writeJson(`docs/${folder}/${kind}.json`, {
      document: docTitles[kind],
      asset: title,
      facts,
      note: "데모용 모의 서류입니다. 실제 발행에서는 이 자리에 금융감독원 제출본과 계약서 원문이 들어갑니다.",
    });
    return { kind, hash: file.hash };
  });
  return { docs, docUri: `data/docs/${folder}/` };
}

/** Unix time on the cluster, which is what the program checks offering periods against. */
async function chainNow(): Promise<number> {
  return (await connection.getBlockTime(await connection.getSlot("confirmed"))) ?? Math.floor(Date.now() / 1000);
}
async function waitUntil(ts: number) {
  while ((await chainNow()) < ts) await new Promise((r) => setTimeout(r, 1500));
}
/** The id the next registered asset will get, for deriving its demo meter. */
async function nextAssetId(client: PierClient): Promise<number> {
  const platform = await client.fetchPlatform();
  return Number(platform?.assetCount ?? 0);
}

const kstEndOfDay = (isoDate: string) => Math.floor(new Date(`${isoDate}T23:59:59+09:00`).getTime() / 1000);

async function main() {
  console.log(`cluster: ${CLUSTER} (${RPC_URL})`);
  console.log(`program: ${PROGRAM_ID.toBase58()}`);
  const keys = loadOrCreateKeys();
  const funder = IS_LOCAL ? keys.admin : loadFunder();
  const as = (role: Role) => PierClient.fromKeypair(connection, keys[role]);

  console.log("funding demo wallets");
  if (IS_LOCAL) await fundSol(funder, keys.admin.publicKey, 50);
  // On a public network SOL is scarce: the platform key gets enough to top up the
  // others while people use the web demo, and the funder keeps room for an upgrade.
  const solPerRole: Partial<Record<Role, number>> = IS_LOCAL
    ? { admin: 0.5, issuer: 0.5, reporter: 1, verifier: 0.2, verifier2: 0.2 }
    : { admin: 0.45, issuer: 0.35, reporter: 0.4, verifier: 0.1, verifier2: 0.1, verifier3: 0.03 };
  const otherSol = IS_LOCAL ? 0.08 : 0.06;
  for (const role of ROLES) await fundSol(funder, keys[role].publicKey, solPerRole[role] ?? otherSol);

  // ----- test won token -----
  let deployment: any = {};
  const deploymentFile = path.join(DEMO_DIR, `deployment.${CLUSTER}.json`);
  if (fs.existsSync(deploymentFile)) deployment = JSON.parse(fs.readFileSync(deploymentFile, "utf8"));
  const sameCluster = deployment.rpcUrl === RPC_URL && deployment.programId === PROGRAM_ID.toBase58();

  let payoutMint: PublicKey;
  const existingMint = sameCluster && deployment.payoutMint ? new PublicKey(deployment.payoutMint) : null;
  // Reuse the test won token only if it really is a token mint on this cluster.
  const mintInfo = existingMint ? await connection.getAccountInfo(existingMint) : null;
  if (existingMint && mintInfo && !mintInfo.owner.equals(SystemProgram.programId) && mintInfo.data.length >= 82) {
    payoutMint = existingMint;
  } else {
    payoutMint = await createMint(connection, keys.admin, keys.admin.publicKey, null, 0);
  }
  console.log(`test won token: ${payoutMint.toBase58()}`);
  const giveWon = async (role: Role, amount: number) => {
    const ata = await getOrCreateAssociatedTokenAccount(connection, keys.admin, payoutMint, keys[role].publicKey);
    if (amount > 0) await mintTo(connection, keys.admin, payoutMint, ata.address, keys.admin, amount);
  };
  await giveWon("investorA", 30_000_000);
  await giveWon("investorB", 20_000_000);
  await giveWon("investorC", 10_000_000_000);
  await giveWon("investorD", 5_000_000);
  await giveWon("issuer", 0);
  await giveWon("shipOwner", 0);
  await giveWon("charterer", 0);

  // ----- platform and registry -----
  const platform = await as("admin").fetchPlatform();
  if (!platform) {
    await as("admin").initPlatform(keys.kyc.publicKey, keys.registrar.publicKey);
    console.log("platform initialized");
  } else if (platform.admin.toBase58() !== keys.admin.publicKey.toBase58()) {
    throw new Error("a platform already exists on this cluster under another admin key");
  }
  await as("admin").setIssuer(keys.issuer.publicKey, true, "부산그린자산운용 (데모)");
  await as("kyc").setInvestor(keys.investorA.publicKey, InvestorStatus.Approved, InvestorClass.Retail);
  await as("kyc").setInvestor(keys.investorB.publicKey, InvestorStatus.Approved, InvestorClass.Retail);
  await as("kyc").setInvestor(keys.investorC.publicKey, InvestorStatus.Approved, InvestorClass.Professional);
  console.log("issuer and investors registered");

  // =====================================================================
  // Asset 1: rooftop solar
  // =====================================================================
  const site: SolarSite = {
    latitude: 35.1,
    longitude: 128.85,
    capacityKw: 500,
    performanceRatio: 0.8,
    pricePerKwh: 160,
  };
  const solarDoc = writeJson("solar/asset.json", {
    kind: "rooftop-solar",
    title: "미음산단 물류창고 지붕 태양광 1호",
    site,
    note: "데모용 가상 설비입니다. 설비 용량, 단가, 성능비는 가정값입니다.",
    verification: {
      reported: "계량기 발전량 (데모에서는 모의값)",
      reference: "Open-Meteo 시간별 일사량으로 계산한 기대 발전량",
      formula: "기대 발전량 = 설비 용량 x (일사량 / 1000) x 성능비",
    },
  });
  // Both operating assets go through the full issuance process in one short window:
  // filed, reviewed, subscribed, closed and allocated. Their history follows.
  const issueStart = await chainNow();
  const issueEnd = issueStart + 45;
  const solarFiling = fileDocs("solar-1", "미음산단 물류창고 지붕 태양광 1호",
    [DocKind.RegistrationStatement, DocKind.Prospectus, DocKind.DueDiligence, DocKind.TrustAgreement],
    { capacityKw: site.capacityKw, location: "부산 강서구 미음산업단지", units: 60_000, unitPrice: 10_000 });
  const solar = await as("issuer").createAsset(
    {
      assetType: AssetType.RooftopSolar,
      name: "미음산단 물류창고 지붕 태양광 1호",
      location: "부산 강서구 미음산업단지",
      docHash: solarDoc.hash,
      docUri: solarFiling.docUri,
      docs: solarFiling.docs,
      offeringStart: issueStart - 60,
      offeringEnd: issueEnd,
      minUnits: 36_000,
      co2Factor: 459, // g CO2 per kWh (grid emission factor, about 0.459 tCO2/MWh)
      unitPrice: 10_000,
      totalUnits: 60_000,
      retailCapUnits: 2_000,
      verifiers: [keys.verifier.publicKey, keys.verifier2.publicKey, keys.verifier3.publicKey],
      quorum: 2,
      meter: demoMeter(PROGRAM_ID, await nextAssetId(as("admin"))).publicKey,
      maturityAt: kstEndOfDay("2046-12-08"),
      reporter: keys.reporter.publicKey,
      metricUnit: MetricUnit.WattHour,
      toleranceBps: 1_000,
      investorShareBps: 8_000,
      splits: [{ recipient: keys.issuer.publicKey, bps: 2_000, role: 0 }],
    },
    payoutMint,
  );
  console.log(`solar asset #${solar.id}: ${solar.asset.toBase58()}`);

  // =====================================================================
  // Asset 2: ship energy-saving device
  // =====================================================================
  const profile: ShipProfile = {
    baselineKgPerNm: 95,
    referenceSpeedKnots: 12,
    contractedSavingRate: 0.08,
    fuelPricePerTonne: 800_000,
    carbonCostPerTonneFuel: 180_000,
  };
  const route: [string, string, number][] = [
    ["부산", "싱가포르", 2_500],
    ["싱가포르", "콜롬보", 1_570],
    ["콜롬보", "수에즈", 3_400],
    ["수에즈", "로테르담", 3_300],
    ["로테르담", "알헤시라스", 1_350],
    ["알헤시라스", "수에즈", 1_950],
    ["수에즈", "싱가포르", 5_000],
    ["싱가포르", "부산", 2_500],
  ];
  const legs: VoyageLeg[] = [];
  let cursor = 0;
  const shipRandom = mulberry32(51);
  // One and a half round trips, so there is history and a few legs left to report.
  const voyage = [...route, ...route.slice(0, 4)];
  voyage.forEach(([from, to, distanceNm], i) => {
    const speed = 11.4 + 1.2 * shipRandom();
    const hours = distanceNm / speed;
    const departure = new Date(cursor);
    const arrival = new Date(cursor + hours * 3_600_000);
    cursor = arrival.getTime() + 36 * 3_600_000;
    const leg: VoyageLeg = {
      id: `leg-${i + 1}`,
      from,
      to,
      departure: departure.toISOString(),
      arrival: arrival.toISOString(),
      distanceNm,
      averageSpeedKnots: Number(speed.toFixed(2)),
      reportedFuelKg: 0,
    };
    // Actual saving rate on the leg. One leg claims twice the contracted saving.
    const rate = i === 8 ? 0.165 : 0.066 + 0.03 * shipRandom();
    leg.reportedFuelKg = Math.round(baselineFuelKg(profile, leg) * (1 - rate));
    legs.push(leg);
  });
  // Shift the whole voyage so the last leg arrived two days ago.
  const shift = Date.now() - 2 * 86_400_000 - new Date(legs[legs.length - 1].arrival).getTime();
  for (const leg of legs) {
    leg.departure = new Date(new Date(leg.departure).getTime() + shift).toISOString();
    leg.arrival = new Date(new Date(leg.arrival).getTime() + shift).toISOString();
  }
  const shipDoc = writeJson("ship/asset.json", {
    kind: "ship-energy-saving-device",
    title: "벌크선 풍력 보조 추진 장치 개조",
    profile,
    note: "데모용 가상 선박입니다. 항차, 연료 소모, 단가는 모의값입니다.",
    verification: {
      reported: "항차별 실제 연료 소모로 계산한 절감량",
      reference: "항차 거리와 속력으로 다시 계산한 기준 소모량 x 계약 절감률",
      split: "절감액을 투자자 60%, 용선자 25%, 선주 15%로 나눔",
    },
  });
  const shipFiling = fileDocs("ship-1", "벌크선 풍력 보조 추진 장치 개조",
    [DocKind.RegistrationStatement, DocKind.Prospectus, DocKind.DueDiligence, DocKind.OperatingAgreement],
    { vessel: "데모 벌크선 (부산항 선적)", units: 300_000, unitPrice: 10_000, split: "투자자 60%, 용선자 25%, 선주 15%" });
  const ship = await as("issuer").createAsset(
    {
      assetType: AssetType.ShipEnergySaving,
      name: "벌크선 풍력 보조 추진 장치 개조",
      location: "부산항 선적 (데모 선박)",
      docHash: shipDoc.hash,
      docUri: shipFiling.docUri,
      docs: shipFiling.docs,
      offeringStart: issueStart - 60,
      offeringEnd: issueEnd,
      minUnits: 150_000,
      co2Factor: 3_114_000, // g CO2 per tonne of heavy fuel oil not burned (IMO factor 3.114)
      unitPrice: 10_000,
      totalUnits: 300_000,
      retailCapUnits: 2_000,
      verifiers: [keys.verifier.publicKey, keys.verifier2.publicKey, keys.verifier3.publicKey],
      quorum: 2,
      meter: demoMeter(PROGRAM_ID, await nextAssetId(as("admin"))).publicKey,
      maturityAt: kstEndOfDay("2046-12-08"),
      reporter: keys.reporter.publicKey,
      metricUnit: MetricUnit.FuelKilogram,
      toleranceBps: 2_500,
      investorShareBps: 6_000,
      splits: [
        { recipient: keys.charterer.publicKey, bps: 2_500, role: 2 },
        { recipient: keys.shipOwner.publicKey, bps: 1_500, role: 1 },
      ],
    },
    payoutMint,
  );
  console.log(`ship asset #${ship.id}: ${ship.asset.toBase58()}`);

  // ----- issuance: review, subscriptions, close, allocation -----
  for (const asset of [solar.asset, ship.asset]) await as("registrar").approveIssuance(asset);
  console.log("issuance approved by the registrar; offering open");
  await as("investorA").subscribe(solar.asset, 1_500);
  await as("investorB").subscribe(solar.asset, 800);
  await as("investorC").subscribe(solar.asset, 50_000);
  await as("investorA").subscribe(ship.asset, 500);
  await as("investorC").subscribe(ship.asset, 250_000);
  console.log("waiting for the subscription period to end");
  await waitUntil(issueEnd + 1);
  for (const asset of [solar.asset, ship.asset]) {
    await as("admin").finalizeOffering(asset);
    for (const s of await as("admin").fetchSubscriptions(asset)) {
      await as("admin").settleSubscription(asset, s.account.investor);
    }
    await as("registrar").attestSupply(asset);
  }
  console.log("allocated and issued; supply attested");

  // Operator performance reserves: half of the operator's cut is withheld at
  // every settlement, and caught over-claims are paid to holders from it.
  for (const asset of [solar.asset, ship.asset]) await as("issuer").initReserve(asset, 5_000);
  console.log("performance reserves opened");

  // 30 finished days. The last ones are left unsubmitted, so the demo's data
  // collector has real past days to submit instead of inventing future ones.
  const days = daysBack(30, 1);
  const backlog = 8;
  const random = mulberry32(20261207);
  const solarIndex: any[] = [];
  const firstBacklog = days.length - backlog;
  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    const irradiance = await fetchIrradiance(site, day);
    const expected = expectedWh(site, irradiance);

    // What to show for this day.
    //   inflated-resolved: meter over-reports, verifier corrects it, then it settles
    //   inflated-open:     meter over-reports, left flagged for the demo verifier
    //   await-settle:      verified, left for the demo issuer to settle
    //   await-verify:      submitted, left for the demo verifier
    //   await-report:      meter data exists, left for the demo reporter to submit
    let plan = "settled";
    if (i === 8) plan = "inflated-resolved";
    if (i === firstBacklog - 3) plan = "inflated-open";
    if (i === firstBacklog - 2) plan = "await-settle";
    if (i === firstBacklog - 1) plan = "await-verify";
    if (i >= firstBacklog) plan = "await-report";

    const inflate = plan === "inflated-resolved" ? 1.35 : plan === "inflated-open" ? 1.5 : 1;
    const dayFactor = (0.96 + 0.08 * random()) * inflate;
    const hourly = irradiance.map((h) => ({
      time: h.time,
      meterWh: Math.round(site.capacityKw * h.wattsPerM2 * site.performanceRatio * dayFactor),
    }));
    const metered = hourly.reduce((s, h) => s + h.meterWh, 0);
    const revenue = revenueFor(site, metered);
    const dataFile = writeJson(`solar/${day}.meter.json`, {
      asset: solar.asset.toBase58(),
      day,
      unit: "Wh",
      simulated: true,
      hourly,
      totalWh: metered,
    });
    const entry: any = { day, plan, meteredWh: metered, revenue, dataUri: dataFile.uri, dataHash: dataFile.hash };
    solarIndex.push(entry);
    if (metered === 0 || expected === 0) {
      entry.plan = "skipped";
      continue;
    }
    if (plan === "await-report") continue;

    const bounds = dayBounds(day);
    const submitted = await as("reporter").submitReport(solar.asset, {
      periodStart: bounds.start,
      periodEnd: bounds.end,
      metric: metered,
      revenue,
      dataHash: dataFile.hash,
      dataUri: dataFile.uri,
    }, demoMeter(PROGRAM_ID, Number(solar.id)));
    entry.reportIndex = Number(submitted.index);
    if (plan === "await-verify") continue;

    const evidence = writeJson(`solar/${day}.evidence.json`, {
      asset: solar.asset.toBase58(),
      day,
      source: irradianceUrl(site, day),
      method: "capacityKw x (W/m2 / 1000) x performanceRatio, summed over the day",
      site,
      hourly: irradiance,
      expectedWh: expected,
    });
    await as("verifier").verifyReport(solar.asset, submitted.index, expected, evidence.hash, evidence.uri);
    await as("verifier2").verifyReport(solar.asset, submitted.index, expected, evidence.hash, evidence.uri);
    if (plan === "inflated-open" || plan === "await-settle") continue;
    if (plan === "inflated-resolved") {
      // The verifier accepts the period at the independently computed value.
      await as("verifier").resolveReport(
        solar.asset,
        submitted.index,
        true,
        expected,
        revenueFor(site, expected),
        sha256(`corrected to reference for ${day}`),
        [keys.verifier2], // a correction needs two of the three verifiers
      );
      entry.correctedWh = expected;
      entry.revenue = revenueFor(site, expected);
    }
    await giveWon("issuer", entry.revenue); // electricity sale proceeds arrive at the issuer
    await as("issuer").settleReport(solar.asset, submitted.index);
    if (plan === "inflated-resolved") {
      // The over-tolerance report is charged to the operator's reserve.
      await as("admin").slashReserve(solar.asset, submitted.index);
      entry.slashed = true;
    }
    process.stdout.write(".");
  }
  writeJson("solar/index.json", { asset: solar.asset.toBase58(), site, days: solarIndex });
  console.log(`\nsolar reports seeded: ${solarIndex.length} days`);

  const shipIndex: any[] = [];
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    const saving = reportedSavingKg(profile, leg);
    const expected = expectedSavingKg(profile, leg);
    const revenue = savingValue(profile, saving);
    let plan = "settled";
    if (i === 8) plan = "inflated-open";
    if (i === legs.length - 3) plan = "await-verify";
    if (i >= legs.length - 2) plan = "await-report";
    const dataFile = writeJson(`ship/${leg.id}.report.json`, {
      asset: ship.asset.toBase58(),
      simulated: true,
      leg,
      baselineFuelKg: baselineFuelKg(profile, leg),
      savingKg: saving,
    });
    const entry: any = { leg, plan, savingKg: saving, expectedKg: expected, revenue, dataUri: dataFile.uri, dataHash: dataFile.hash };
    shipIndex.push(entry);
    if (plan === "await-report") continue;
    const bounds = legBounds(leg);
    const submitted = await as("reporter").submitReport(ship.asset, {
      periodStart: bounds.start,
      periodEnd: bounds.end,
      metric: saving,
      revenue,
      dataHash: dataFile.hash,
      dataUri: dataFile.uri,
    }, demoMeter(PROGRAM_ID, Number(ship.id)));
    entry.reportIndex = Number(submitted.index);
    if (plan === "await-verify") continue;
    const evidence = writeJson(`ship/${leg.id}.evidence.json`, {
      asset: ship.asset.toBase58(),
      leg: { id: leg.id, distanceNm: leg.distanceNm, averageSpeedKnots: leg.averageSpeedKnots },
      method: "baselineKgPerNm x distance x (speed / referenceSpeed)^2 x contractedSavingRate",
      profile,
      baselineFuelKg: baselineFuelKg(profile, leg),
      expectedSavingKg: expected,
    });
    await as("verifier").verifyReport(ship.asset, submitted.index, expected, evidence.hash, evidence.uri);
    await as("verifier2").verifyReport(ship.asset, submitted.index, expected, evidence.hash, evidence.uri);
    if (plan === "inflated-open") continue;
    await giveWon("issuer", revenue); // the charterer's saved fuel cost is paid in through the issuer
    await as("issuer").settleReport(ship.asset, submitted.index);
    process.stdout.write(".");
  }
  writeJson("ship/index.json", { asset: ship.asset.toBase58(), profile, legs: shipIndex });
  console.log(`\nship reports seeded: ${shipIndex.length} legs`);

  // Investor A collects once, so the demo shows a claim in the history.
  await as("investorA").claim(solar.asset);

  // A few sell orders, so the secondary market is not empty.
  await as("investorB").listUnits(solar.asset, 300, 10_300);
  await as("investorC").listUnits(solar.asset, 1_500, 10_500);
  await as("investorC").listUnits(ship.asset, 3_000, 9_800);
  console.log("sell orders placed");

  // =====================================================================
  // Asset 3: a second rooftop, open for subscription through the review week
  // =====================================================================
  const openStart = await chainNow();
  const solar2Filing = fileDocs("solar-2", "국제물류산단 창고 지붕 태양광 2호",
    [DocKind.RegistrationStatement, DocKind.Prospectus, DocKind.DueDiligence, DocKind.TrustAgreement],
    { capacityKw: 300, location: "부산 강서구 국제산업물류도시", units: 36_000, unitPrice: 10_000 });
  const solar2 = await as("issuer").createAsset(
    {
      assetType: AssetType.RooftopSolar,
      name: "국제물류산단 창고 지붕 태양광 2호",
      location: "부산 강서구 국제산업물류도시",
      docHash: solarDoc.hash,
      docUri: solar2Filing.docUri,
      docs: solar2Filing.docs,
      offeringStart: openStart - 60,
      offeringEnd: kstEndOfDay(process.env.OFFERING_END_DATE ?? "2026-12-14"),
      minUnits: 21_600,
      co2Factor: 459,
      unitPrice: 10_000,
      totalUnits: 36_000,
      retailCapUnits: 2_000,
      verifiers: [keys.verifier.publicKey, keys.verifier2.publicKey, keys.verifier3.publicKey],
      quorum: 2,
      meter: demoMeter(PROGRAM_ID, await nextAssetId(as("admin"))).publicKey,
      maturityAt: kstEndOfDay("2046-12-08"),
      reporter: keys.reporter.publicKey,
      metricUnit: MetricUnit.WattHour,
      toleranceBps: 1_000,
      investorShareBps: 8_000,
      splits: [{ recipient: keys.issuer.publicKey, bps: 2_000, role: 0 }],
    },
    payoutMint,
  );
  await as("registrar").approveIssuance(solar2.asset);
  await as("investorB").subscribe(solar2.asset, 1_000);
  await as("investorC").subscribe(solar2.asset, 14_000);
  console.log(`open offering #${solar2.id}: ${solar2.asset.toBase58()}`);

  // =====================================================================
  // Asset 4: filed, waiting for the registrar's review
  // =====================================================================
  const ship2Filing = fileDocs("ship-2", "컨테이너선 프로펠러 덕트 개조",
    [DocKind.RegistrationStatement, DocKind.Prospectus, DocKind.DueDiligence, DocKind.OperatingAgreement],
    { vessel: "데모 컨테이너선 (부산항 선적)", units: 120_000, unitPrice: 10_000, split: "투자자 60%, 용선자 25%, 선주 15%" });
  const ship2 = await as("issuer").createAsset(
    {
      assetType: AssetType.ShipEnergySaving,
      name: "컨테이너선 프로펠러 덕트 개조",
      location: "부산항 선적 (데모 선박)",
      docHash: shipDoc.hash,
      docUri: ship2Filing.docUri,
      docs: ship2Filing.docs,
      offeringStart: openStart,
      offeringEnd: kstEndOfDay(process.env.DRAFT_END_DATE ?? "2026-12-21"),
      minUnits: 72_000,
      co2Factor: 3_114_000,
      unitPrice: 10_000,
      totalUnits: 120_000,
      retailCapUnits: 2_000,
      verifiers: [keys.verifier.publicKey, keys.verifier2.publicKey, keys.verifier3.publicKey],
      quorum: 2,
      meter: demoMeter(PROGRAM_ID, await nextAssetId(as("admin"))).publicKey,
      maturityAt: kstEndOfDay("2046-12-08"),
      reporter: keys.reporter.publicKey,
      metricUnit: MetricUnit.FuelKilogram,
      toleranceBps: 2_500,
      investorShareBps: 6_000,
      splits: [
        { recipient: keys.charterer.publicKey, bps: 2_500, role: 2 },
        { recipient: keys.shipOwner.publicKey, bps: 1_500, role: 1 },
      ],
    },
    payoutMint,
  );
  console.log(`filed, under review #${ship2.id}: ${ship2.asset.toBase58()}`);

  fs.writeFileSync(
    deploymentFile,
    JSON.stringify(
      {
        cluster: CLUSTER,
        rpcUrl: RPC_URL,
        programId: PROGRAM_ID.toBase58(),
        payoutMint: payoutMint.toBase58(),
        assets: {
          solar: { id: Number(solar.id), address: solar.asset.toBase58() },
          ship: { id: Number(ship.id), address: ship.asset.toBase58() },
          solar2: { id: Number(solar2.id), address: solar2.asset.toBase58() },
          ship2: { id: Number(ship2.id), address: ship2.asset.toBase58() },
        },
        seededAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  );

  // Summary
  for (const [label, asset] of [["solar", solar.asset], ["ship", ship.asset]] as const) {
    const a = await as("admin").fetchAsset(asset);
    const reports = await as("admin").fetchReports(asset);
    const count = (s: number) => reports.filter((r) => r.account.status === s).length;
    console.log(
      `${label}: units ${a.unitsSold}/${a.totalUnits}, reports ${reports.length} ` +
        `(settled ${count(ReportStatus.Settled)}, verified ${count(ReportStatus.Verified)}, ` +
        `flagged ${count(ReportStatus.Flagged)}, submitted ${count(ReportStatus.Submitted)}), ` +
        `to investors ${a.totalToInvestors}`,
    );
  }
  console.log("done");
}

main().catch((err) => {
  console.error("\nFAILED:", err?.message ?? err);
  if (err?.logs) console.error(err.logs.join("\n"));
  process.exit(1);
});

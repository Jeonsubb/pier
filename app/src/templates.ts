import { AssetType, DocKind, MetricUnit } from "../../sdk";

/** Starting points for registering an asset. Only the verification source differs by type. */
export const templates = [
  {
    label: "지붕 태양광",
    assetType: AssetType.RooftopSolar,
    metricUnit: MetricUnit.WattHour,
    name: "국제물류산단 창고 지붕 태양광 2호",
    location: "부산 강서구 국제산업물류도시",
    totalUnits: 36_000,
    toleranceBps: 1_000,
    investorShareBps: 8_000,
    splits: [{ key: "issuer", role: 0, bps: 2_000 }],
    co2Factor: 459,
    docs: [DocKind.RegistrationStatement, DocKind.Prospectus, DocKind.DueDiligence, DocKind.TrustAgreement],
  },
  {
    label: "선박 절감 장치",
    assetType: AssetType.ShipEnergySaving,
    metricUnit: MetricUnit.FuelKilogram,
    name: "컨테이너선 프로펠러 덕트 개조",
    location: "부산항 선적 (데모 선박)",
    totalUnits: 120_000,
    toleranceBps: 2_500,
    investorShareBps: 6_000,
    splits: [
      { key: "charterer", role: 2, bps: 2_500 },
      { key: "shipOwner", role: 1, bps: 1_500 },
    ],
    co2Factor: 3_114_000,
    docs: [DocKind.RegistrationStatement, DocKind.Prospectus, DocKind.DueDiligence, DocKind.OperatingAgreement],
  },
];

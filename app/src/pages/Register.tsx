import { useState } from "react";
import { AssetType, MetricUnit } from "../../../sdk";
import { bytesOfHex, clientFor, payoutMint, sha256Hex, walletOf } from "../chain";
import { percentOfBps, won } from "../format";
import { ActionButton, go, useApp } from "../ui";

type Template = {
  label: string;
  assetType: number;
  metricUnit: number;
  name: string;
  location: string;
  description: string;
  unitPrice: number;
  totalUnits: number;
  toleranceBps: number;
  investorShareBps: number;
  splits: { key: string; role: number; bps: number }[];
};

const templates: Template[] = [
  {
    label: "지붕 태양광",
    assetType: AssetType.RooftopSolar,
    metricUnit: MetricUnit.WattHour,
    name: "국제물류산단 창고 지붕 태양광 2호",
    location: "부산 강서구 국제산업물류도시",
    description: "설비 용량 300 kW. 계량기 발전량을 일사량 기준 기대 발전량과 대조합니다.",
    unitPrice: 10_000,
    totalUnits: 36_000,
    toleranceBps: 1_000,
    investorShareBps: 8_000,
    splits: [{ key: "issuer", role: 0, bps: 2_000 }],
  },
  {
    label: "선박 절감 장치",
    assetType: AssetType.ShipEnergySaving,
    metricUnit: MetricUnit.FuelKilogram,
    name: "컨테이너선 프로펠러 덕트 개조",
    location: "부산항 선적",
    description: "항차별 연료 절감량을 거리와 속력으로 다시 계산한 기준 소모량과 대조합니다.",
    unitPrice: 10_000,
    totalUnits: 120_000,
    toleranceBps: 2_500,
    investorShareBps: 6_000,
    splits: [
      { key: "charterer", role: 2, bps: 2_500 },
      { key: "shipOwner", role: 1, bps: 1_500 },
    ],
  },
  {
    label: "창고 재고",
    assetType: AssetType.WarehouseStock,
    metricUnit: MetricUnit.Count,
    name: "감천항 냉동창고 수산물 재고",
    location: "부산 서구 감천항",
    description: "입출고 기록으로 재고 수량을 대조합니다.",
    unitPrice: 10_000,
    totalUnits: 50_000,
    toleranceBps: 300,
    investorShareBps: 9_000,
    splits: [{ key: "issuer", role: 0, bps: 1_000 }],
  },
];

const roleNames: Record<number, string> = { 0: "운용사", 1: "선주", 2: "용선자" };

export function Register() {
  const { role, run } = useApp();
  const [index, setIndex] = useState(0);
  const [form, setForm] = useState<Template>(templates[0]);
  const [retailCap, setRetailCap] = useState(2_000);

  if (role.kind !== "issuer") {
    return (
      <div className="page">
        <h1>자산 등록</h1>
        <p className="empty">위에서 역할을 발행인으로 바꾸면 자산을 등록할 수 있습니다.</p>
      </div>
    );
  }
  const client = clientFor(role.key!);
  const set = (patch: Partial<Template>) => setForm((f) => ({ ...f, ...patch }));
  const total = form.investorShareBps + form.splits.reduce((s, x) => s + x.bps, 0);

  const submit = () =>
    run("자산 등록", async () => {
      const doc = JSON.stringify({ title: form.name, location: form.location, description: form.description });
      const hash = await sha256Hex(doc);
      const result = await client.createAsset(
        {
          assetType: form.assetType,
          name: form.name,
          location: form.location,
          docHash: bytesOfHex(hash),
          docUri: "",
          unitPrice: form.unitPrice,
          totalUnits: form.totalUnits,
          retailCapUnits: retailCap,
          verifier: walletOf("verifier"),
          reporter: walletOf("reporter"),
          metricUnit: form.metricUnit,
          toleranceBps: form.toleranceBps,
          investorShareBps: form.investorShareBps,
          splits: form.splits.map((s) => ({ recipient: walletOf(s.key), bps: s.bps, role: s.role })),
        },
        payoutMint,
      );
      go(`/asset/${result.id}`);
      return result.signature;
    });

  return (
    <div className="page narrow">
      <a className="back" href="#/">
        자산 목록
      </a>
      <h1>자산 등록</h1>
      <p className="sub">
        발행, 보유 자격, 배당 계산은 모든 자산이 같은 규칙을 씁니다. 자산 유형에 따라 달라지는 것은 실적을 무엇으로 대조하느냐입니다.
      </p>

      <div className="tabs">
        {templates.map((t, i) => (
          <button
            key={t.label}
            className={i === index ? "tab on" : "tab"}
            onClick={() => {
              setIndex(i);
              setForm(t);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="form">
        <label className="field">
          <span>자산 이름</span>
          <input value={form.name} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label className="field">
          <span>소재지</span>
          <input value={form.location} onChange={(e) => set({ location: e.target.value })} />
        </label>
        <label className="field">
          <span>설명 (해시로 기록)</span>
          <input value={form.description} onChange={(e) => set({ description: e.target.value })} />
        </label>
        <div className="field-row">
          <label className="field">
            <span>1좌 가격 (원)</span>
            <input type="number" value={form.unitPrice} onChange={(e) => set({ unitPrice: Number(e.target.value) })} />
          </label>
          <label className="field">
            <span>총 좌수</span>
            <input type="number" value={form.totalUnits} onChange={(e) => set({ totalUnits: Number(e.target.value) })} />
          </label>
          <label className="field">
            <span>일반투자자 한도 (좌)</span>
            <input type="number" value={retailCap} onChange={(e) => setRetailCap(Number(e.target.value))} />
          </label>
        </div>
        <div className="field-row">
          <label className="field">
            <span>허용 편차 (%)</span>
            <input
              type="number"
              value={form.toleranceBps / 100}
              onChange={(e) => set({ toleranceBps: Math.round(Number(e.target.value) * 100) })}
            />
          </label>
          <label className="field">
            <span>투자자 몫 (%)</span>
            <input
              type="number"
              value={form.investorShareBps / 100}
              onChange={(e) => set({ investorShareBps: Math.round(Number(e.target.value) * 100) })}
            />
          </label>
          {form.splits.map((s, i) => (
            <label className="field" key={s.key}>
              <span>{roleNames[s.role]} 몫 (%)</span>
              <input
                type="number"
                value={s.bps / 100}
                onChange={(e) =>
                  set({
                    splits: form.splits.map((x, j) => (j === i ? { ...x, bps: Math.round(Number(e.target.value) * 100) } : x)),
                  })
                }
              />
            </label>
          ))}
        </div>
        <p className={total === 10_000 ? "note" : "note warn"}>
          모집 총액 {won(form.unitPrice * form.totalUnits)} · 배분 비율 합계 {percentOfBps(total)}
          {total !== 10_000 && " (100%여야 등록됩니다)"}
        </p>
        <p className="note">검증기관과 계량 데이터 수집기는 데모용 계정으로 지정됩니다.</p>
        <div className="actions">
          <ActionButton label="등록하고 수익권 토큰 만들기" onRun={submit} />
        </div>
      </div>
    </div>
  );
}

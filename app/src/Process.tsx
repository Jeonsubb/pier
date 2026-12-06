import { useEffect, useState } from "react";
import { AssetType, InvestorClass, InvestorStatus, MetricUnit, ReportStatus } from "../../sdk";
import { accounts, bytesOfHex, clientFor, payoutMint, reader, sha256Hex, walletOf } from "./chain";
import { ActionButton } from "./components";
import {
  AssetView,
  canSimulate,
  loadActivity,
  loadAssets,
  resolveReport,
  settleReport,
  submitNextReport,
  verifyReport,
} from "./data";
import { count, metric, percentOfBps, period, won } from "./format";
import { ActivityList } from "./screens";
import { go, useApp, useLoad } from "./store";

/**
 * Everything that happens around an asset, and the controls of the other
 * participants. In production these are separate organisations with their own
 * keys; here they are demo keys so one person can run the whole cycle.
 */
export function Process({ focusId }: { focusId?: number }) {
  const { tick } = useApp();
  const [selected, setSelected] = useState<number | undefined>(focusId);
  useEffect(() => {
    if (focusId !== undefined) setSelected(focusId);
  }, [focusId]);

  const { data, error } = useLoad(async () => {
    const assets = await loadAssets();
    const [activity, records] = await Promise.all([
      loadActivity(assets, 30),
      Promise.all(accounts.map(async (a) => ({ account: a, record: await reader.fetchInvestor(walletOf(a.id)) }))),
    ]);
    const holders = await Promise.all(
      assets.map(async (asset) =>
        (
          await Promise.all(
            accounts.map(async (a) => {
              const position = await reader.fetchPosition(asset.key, walletOf(a.id));
              return { account: a, units: Number(position?.units ?? 0) };
            }),
          )
        ).filter((h) => h.units > 0),
      ),
    );
    return { assets, activity, records, holders };
  }, [tick]);

  if (!data) return <div className="process">{error ?? "불러오는 중"}</div>;
  const asset = data.assets.find((a) => a.id === selected) ?? data.assets[0];
  if (!asset) return <div className="process">등록된 자산이 없습니다.</div>;
  const holders = data.holders[data.assets.indexOf(asset)] ?? [];
  const activity = data.activity.filter((a) => !a.asset || a.asset === asset.key.toBase58());

  return (
    <div className="process">
      <div className="process-head">
        <div>
          <h2>진행 과정</h2>
          <p>실적이 제출되고, 대조되고, 정산돼서 배당이 되기까지를 참여자별로 보여 줍니다.</p>
        </div>
        <select value={asset.id} onChange={(e) => setSelected(Number(e.target.value))}>
          {data.assets.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>

      <Flow asset={asset} />

      <div className="actors">
        <Reporter asset={asset} />
        <Verifier asset={asset} />
        <Issuer asset={asset} />
        <Operator asset={asset} records={data.records} holders={holders} />
      </div>

      <h3 className="process-sub">기록</h3>
      <ActivityList items={activity.slice(0, 14)} />
    </div>
  );
}

function Flow({ asset }: { asset: AssetView }) {
  const settled = asset.reports.filter((r) => r.status === ReportStatus.Settled);
  const paid = settled.reduce((sum, r) => sum + r.investorAmount, 0);
  const stages = [
    { who: "데이터 수집기", what: "실적 제출", figure: `${asset.reports.length}건`, note: "누적", busy: false },
    {
      who: "검증기관",
      what: "독립 자료와 대조",
      figure: `${asset.waiting.submitted}건`,
      note: asset.waiting.flagged > 0 ? `대기 · 보류 ${asset.waiting.flagged}건` : "대기",
      busy: asset.waiting.submitted > 0 || asset.waiting.flagged > 0,
      stop: asset.waiting.flagged > 0,
    },
    { who: "발행인", what: "수익 정산", figure: `${asset.waiting.verified}건`, note: "대기", busy: asset.waiting.verified > 0 },
    { who: "투자자", what: "배당", figure: won(paid), note: `${settled.length}건 누적`, busy: false },
  ];
  return (
    <ol className="flow">
      {stages.map((s, i) => (
        <li key={s.who} className={s.stop ? "stop" : s.busy ? "busy" : ""}>
          <div className="flow-step">{i + 1}</div>
          <div className="flow-who">{s.who}</div>
          <div className="flow-what">{s.what}</div>
          <div className="flow-figure">{s.figure}</div>
          <div className="flow-note">{s.note}</div>
        </li>
      ))}
    </ol>
  );
}

function Reporter({ asset }: { asset: AssetView }) {
  const { run, notify, refresh } = useApp();
  const submit = (inflate: boolean) => async () => {
    try {
      const result = await submitNextReport(asset, inflate);
      notify("ok", result.text, result.signature);
    } catch (err: any) {
      notify("error", `실적 제출 거부: ${err?.message ?? err}`);
    }
    refresh();
  };
  void run;
  return (
    <section className="party">
      <header>
        <h3>데이터 수집기</h3>
        <span>설비 실적을 기간별로 제출</span>
      </header>
      {canSimulate(asset) ? (
        <div className="actor-actions">
          <ActionButton label="다음 실적 제출" onRun={submit(false)} />
          <ActionButton kind="plain" label="부풀린 실적 제출" onRun={submit(true)} />
        </div>
      ) : (
        <p className="fine">이 자산 유형은 데모 자료가 연결돼 있지 않습니다.</p>
      )}
      <p className="fine">원본 자료의 해시가 함께 기록됩니다. 부풀린 값을 넣으면 다음 단계에서 어떻게 걸리는지 볼 수 있습니다.</p>
    </section>
  );
}

function Verifier({ asset }: { asset: AssetView }) {
  const { run, notify, refresh } = useApp();
  const waiting = asset.reports.filter((r) => r.status === ReportStatus.Submitted);
  const flagged = asset.reports.filter((r) => r.status === ReportStatus.Flagged);
  return (
    <section className="party">
      <header>
        <h3>검증기관</h3>
        <span>독립 자료로 계산한 기준값과 대조</span>
      </header>
      {waiting.length === 0 && flagged.length === 0 && <p className="fine">대조를 기다리는 실적이 없습니다.</p>}
      {waiting.map((r) => (
        <div className="task" key={r.index}>
          <div>
            <div>{period(r.start, r.end)}</div>
            <div className="fine">보고 {metric(r.metric, asset.metricUnit)}</div>
          </div>
          <ActionButton
            label="대조"
            busyLabel="자료 받는 중"
            onRun={async () => {
              try {
                const result = await verifyReport(asset, r);
                notify("ok", result.text, result.signature);
              } catch (err: any) {
                notify("error", `대조 실패: ${err?.message ?? err}`);
              }
              refresh();
            }}
          />
        </div>
      ))}
      {flagged.map((r) => (
        <div className="task stop" key={r.index}>
          <div>
            <div>{period(r.start, r.end)} 보류</div>
            <div className="fine">
              보고 {metric(r.metric, asset.metricUnit)} · 기준 {metric(r.reference, asset.metricUnit)} · 편차 {percentOfBps(r.deviationBps)}
            </div>
          </div>
          <div className="actor-actions">
            <ActionButton label="고쳐 승인" onRun={() => run("정정 승인", () => resolveReport(asset, r, true), "기준값으로 고쳐 승인했습니다")} />
            <ActionButton kind="danger" label="반려" onRun={() => run("반려", () => resolveReport(asset, r, false), "실적을 반려했습니다")} />
          </div>
        </div>
      ))}
      <p className="fine">편차가 {percentOfBps(asset.toleranceBps)}를 넘으면 프로그램이 정산을 막습니다.</p>
    </section>
  );
}

function Issuer({ asset }: { asset: AssetView }) {
  const { run } = useApp();
  const ready = asset.reports.filter((r) => r.status === ReportStatus.Verified);
  const [adding, setAdding] = useState(false);
  return (
    <section className="party">
      <header>
        <h3>발행인</h3>
        <span>통과한 기간의 수익을 정산</span>
      </header>
      {ready.length === 0 && <p className="fine">정산을 기다리는 기간이 없습니다.</p>}
      {ready.map((r) => (
        <div className="task" key={r.index}>
          <div>
            <div>{period(r.start, r.end)}</div>
            <div className="fine">수익 {won(r.revenue)}</div>
          </div>
          <ActionButton
            label="정산"
            onRun={() => run("정산", () => settleReport(asset, r), `${won(r.revenue)}을 정산했습니다. 투자자 몫이 바로 쌓입니다`)}
          />
        </div>
      ))}
      <p className="fine">통과하지 못한 기간은 정산할 수 없습니다. 데모에서는 판매 대금이 들어온 것으로 보고 테스트 원화를 채웁니다.</p>
      <div className="actor-actions">
        <button className="btn plain" onClick={() => setAdding((v) => !v)}>
          {adding ? "등록 닫기" : "새 자산 등록"}
        </button>
      </div>
      {adding && <NewAsset onDone={() => setAdding(false)} />}
    </section>
  );
}

const templates = [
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
  },
];

function NewAsset({ onDone }: { onDone: () => void }) {
  const { run } = useApp();
  const [index, setIndex] = useState(0);
  const [name, setName] = useState(templates[0].name);
  const [units, setUnits] = useState(templates[0].totalUnits);
  const template = templates[index];
  return (
    <div className="new-asset">
      <div className="seg">
        {templates.map((t, i) => (
          <button
            key={t.label}
            className={i === index ? "on" : ""}
            onClick={() => {
              setIndex(i);
              setName(t.name);
              setUnits(t.totalUnits);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <label className="field">
        <span>자산 이름</span>
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>총 좌수 (1좌 10,000원)</span>
        <input type="number" value={units} onChange={(e) => setUnits(Math.max(1, Number(e.target.value)))} />
      </label>
      <p className="fine">
        투자자 {percentOfBps(template.investorShareBps)}, 허용 편차 {percentOfBps(template.toleranceBps)}. 발행, 보유 자격, 배당 계산은 모든 자산이 같은 규칙을 쓰고,
        실적을 무엇으로 대조하느냐만 유형마다 다릅니다.
      </p>
      <ActionButton
        label="등록하고 수익권 토큰 만들기"
        onRun={async () => {
          let createdId: bigint | undefined;
          const ok = await run(
            "자산 등록",
            async () => {
              const hash = await sha256Hex(JSON.stringify({ title: name, location: template.location }));
              const result = await clientFor("issuer").createAsset(
                {
                  assetType: template.assetType,
                  name,
                  location: template.location,
                  docHash: bytesOfHex(hash),
                  docUri: "",
                  unitPrice: 10_000,
                  totalUnits: units,
                  retailCapUnits: 2_000,
                  verifier: walletOf("verifier"),
                  reporter: walletOf("reporter"),
                  metricUnit: template.metricUnit,
                  toleranceBps: template.toleranceBps,
                  investorShareBps: template.investorShareBps,
                  splits: template.splits.map((s) => ({ recipient: walletOf(s.key), bps: s.bps, role: s.role })),
                },
                payoutMint,
              );
              createdId = result.id;
              return result.signature;
            },
            "자산을 등록했습니다. 앱에서 바로 청약할 수 있습니다",
          );
          if (ok) {
            onDone();
            if (createdId !== undefined) go(`/asset/${createdId}`);
          }
        }}
      />
    </div>
  );
}

function Operator(props: {
  asset: AssetView;
  records: { account: (typeof accounts)[number]; record: any }[];
  holders: { account: (typeof accounts)[number]; units: number }[];
}) {
  const { run } = useApp();
  const { asset, holders } = props;
  const kyc = clientFor("kyc");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("investorC");
  const [units, setUnits] = useState(10);
  const fromId = holders.some((h) => h.account.id === from) ? from : (holders[0]?.account.id ?? "");
  const stateOf = (record: any) =>
    !record ? "기록 없음" : record.status === InvestorStatus.Approved ? (record.class === InvestorClass.Professional ? "전문" : "일반") : "해제";

  return (
    <section className="party">
      <header>
        <h3>플랫폼 운영자</h3>
        <span>누가 보유할 수 있는지 관리</span>
      </header>
      <table className="mini">
        <tbody>
          {props.records.map(({ account, record }) => (
            <tr key={account.id}>
              <td>{account.label}</td>
              <td>{stateOf(record)}</td>
              <td className="r">
                <button className="link" onClick={() => run("자격 변경", () => kyc.setInvestor(walletOf(account.id), InvestorStatus.Approved, InvestorClass.Retail))}>
                  일반
                </button>
                <button className="link" onClick={() => run("자격 변경", () => kyc.setInvestor(walletOf(account.id), InvestorStatus.Approved, InvestorClass.Professional))}>
                  전문
                </button>
                <button className="link danger" onClick={() => run("자격 변경", () => kyc.setInvestor(walletOf(account.id), InvestorStatus.Revoked, record?.class ?? InvestorClass.Retail))}>
                  해제
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="force">
        <span className="fine">강제 이전 (법원 명령, 키 분실)</span>
        <div className="force-row">
          <select value={fromId} onChange={(e) => setFrom(e.target.value)}>
            {holders.map((h) => (
              <option key={h.account.id} value={h.account.id}>
                {h.account.label} {count(h.units)}좌
              </option>
            ))}
          </select>
          <span>→</span>
          <select value={to} onChange={(e) => setTo(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
          <input type="number" value={units} onChange={(e) => setUnits(Math.max(0, Number(e.target.value)))} />
          <ActionButton
            kind="danger"
            label="실행"
            disabled={!fromId || units <= 0 || fromId === to}
            onRun={() =>
              run(
                "강제 이전",
                async () => {
                  const hash = await sha256Hex(`forced transfer ${fromId} ${to} ${units}`);
                  return clientFor("admin").forceTransfer(asset.key, walletOf(fromId), walletOf(to), units, bytesOfHex(hash));
                },
                `${count(units)}좌를 강제 이전했습니다`,
              )
            }
          />
        </div>
      </div>
    </section>
  );
}

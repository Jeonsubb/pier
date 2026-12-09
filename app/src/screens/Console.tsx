import { EmptyNote } from "../visual/Mascot";
import { ReactNode, useRef, useState } from "react";
import { templateList } from "../api";
import { bps, clock, compactWon, count, dateTime, demandText, fullDay, metric, period, rangeText, units as unitsText, untilText, waitText, won } from "../format";
import { Icon, IconName } from "../icons";
import { AccountInfo, Asset, Status, attestedText, outstandingUnits, settledReports, stageOf, supplyMatches } from "../model";
import { useStore } from "../store";
import { MoneyFlow } from "../visual/MoneyFlow";
import { VerifyScene } from "../visual/VerifyScene";
import { reportExtras, reserveOf } from "../visual/extras";
import {
  ActivityRow,
  AsyncButton,
  Card,
  CloseButton,
  Hairline,
  LoadingOrError,
  Popover,
  Screen,
  SectionHeader,
  Sheet,
  StageChip,
  Thumb,
  TopBar,
  useNow,
} from "../ui";

type Role = "registrar" | "issuer" | "reporter" | "verifier" | "operator";

const roles: { key: Role; label: string }[] = [
  { key: "registrar", label: "전자등록기관" },
  { key: "issuer", label: "발행인" },
  { key: "reporter", label: "데이터 수집기" },
  { key: "verifier", label: "검증기관" },
  { key: "operator", label: "운영자" },
];

/** How many things are waiting for each role, for the badges on the role tabs. */
function pendingByRole(assets: Asset[], asset: Asset, now: number): Record<Role, number> {
  const stage = stageOf(asset, now);
  const reserve = reserveOf(asset);
  const slashable = reserve
    ? asset.reports.filter((r) => r.reference > 0 && r.deviationBps > asset.toleranceBps && r.status !== Status.flagged && !reportExtras(r).slashed).length
    : 0;
  return {
    registrar: assets.filter((a) => a.status === 0).length,
    issuer:
      asset.reports.filter((r) => r.status === Status.verified).length +
      (stage === "closing" ? 1 : 0) +
      (asset.status === 2 && now >= asset.maturityAt ? 1 : 0),
    reporter: 0,
    verifier: asset.waiting.submitted + asset.waiting.flagged + slashable,
    operator: 0,
  };
}

/**
 * What the institutions do: registrar, issuer, data collector, verifiers, operator.
 * In production each is a separate organisation with its own key. Here the keys are
 * trial keys, so one person can run the whole cycle, one role at a time.
 */
export function Console() {
  const { state } = useStore();
  const now = useNow();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<Role | null>(null);
  const first = useRef<Role | null>(null);
  const header = <TopBar title="기관 콘솔" backTo="/more" />;
  const asset = state ? (state.assets.find((a) => a.id === selectedId) ?? state.assets[0]) : undefined;
  if (!state || !asset) return <Screen header={header}><LoadingOrError /></Screen>;
  const pending = pendingByRole(state.assets, asset, now);
  // Open on the first role that has something to do, and stay there until the user picks another.
  if (first.current == null) first.current = roles.find((r) => pending[r.key] > 0)?.key ?? "reporter";
  const role = chosen ?? first.current;
  const holders = state.holders.find((h) => h.assetId === asset.id)?.holders ?? [];
  const items = state.activity.filter((a) => a.assetAddress == null || a.assetAddress === asset.address).slice(0, 6);
  return (
    <Screen header={header} tabbar={false}>
      <div className="role-tabs" role="tablist" aria-label="역할">
        {roles.map((r) => (
          <button
            key={r.key}
            role="tab"
            aria-selected={role === r.key}
            className={role === r.key ? "on" : ""}
            data-testid={`role-${r.key}`}
            onClick={() => setChosen(r.key)}
          >
            {r.label}
            {pending[r.key] > 0 && <span className="role-badge num">{pending[r.key]}</span>}
          </button>
        ))}
      </div>
      <div className="popover-anchor">
        <button className="asset-picker" onClick={() => setPicking((v) => !v)}>
          <Thumb asset={asset} size={32} />
          <span className="grow align-start ellipsis">{asset.name}</span>
          <StageChip asset={asset} />
          <Icon name="chevronUpDown" size={16} stroke={2.2} className="dim" />
        </button>
        {picking && (
          <Popover onClose={() => setPicking(false)}>
            {state.assets.map((a) => (
              <button
                key={a.id}
                className="menu-item"
                onClick={() => {
                  setSelectedId(a.id);
                  setPicking(false);
                }}
              >
                <span className="menu-check">{a.id === asset.id && <Icon name="check" size={16} stroke={2.4} />}</span>
                <span className="menu-text">
                  <strong>{a.name}</strong>
                  <small>
                    <StageChip asset={a} />
                  </small>
                </span>
              </button>
            ))}
          </Popover>
        )}
      </div>
      <FlowCard asset={asset} />
      {role === "registrar" && <RegistrarCard assets={state.assets} onSelect={setSelectedId} />}
      {role === "issuer" && <IssuerCard asset={asset} onCreated={() => setSelectedId(state.assets.length)} />}
      {role === "reporter" && <ReporterCard asset={asset} />}
      {role === "verifier" && <VerifierCard asset={asset} />}
      {role === "operator" && <OperatorCard asset={asset} accounts={state.accounts} holders={holders} />}
      <SectionHeader title="이 상품의 최근 기록" />
      <Card pad={16}>
        {items.length === 0 && <EmptyNote text="아직 기록이 없어요." />}
        {items.map((item) => (
          <ActivityRow key={item.signature} item={item} />
        ))}
      </Card>
      <p className="fineprint">
        실제 서비스에서는 기관마다 자기 키로 서명합니다. 체험판에서는 역할을 바꿔 가며 직접 실행해 볼 수 있어요.
      </p>
    </Screen>
  );
}

function FlowCard({ asset }: { asset: Asset }) {
  const now = useNow();
  const stage = stageOf(asset, now);
  const paid = settledReports(asset).reduce((s, r) => s + r.investorAmount, 0);
  const w = asset.waiting;
  const issuance: { title: string; figure: string; tone: string; active: boolean }[] = [
    { title: "서류", figure: `${asset.docs.length}건`, tone: "var(--ink)", active: true },
    { title: "심사", figure: stage === "draft" ? "대기" : "승인", tone: stage === "draft" ? "var(--warn)" : "var(--good)", active: true },
    {
      title: "청약",
      figure: stage === "draft" ? "-" : demandText(asset.unitsRequested, asset.totalUnits),
      tone: "var(--brand)",
      active: stage !== "draft",
    },
    {
      title: "배정",
      figure: stage === "cancelled" ? "취소" : stage === "closing" ? "대기" : stage === "offering" ? untilText(asset.offeringEnd, now) : "-",
      tone: stage === "cancelled" ? "var(--bad)" : stage === "closing" ? "var(--warn)" : "var(--sub)",
      active: stage !== "draft",
    },
  ];
  const redeemed = [
    { title: "정산", figure: `${settledReports(asset).length}건`, tone: "var(--brand)", active: true },
    { title: "배당", figure: compactWon(paid), tone: "var(--up)", active: true },
    { title: "상환", figure: compactWon(asset.redemptionAmount), tone: "var(--good)", active: true },
    { title: "소각", figure: `${count(asset.unitsRetired)}좌`, tone: "var(--ink)", active: true },
  ];
  const stages: { title: string; figure: string; tone: string; active: boolean }[] = stage === "redeemed" ? redeemed : stage !== "issued" ? issuance : [
    { title: "제출", figure: `${asset.reports.length}건`, tone: "var(--sub)", active: false },
    {
      title: "대조",
      figure: w.flagged > 0 ? `보류 ${w.flagged}` : `대기 ${w.submitted}`,
      tone: w.flagged > 0 ? "var(--warn)" : "var(--brand)",
      active: w.submitted > 0 || w.flagged > 0,
    },
    { title: "정산", figure: `대기 ${w.verified}`, tone: "var(--brand)", active: w.verified > 0 },
    { title: "배당", figure: compactWon(paid), tone: "var(--up)", active: false },
  ];
  return (
    <Card pad={16}>
      <div className="flow">
        {stages.map((s, i) => (
          <div key={s.title} className="flow-cell">
            {i > 0 && <Icon name="chevronRight" size={11} stroke={2.8} className="flow-arrow" />}
            <div className="flow-stage">
              <span>{s.title}</span>
              <strong
                className="num"
                style={{
                  color: s.active || (stage === "issued" && i === 3) ? s.tone : i === 0 ? "var(--ink)" : "var(--dim)",
                  fontSize: s.figure.length > 8 ? 12.5 : undefined,
                }}
              >
                {s.figure}
              </strong>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function PartyCard({ icon, title, subtitle, children }: { icon: IconName; title: string; subtitle: string; children: ReactNode }) {
  return (
    <Card pad={18}>
      <div className="party-head">
        <span className="party-icon">
          <Icon name={icon} size={19} stroke={1.9} />
        </span>
        <div>
          <h3 className="heading">{title}</h3>
          <p className="caption dim">{subtitle}</p>
        </div>
      </div>
      <div className="party-body">{children}</div>
    </Card>
  );
}

function TaskRow({ title, detail, warn, children }: { title: string; detail: string; warn?: boolean; children: ReactNode }) {
  return (
    <div className={`task-row ${warn ? "warn" : ""}`}>
      <div className="grow min0">
        <strong>{title}</strong>
        <p>{detail}</p>
      </div>
      {children}
    </div>
  );
}

const Footnote = ({ children }: { children: ReactNode }) => <p className="footnote">{children}</p>;

function ReporterCard({ asset }: { asset: Asset }) {
  const { act, request, show } = useStore();
  const issued = asset.status === 2;
  // Changing a figure after the meter signed is meant to fail: show the refusal as the expected outcome.
  const tamper = async () => {
    const r = await request("process/submit", { assetId: asset.id, tamper: true });
    if (r.ok) show(r.text, "warn", r.explorer);
    else show(`예상대로 거부됐어요: ${r.error}`, "warn");
  };
  return (
    <PartyCard icon="gauge" title="데이터 수집기" subtitle="계량기가 서명한 실적을 기간마다 체인에 제출합니다">
      <div className="button-row">
        <AsyncButton className="pill pill-brand" disabled={!issued} onClick={() => act("process/submit", { assetId: asset.id, inflate: false })}>
          다음 실적 제출
        </AsyncButton>
        <AsyncButton disabled={!issued} onClick={() => act("process/submit", { assetId: asset.id, inflate: true })}>부풀린 실적 제출</AsyncButton>
        <AsyncButton className="pill pill-danger" disabled={!issued} onClick={tamper}>값 바꿔 제출</AsyncButton>
      </div>
      {!issued && <Footnote>발행이 끝나 운용 중인 상품만 실적을 낼 수 있어요.</Footnote>}
      <Footnote>
        계량기 키로 서명한 값과 원본 자료의 해시가 함께 기록돼요. 부풀린 값은 계량기가 서명했어도 다음 단계의 대조에서 걸리고,
        서명한 뒤에 값을 바꾸면 프로그램이 아예 받지 않아요. 아직 끝나지 않은 기간이나 이미 낸 기간도 받지 않아요.
      </Footnote>
    </PartyCard>
  );
}

function VerifierCard({ asset }: { asset: Asset }) {
  const { act, request, show } = useStore();
  const [sceneOf, setSceneOf] = useState<number | null>(null);
  const waiting = asset.reports.filter((r) => r.status === Status.submitted);
  const flagged = asset.reports.filter((r) => r.status === Status.flagged);
  const reserve = reserveOf(asset);
  // Over-reported periods the reserve has not paid for yet (a correction or rejection normally does it at once).
  const slashable = reserve
    ? asset.reports.filter((r) => r.reference > 0 && r.deviationBps > asset.toleranceBps && r.status !== Status.flagged && !reportExtras(r).slashed)
    : [];
  // Runs a verifier action and then shows what the program saw.
  const runAndShow = async (name: string, body: Record<string, unknown>, index: number) => {
    const r = await request(name, body);
    if (r.ok) show(r.text, r.warn ? "warn" : "ok", r.explorer);
    else show(r.error, "error");
    if (r.ok) setSceneOf(index);
  };
  return (
    <PartyCard icon="seal" title="검증기관" subtitle={`독립 자료로 기준값을 내 실적과 대조합니다. ${asset.verifiers.length}곳 중 ${asset.quorum}곳이 확인해야 해요`}>
      {waiting.length === 0 && flagged.length === 0 && <Footnote>대조를 기다리는 실적이 없어요.</Footnote>}
      {waiting.map((r) => (
        <TaskRow
          key={r.index}
          title={period(r.start, r.end)}
          detail={`보고 ${metric(r.metric, asset.metricUnit)} · 검증기관 ${attestedText(asset, r)}${r.meterSigned ? " · 계량기 서명 확인" : ""}`}
        >
          <AsyncButton className="pill pill-brand" onClick={() => runAndShow("process/verify", { assetId: asset.id, index: r.index }, r.index)}>
            대조
          </AsyncButton>
        </TaskRow>
      ))}
      {flagged.map((r) => (
        <TaskRow
          key={r.index}
          warn
          title={`${period(r.start, r.end)} 보류`}
          detail={`보고 ${metric(r.metric, asset.metricUnit)} · 기준 ${metric(r.reference, asset.metricUnit)} · 편차 ${bps(r.deviationBps)}`}
        >
          <div className="stack-buttons">
            <AsyncButton className="pill pill-brand" onClick={() => runAndShow("process/resolve", { assetId: asset.id, index: r.index, approve: true }, r.index)}>
              고쳐 승인
            </AsyncButton>
            <AsyncButton className="pill pill-danger" onClick={() => runAndShow("process/resolve", { assetId: asset.id, index: r.index, approve: false }, r.index)}>
              반려
            </AsyncButton>
          </div>
        </TaskRow>
      ))}
      {slashable.map((r) => (
        <TaskRow key={`s${r.index}`} warn title={`${period(r.start, r.end)} 과다 보고`} detail={`편차 ${bps(r.deviationBps)} · 운용사 보증금에서 투자자에게 넘길 수 있어요`}>
          <AsyncButton className="pill pill-danger" onClick={() => runAndShow("process/slash", { assetId: asset.id, index: r.index }, r.index)}>
            보증금 몰수
          </AsyncButton>
        </TaskRow>
      ))}
      {sceneOf != null && <SceneSheet asset={asset} index={sceneOf} onClose={() => setSceneOf(null)} />}
      <Footnote>
        대조를 누르면 {asset.verifiers.slice(0, asset.quorum).join("·")}가 각자 기준값을 계산해 서명해요. {asset.verifiers.length}곳 중{" "}
        {asset.quorum}곳이 모이면 결과가 나오고, 편차가 {bps(asset.toleranceBps)}를 넘으면 정산이 막혀요. 고쳐 승인과 반려도 {asset.quorum}곳이
        함께 서명해야 해요.
      </Footnote>
    </PartyCard>
  );
}

function IssuerCard({ asset, onCreated }: { asset: Asset; onCreated: () => void }) {
  const { act, request, show } = useStore();
  const [flowOf, setFlowOf] = useState<number | null>(null);
  const settle = async (index: number) => {
    const r = await request("process/settle", { assetId: asset.id, index });
    if (r.ok) {
      show(r.text, "ok", r.explorer);
      setFlowOf(index);
    } else show(r.error, "error");
  };
  const now = useNow();
  const [creating, setCreating] = useState(false);
  const ready = asset.reports.filter((r) => r.status === Status.verified);
  const stage = stageOf(asset, now);
  return (
    <PartyCard icon="bank" title="발행인" subtitle="상품을 등록하고, 검증을 통과한 기간의 수익을 넣어 정산합니다">
      {(stage === "offering" || stage === "closing" || stage === "upcoming") && (
        <TaskRow
          title="청약 마감·배정"
          detail={`청약 ${count(asset.unitsRequested)} / ${unitsText(asset.totalUnits)} · 최소 ${unitsText(asset.minUnits)} · ${asset.subscriberCount}명`}
          warn={stage === "closing"}
        >
          <AsyncButton
            className="pill pill-brand"
            disabled={stage !== "closing"}
            onClick={() => act("process/finalize", { assetId: asset.id })}
          >
            {stage === "closing" ? "마감·배정" : untilText(asset.offeringEnd, now).replace("남음", "후")}
          </AsyncButton>
        </TaskRow>
      )}
      {(stage === "offering" || stage === "closing" || stage === "upcoming") && (
        <Footnote>
          청약 기간({dateTime(asset.offeringEnd)} 마감)이 끝나야 마감할 수 있어요. 최소 모집에 못 미치면 발행을 취소하고 전액 환불하고,
          모집 수량을 넘으면 비율대로 나눠 배정한 뒤 차액을 환불해요. 마감은 누구나 실행할 수 있게 열어 뒀어요.
        </Footnote>
      )}
      {stage === "draft" && <Footnote>전자등록기관의 발행 심사를 기다리고 있어요.</Footnote>}
      {stage === "issued" && ready.length === 0 && <Footnote>정산을 기다리는 기간이 없어요.</Footnote>}
      {ready.map((r) => (
        <TaskRow key={r.index} title={period(r.start, r.end)} detail={`수익 ${won(r.revenue)}`}>
          <AsyncButton className="pill pill-brand" onClick={() => settle(r.index)}>
            정산
          </AsyncButton>
        </TaskRow>
      ))}
      {stage === "issued" && !reserveOf(asset) && (
        <TaskRow title="운용사 실적 보증금" detail="정산 때마다 운용사 몫의 50%를 묶어 두고, 과다 보고가 잡히면 투자자에게 넘겨요">
          <AsyncButton onClick={() => act("process/init-reserve", { assetId: asset.id, bps: 5_000 })}>개설</AsyncButton>
        </TaskRow>
      )}
      {stage === "redeemed" && (reserveOf(asset)?.balance ?? 0) > 0 && (
        <TaskRow title="운용사 보증금 반환" detail={`만기까지 문제가 없어 남은 ${won(reserveOf(asset)!.balance)}을 돌려줘요`}>
          <AsyncButton onClick={() => act("process/release-reserve", { assetId: asset.id })}>반환</AsyncButton>
        </TaskRow>
      )}
      {stage === "issued" && (
        <Footnote>통과하지 못한 기간은 정산할 수 없어요. 체험판에서는 판매 대금이 들어온 것으로 보고 테스트 원화로 정산합니다.</Footnote>
      )}
      {(stage === "issued" || stage === "redeemed") && <MaturityTasks asset={asset} />}
      <div>
        <button className="pill pill-soft with-icon" onClick={() => setCreating(true)}>
          <Icon name="plus" size={15} stroke={2.4} />새 상품 등록
        </button>
      </div>
      {creating && <NewAssetSheet onClose={() => setCreating(false)} onCreated={onCreated} />}
      {flowOf != null && <FlowSheet asset={asset} index={flowOf} onClose={() => setFlowOf(null)} />}
    </PartyCard>
  );
}

/** Maturity: pay the final amount to all units, then retire the tokens. */
function MaturityTasks({ asset }: { asset: Asset }) {
  const { act } = useStore();
  const now = useNow();
  const outstanding = outstandingUnits(asset);
  const [perUnit, setPerUnit] = useState(5_000);
  const matured = now >= asset.maturityAt;
  if (asset.status === 4) {
    return (
      <>
        <Hairline style={{ margin: "4px 0" }} />
        <TaskRow
          title="수익권 소각"
          detail={`상환 ${won(asset.redemptionAmount)} · 소각 ${unitsText(asset.unitsRetired)} · 남은 ${unitsText(outstanding)}`}
        >
          <AsyncButton disabled={outstanding <= 0} onClick={() => act("process/retire", { assetId: asset.id })}>
            {outstanding > 0 ? "소각" : "완료"}
          </AsyncButton>
        </TaskRow>
        <Footnote>상환이 끝난 수익권은 소각해요. 소각해도 받을 배당은 그대로 남고, 토큰 총량은 0이 됩니다.</Footnote>
      </>
    );
  }
  return (
    <>
      <Hairline style={{ margin: "4px 0" }} />
      <TaskRow
        title="만기 상환"
        detail={`만기 ${asset.maturityAt - now > 86_400 * 30 ? fullDay(asset.maturityAt) : dateTime(asset.maturityAt)} · 1좌당 ${won(perUnit)} × ${unitsText(outstanding)} = ${won(perUnit * outstanding)}`}
        warn={matured}
      >
        <AsyncButton
          className="pill pill-brand"
          disabled={!matured}
          onClick={() => act("process/redeem", { assetId: asset.id, amount: perUnit * outstanding })}
        >
          {matured ? "상환" : waitText(asset.maturityAt, now)}
        </AsyncButton>
      </TaskRow>
      <div className="select-row">
        <span>1좌당 상환금</span>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <strong className="num">{won(perUnit)}</strong>
          <div className="stepper">
            <button aria-label="줄이기" onClick={() => setPerUnit((v) => Math.max(0, v - 1_000))}>−</button>
            <button aria-label="늘리기" onClick={() => setPerUnit((v) => Math.min(20_000, v + 1_000))}>+</button>
          </div>
        </div>
      </div>
      <Footnote>
        만기가 되면 설비 잔존가치 같은 마지막 금액을 넣고, 보유 좌수대로 나눠요. 상환 뒤에는 실적 제출, 이전, 매매가 막힙니다.
        {!matured && ` 만기 전에는 프로그램이 받지 않아요(${fullDay(asset.maturityAt)}).`}
      </Footnote>
    </>
  );
}

/** Plays the registrar: reviews filings before an offering opens, and checks token supply against the register. */
function RegistrarCard({ assets, onSelect }: { assets: Asset[]; onSelect: (id: number) => void }) {
  const { act } = useStore();
  const drafts = assets.filter((a) => a.status === 0);
  const issued = assets.filter((a) => a.status === 2 || a.status === 4);
  return (
    <PartyCard icon="stamp" title="전자등록기관" subtitle="서류를 심사해 발행을 승인하고, 토큰 총량을 장부와 맞춰 봅니다">
      <strong className="row-title-15">발행 심사</strong>
      {drafts.length === 0 && <Footnote>심사를 기다리는 상품이 없어요.</Footnote>}
      {drafts.map((a) => (
        <TaskRow
          key={a.id}
          title={a.name}
          detail={`서류 ${a.docs.length}건 · 청약 ${rangeText(a.offeringStart, a.offeringEnd)} · 모집 ${unitsText(a.totalUnits)}`}
        >
          <AsyncButton
            className="pill pill-brand"
            onClick={async () => {
              if (await act("process/approve", { assetId: a.id })) onSelect(a.id);
            }}
          >
            심사 승인
          </AsyncButton>
        </TaskRow>
      ))}
      <Hairline style={{ margin: "4px 0" }} />
      <strong className="row-title-15">총량 대사</strong>
      {issued.map((a) => (
        <TaskRow
          key={a.id}
          title={a.name}
          warn={!supplyMatches(a)}
          detail={`장부 ${count(outstandingUnits(a))}좌${a.unitsRetired > 0 ? `(소각 ${count(a.unitsRetired)} 제외)` : ""} · 토큰 ${a.mintSupply == null ? "-" : count(a.mintSupply)}좌 · ${
            a.supplyChecks > 0 ? `마지막 확인 ${clock(a.supplyCheckedAt)}` : "확인 기록 없음"
          }`}
        >
          <AsyncButton onClick={() => act("process/attest", { assetId: a.id })}>대사</AsyncButton>
        </TaskRow>
      ))}
      <Footnote>
        실제 제도에서 전자등록기관(한국예탁결제원)이 하는 발행 심사와 총량 관리를 맡아요. 서류 해시가 없는 상품은 승인되지 않고,
        토큰 수량이 장부와 다르면 대사가 실패해요.
      </Footnote>
    </PartyCard>
  );
}

const maturities = [
  { label: "마감 10분 뒤 (체험용)", minutes: 10 },
  { label: "20년", minutes: 20 * 365 * 24 * 60 },
];

const periods = [
  { label: "3분 (체험용)", minutes: 3 },
  { label: "1일", minutes: 1_440 },
  { label: "7일", minutes: 10_080 },
];

function NewAssetSheet({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { act } = useStore();
  const [templateId, setTemplateId] = useState(0);
  const [minutes, setMinutes] = useState(3);
  const [maturityMinutes, setMaturityMinutes] = useState(10);
  const [name, setName] = useState(templateList[0]?.name ?? "");
  const [totalUnits, setTotalUnits] = useState(templateList[0]?.totalUnits ?? 36_000);
  const pick = (id: number) => {
    setTemplateId(id);
    const t = templateList.find((x) => x.id === id);
    if (t) {
      setName(t.name);
      setTotalUnits(t.totalUnits);
    }
  };
  return (
    <Sheet size="medium" onClose={onClose} title="새 상품 등록" leading={<CloseButton onClick={onClose} />} trailing={<span style={{ width: 36 }} />}>
      <div className="sheet-scroll" style={{ padding: "8px 20px 28px" }}>
        <div className="segmented wide">
          {templateList.map((t) => (
            <button key={t.id} className={templateId === t.id ? "on" : ""} onClick={() => pick(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <label className="field">
          <span>상품 이름</span>
          <input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} />
        </label>
        <div className="stepper-box" style={{ marginTop: 12 }}>
          <span className="label sub">총 좌수</span>
          <span className="grow" />
          <strong className="num" style={{ marginRight: 12 }}>{unitsText(totalUnits)}</strong>
          <div className="stepper">
            <button aria-label="줄이기" onClick={() => setTotalUnits((u) => Math.max(1_000, u - 1_000))}>−</button>
            <button aria-label="늘리기" onClick={() => setTotalUnits((u) => Math.min(1_000_000, u + 1_000))}>+</button>
          </div>
        </div>
        <p className="label-medium sub" style={{ marginTop: 16 }}>청약 기간</p>
        <div className="segmented wide" style={{ marginTop: 8 }}>
          {periods.map((p) => (
            <button key={p.minutes} className={minutes === p.minutes ? "on" : ""} onClick={() => setMinutes(p.minutes)}>
              {p.label}
            </button>
          ))}
        </div>
        <p className="label-medium sub" style={{ marginTop: 16 }}>만기</p>
        <div className="segmented wide" style={{ marginTop: 8 }}>
          {maturities.map((m) => (
            <button key={m.minutes} className={maturityMinutes === m.minutes ? "on" : ""} onClick={() => setMaturityMinutes(m.minutes)}>
              {m.label}
            </button>
          ))}
        </div>
        <p className="caption dim prose-tight" style={{ marginTop: 10 }}>
          1좌 10,000원, 최소 모집 60%. 검증기관 3곳 중 2곳 확인, 계량기 키는 체험용으로 만들어요. 증권신고서, 투자설명서, 실사 보고서, 계약서의 해시를 기록하고 수익권 토큰을 만들 준비를
          해요. 등록하면 전자등록기관의 발행 심사를 기다립니다. 청약 기간은 등록한 때부터 계산되니, 3분으로 등록했다면 바로 심사
          승인을 눌러 주세요.
        </p>
        <AsyncButton
          className="fill-button"
          disabled={!name.trim()}
          onClick={async () => {
            if (await act("process/new-asset", { template: templateId, name, totalUnits, minutes, maturityMinutes })) {
              onCreated();
              onClose();
            }
          }}
        >
          서류 등록하고 심사 요청
        </AsyncButton>
      </div>
    </Sheet>
  );
}

function OperatorCard({ asset, accounts, holders }: { asset: Asset; accounts: AccountInfo[]; holders: { id: string; label: string; units: number }[] }) {
  const { act } = useStore();
  const [lockFor, setLockFor] = useState("");
  const [lockUnits, setLockUnits] = useState(100);
  const lockTarget = holders.some((h) => h.id === lockFor) ? lockFor : (holders[0]?.id ?? "");
  const lockHeld = holders.find((h) => h.id === lockTarget)?.units ?? 0;
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("investorC");
  const [units, setUnits] = useState(10);
  const source = holders.some((h) => h.id === from) ? from : (holders[0]?.id ?? "");
  const set = (account: string, approved: boolean, professional: boolean) => {
    setMenuFor(null);
    void act("process/investor", { account, approved, professional });
  };
  return (
    <PartyCard icon="shield" title="플랫폼 운영자" subtitle="보유 자격을 관리하고, 법적 사유가 있을 때 이전과 처분을 제한합니다">
      <div>
        {accounts.map((a) => (
          <div key={a.id} className="operator-row">
            <div className="grow min0">
              <strong>{a.label}</strong>
              <p style={{ color: a.approved ? "var(--dim)" : "var(--warn)" }}>{a.status}</p>
            </div>
            <div className="popover-anchor">
              <button className="pill pill-soft" onClick={() => setMenuFor(menuFor === a.id ? null : a.id)}>
                변경
              </button>
              {menuFor === a.id && (
                <Popover align="end" onClose={() => setMenuFor(null)}>
                  <button className="menu-item plain" onClick={() => set(a.id, true, false)}>일반투자자로 승인</button>
                  <button className="menu-item plain" onClick={() => set(a.id, true, true)}>전문투자자로 승인</button>
                  <button className="menu-item plain danger" onClick={() => set(a.id, false, a.professional ?? false)}>자격 해제</button>
                </Popover>
              )}
            </div>
          </div>
        ))}
      </div>
      <Hairline style={{ margin: "4px 0" }} />
      <strong className="row-title-15">강제 이전</strong>
      <Footnote>법원 명령이나 키 분실처럼 보유자 서명 없이 옮겨야 할 때만 써요. 사유의 해시가 함께 기록됩니다.</Footnote>
      <label className="select-row">
        <span>보내는 계좌</span>
        <select value={source} onChange={(e) => setFrom(e.target.value)}>
          {holders.length === 0 && <option value="">보유자 없음</option>}
          {holders.map((h) => (
            <option key={h.id} value={h.id}>
              {h.label} · {unitsText(h.units)}
            </option>
          ))}
        </select>
      </label>
      <label className="select-row">
        <span>받는 계좌</span>
        <select value={to} onChange={(e) => setTo(e.target.value)}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
      </label>
      <div className="select-row">
        <strong className="num">{unitsText(units)}</strong>
        <div className="stepper">
          <button aria-label="줄이기" onClick={() => setUnits((u) => Math.max(10, u - 10))}>−</button>
          <button aria-label="늘리기" onClick={() => setUnits((u) => Math.min(100_000, u + 10))}>+</button>
        </div>
      </div>
      <div>
        <AsyncButton
          className="pill pill-danger"
          disabled={!source || source === to}
          onClick={() => act("process/force", { assetId: asset.id, from: source, to, units })}
        >
          강제 이전 실행
        </AsyncButton>
      </div>
      <Hairline style={{ margin: "4px 0" }} />
      <strong className="row-title-15">처분제한</strong>
      <Footnote>질권 설정이나 압류처럼 처분을 막아야 할 때 써요. 제한된 수량은 배당은 계속 받지만 이전할 수 없어요. 0좌로 두면 해제돼요.</Footnote>
      <label className="select-row">
        <span>대상 계좌</span>
        <select value={lockTarget} onChange={(e) => setLockFor(e.target.value)}>
          {holders.length === 0 && <option value="">보유자 없음</option>}
          {holders.map((h) => (
            <option key={h.id} value={h.id}>
              {h.label} · {unitsText(h.units)}
            </option>
          ))}
        </select>
      </label>
      <div className="select-row">
        <strong className="num">{unitsText(Math.min(lockUnits, lockHeld))}</strong>
        <div className="stepper">
          <button aria-label="줄이기" onClick={() => setLockUnits((u) => Math.max(0, Math.min(u, lockHeld) - 100))}>−</button>
          <button aria-label="늘리기" onClick={() => setLockUnits((u) => Math.min(lockHeld, u + 100))}>+</button>
        </div>
      </div>
      <div>
        <AsyncButton
          className="pill pill-soft"
          disabled={!lockTarget || asset.status !== 2}
          onClick={() => act("process/restrict", { assetId: asset.id, account: lockTarget, units: Math.min(lockUnits, lockHeld) })}
        >
          {Math.min(lockUnits, lockHeld) > 0 ? "처분제한 등록" : "처분제한 해제"}
        </AsyncButton>
      </div>
    </PartyCard>
  );
}

/** What the program saw when it judged a report. */
function SceneSheet({ asset, index, onClose }: { asset: Asset; index: number; onClose: () => void }) {
  const { asset: find } = useStore();
  const current = find(asset.id) ?? asset;
  const report = current.reports.find((r) => r.index === index);
  return (
    <Sheet size="large" onClose={onClose} title={report ? `${period(report.start, report.end)} 대조 결과` : "대조 결과"} trailing={<CloseButton onClick={onClose} />}>
      <div className="sheet-scroll" style={{ padding: "8px 20px 28px" }}>{report && <VerifyScene asset={current} report={report} />}</div>
    </Sheet>
  );
}

/** Where the revenue of a period that was just settled went. */
function FlowSheet({ asset, index, onClose }: { asset: Asset; index: number; onClose: () => void }) {
  const { state, asset: find } = useStore();
  const current = find(asset.id) ?? asset;
  const report = current.reports.find((r) => r.index === index);
  const holders = state?.holders.find((h) => h.assetId === asset.id)?.holders ?? [];
  return (
    <Sheet size="medium" onClose={onClose} title={report ? `${period(report.start, report.end)} 정산` : "정산"} trailing={<CloseButton onClick={onClose} />}>
      <div className="sheet-scroll" style={{ padding: "8px 20px 28px" }}>
        {report && report.status === Status.settled ? (
          <>
            <p className="caption-13 dim" style={{ marginBottom: 8 }}>
              수익 {won(report.revenue)}이 정해진 비율대로 나뉘고, 투자자 몫은 보유 좌수만큼 각 계좌에 쌓였어요.
            </p>
            <MoneyFlow asset={current} report={report} holders={holders} />
          </>
        ) : (
          <p className="label dim">정산 결과를 읽는 중이에요.</p>
        )}
      </div>
    </Sheet>
  );
}

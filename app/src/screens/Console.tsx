import { ReactNode, useState } from "react";
import { templateList } from "../api";
import { bps, compactWon, metric, period, units as unitsText, won } from "../format";
import { Icon, IconName } from "../icons";
import { AccountInfo, Asset, Status, settledReports } from "../model";
import { useStore } from "../store";
import { ActivityRow, AsyncButton, Card, CloseButton, Hairline, LoadingOrError, Popover, Screen, SectionHeader, Sheet, Thumb, TopBar } from "../ui";

/**
 * Controls of the other participants: data collector, verifier, issuer, operator.
 * In production these are separate organisations with their own keys. Here they
 * are demo keys, so one person can run the whole cycle and watch the investor side react.
 */
export function Console() {
  const { state } = useStore();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const header = <TopBar title="데모 콘솔" backTo="/more" />;
  const asset = state ? (state.assets.find((a) => a.id === selectedId) ?? state.assets[0]) : undefined;
  if (!state || !asset) return <Screen header={header}><LoadingOrError /></Screen>;
  const holders = state.holders.find((h) => h.assetId === asset.id)?.holders ?? [];
  const items = state.activity.filter((a) => a.assetAddress == null || a.assetAddress === asset.address).slice(0, 12);
  return (
    <Screen header={header}>
      <p className="caption-13 dim" style={{ padding: "0 4px" }}>실제 서비스에서는 기관마다 따로 하는 일을 여기서 직접 실행해 볼 수 있어요.</p>
      <div className="popover-anchor">
        <button className="asset-picker" onClick={() => setPicking((v) => !v)}>
          <Thumb asset={asset} size={32} />
          <span className="grow align-start ellipsis">{asset.name}</span>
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
                </span>
              </button>
            ))}
          </Popover>
        )}
      </div>
      <FlowCard asset={asset} />
      <ReporterCard asset={asset} />
      <VerifierCard asset={asset} />
      <IssuerCard asset={asset} />
      <OperatorCard asset={asset} accounts={state.accounts} holders={holders} />
      <SectionHeader title="기록" />
      <Card pad={16}>
        {items.length === 0 && <p className="label dim">아직 기록이 없어요.</p>}
        {items.map((item) => (
          <ActivityRow key={item.signature} item={item} />
        ))}
      </Card>
    </Screen>
  );
}

function FlowCard({ asset }: { asset: Asset }) {
  const paid = settledReports(asset).reduce((s, r) => s + r.investorAmount, 0);
  const w = asset.waiting;
  const stages: { title: string; figure: string; tone: string; active: boolean }[] = [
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
                  color: s.active || i === 3 ? s.tone : i === 0 ? "var(--ink)" : "var(--dim)",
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
  const { act } = useStore();
  return (
    <PartyCard icon="gauge" title="데이터 수집기" subtitle="설비 실적을 기간별로 제출">
      <div className="button-row">
        <AsyncButton className="pill pill-brand" onClick={() => act("process/submit", { assetId: asset.id, inflate: false })}>
          다음 실적 제출
        </AsyncButton>
        <AsyncButton onClick={() => act("process/submit", { assetId: asset.id, inflate: true })}>부풀린 실적 제출</AsyncButton>
      </div>
      <Footnote>
        원본 자료의 해시가 함께 기록돼요. 부풀린 값을 넣으면 다음 단계에서 어떻게 걸리는지 볼 수 있습니다. 아직 끝나지 않은 기간이나
        이미 낸 기간은 프로그램이 받지 않아요.
      </Footnote>
    </PartyCard>
  );
}

function VerifierCard({ asset }: { asset: Asset }) {
  const { act } = useStore();
  const waiting = asset.reports.filter((r) => r.status === Status.submitted);
  const flagged = asset.reports.filter((r) => r.status === Status.flagged);
  return (
    <PartyCard icon="seal" title="검증기관" subtitle="독립 자료로 계산한 기준값과 대조">
      {waiting.length === 0 && flagged.length === 0 && <Footnote>대조를 기다리는 실적이 없어요.</Footnote>}
      {waiting.map((r) => (
        <TaskRow key={r.index} title={period(r.start, r.end)} detail={`보고 ${metric(r.metric, asset.metricUnit)}`}>
          <AsyncButton className="pill pill-brand" onClick={() => act("process/verify", { assetId: asset.id, index: r.index })}>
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
            <AsyncButton className="pill pill-brand" onClick={() => act("process/resolve", { assetId: asset.id, index: r.index, approve: true })}>
              고쳐 승인
            </AsyncButton>
            <AsyncButton className="pill pill-danger" onClick={() => act("process/resolve", { assetId: asset.id, index: r.index, approve: false })}>
              반려
            </AsyncButton>
          </div>
        </TaskRow>
      ))}
      <Footnote>편차가 {bps(asset.toleranceBps)}를 넘으면 프로그램이 정산을 막아요.</Footnote>
    </PartyCard>
  );
}

function IssuerCard({ asset }: { asset: Asset }) {
  const { act } = useStore();
  const [creating, setCreating] = useState(false);
  const ready = asset.reports.filter((r) => r.status === Status.verified);
  return (
    <PartyCard icon="bank" title="발행인" subtitle="통과한 기간의 수익을 정산">
      {ready.length === 0 && <Footnote>정산을 기다리는 기간이 없어요.</Footnote>}
      {ready.map((r) => (
        <TaskRow key={r.index} title={period(r.start, r.end)} detail={`수익 ${won(r.revenue)}`}>
          <AsyncButton className="pill pill-brand" onClick={() => act("process/settle", { assetId: asset.id, index: r.index })}>
            정산
          </AsyncButton>
        </TaskRow>
      ))}
      <Footnote>통과하지 못한 기간은 정산할 수 없어요. 데모에서는 판매 대금이 들어온 것으로 보고 테스트 원화를 채웁니다.</Footnote>
      <div>
        <button className="pill pill-soft with-icon" onClick={() => setCreating(true)}>
          <Icon name="plus" size={15} stroke={2.4} />새 상품 등록
        </button>
      </div>
      {creating && <NewAssetSheet onClose={() => setCreating(false)} />}
    </PartyCard>
  );
}

function NewAssetSheet({ onClose }: { onClose: () => void }) {
  const { act } = useStore();
  const [templateId, setTemplateId] = useState(0);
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
        <p className="caption dim prose-tight" style={{ marginTop: 10 }}>
          1좌 10,000원. 발행, 보유 자격, 배당 계산은 모든 상품이 같은 규칙을 쓰고, 실적을 무엇으로 대조하느냐만 유형마다 달라요.
        </p>
        <AsyncButton
          className="fill-button"
          disabled={!name.trim()}
          onClick={async () => {
            if (await act("process/new-asset", { template: templateId, name, totalUnits })) onClose();
          }}
        >
          등록하고 수익권 토큰 만들기
        </AsyncButton>
      </div>
    </Sheet>
  );
}

function OperatorCard({ asset, accounts, holders }: { asset: Asset; accounts: AccountInfo[]; holders: { id: string; label: string; units: number }[] }) {
  const { act } = useStore();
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
    <PartyCard icon="shield" title="플랫폼 운영자" subtitle="누가 보유할 수 있는지 관리">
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
    </PartyCard>
  );
}

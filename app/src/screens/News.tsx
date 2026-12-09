import { EmptyNote } from "../visual/Mascot";
import { count, dayHeading, demandText, untilText, day, compactWon } from "../format";
import { Icon } from "../icons";
import { Activity, Asset, pendingCount, settledReports, stageOf, stageOrder } from "../model";
import { go, useStore } from "../store";
import { ActivityRow, Card, LoadingOrError, Screen, SectionHeader, StageChip, Thumb, TopBar, useNow } from "../ui";

/** What happened to the products: reports, checks, settlements and payouts. */
export function News() {
  const { state } = useStore();
  const header = <TopBar title="소식" />;
  if (!state) return <Screen header={header}><LoadingOrError /></Screen>;
  const days: { heading: string; items: Activity[] }[] = [];
  for (const item of state.activity) {
    const heading = dayHeading(item.time);
    const last = days[days.length - 1];
    if (last && last.heading === heading) last.items.push(item);
    else days.push({ heading, items: [item] });
  }
  return (
    <Screen header={header}>
      <SectionHeader title="상품 현황" />
      {[...state.assets]
        .sort((a, b) => stageOrder[stageOf(a)] - stageOrder[stageOf(b)] || a.id - b.id)
        .map((a) => (
          <PipelineCard key={a.id} asset={a} />
        ))}
      <SectionHeader title="최근 기록" />
      {state.activity.length === 0 && (
        <Card>
          <EmptyNote text="아직 기록이 없어요." />
        </Card>
      )}
      {days.map((d) => (
        <Card key={d.heading} pad={16}>
          <p className="day-heading">{d.heading}</p>
          {d.items.map((item) => (
            <ActivityRow key={item.signature} item={item} />
          ))}
        </Card>
      ))}
    </Screen>
  );
}

/**
 * Where each product stands. Before issuance: filing, subscriptions and the close.
 * After issuance: reports between submission and payout.
 */
export function PipelineCard({ asset, compact }: { asset: Asset; compact?: boolean }) {
  const now = useNow();
  const stage = stageOf(asset, now);
  const pending = pendingCount(asset);
  const minPct = Math.round((asset.minUnits / Math.max(1, asset.totalUnits)) * 100);
  let subtitle: string;
  let cells: { label: string; value: string; tone?: string }[];
  if (stage === "issued") {
    subtitle = pending === 0 ? "제출된 실적이 모두 정산됐어요" : `처리 중인 실적 ${pending}건`;
    cells = [
      { label: "검증 대기", value: String(asset.waiting.submitted), tone: asset.waiting.submitted > 0 ? "var(--sub)" : undefined },
      { label: "확인 필요", value: String(asset.waiting.flagged), tone: asset.waiting.flagged > 0 ? "var(--warn)" : undefined },
      { label: "정산 대기", value: String(asset.waiting.verified), tone: asset.waiting.verified > 0 ? "var(--good)" : undefined },
      { label: "정산 완료", value: String(settledReports(asset).length), tone: "var(--brand)" },
    ];
  } else if (stage === "redeemed") {
    subtitle = `${day(asset.redeemedAt)} 만기 상환을 마쳤어요`;
    cells = [
      { label: "정산 완료", value: String(settledReports(asset).length), tone: "var(--brand)" },
      { label: "상환금", value: asset.redemptionAmount >= 10_000 ? `${count(Math.round(asset.redemptionAmount / 10_000))}만원` : `${count(asset.redemptionAmount)}원`, tone: "var(--good)" },
      { label: "소각", value: `${count(asset.unitsRetired)}좌`, tone: "var(--ink)" },
      { label: "남은 수량", value: `${count(Math.max(0, asset.unitsSold - asset.unitsRetired))}좌` },
    ];
  } else if (stage === "draft") {
    subtitle = "발행 심사를 기다리고 있어요";
    cells = [
      { label: "서류", value: `${asset.docs.length}건`, tone: "var(--ink)" },
      { label: "심사", value: "대기", tone: "var(--warn)" },
      { label: "청약", value: "예정" },
      { label: "발행", value: "-" },
    ];
  } else if (stage === "cancelled") {
    subtitle = "최소 모집에 못 미쳐 발행이 취소됐어요";
    cells = [
      { label: "청약", value: `${count(asset.unitsRequested)}좌`, tone: "var(--ink)" },
      { label: "최소 모집", value: `${minPct}%` },
      { label: "결과", value: "취소", tone: "var(--bad)" },
      { label: "환불", value: asset.escrow > 0 ? "진행 중" : "완료", tone: "var(--sub)" },
    ];
  } else {
    subtitle =
      stage === "closing"
        ? "청약이 끝났어요. 마감·배정을 기다려요"
        : `청약자 ${asset.subscriberCount}명 · 최소 모집 ${count(asset.minUnits)}좌`;
    const reached = asset.unitsRequested >= asset.minUnits;
    cells = [
      { label: "청약", value: `${count(asset.unitsRequested)}좌`, tone: "var(--ink)" },
      {
        label: asset.unitsRequested > asset.totalUnits ? "경쟁률" : "청약률",
        value: demandText(asset.unitsRequested, asset.totalUnits),
        tone: "var(--brand)",
      },
      { label: "최소 모집", value: reached ? "달성" : `${minPct}%`, tone: reached ? "var(--good)" : "var(--sub)" },
      stage === "closing"
        ? { label: "배정", value: "대기", tone: "var(--warn)" }
        : { label: "마감", value: untilText(asset.offeringEnd, now).replace(" 남음", ""), tone: "var(--ink)" },
    ];
  }
  return (
    <Card
      pad={16}
      onClick={() => go(`/asset/${asset.id}${stage === "issued" ? "?tab=verification" : "?tab=issuance"}`)}
      className={compact ? "compact" : undefined}
    >
      <div className="pipeline-head">
        <Thumb asset={asset} size={40} />
        <div className="grow min0">
          <p className="row-title-15 ellipsis">{asset.name}</p>
          <p className="caption dim ellipsis">{subtitle}</p>
        </div>
        <StageChip asset={asset} />
      </div>
      <div className="stage-row">
        {cells.map((c) => (
          <div key={c.label} className="pipe-stage">
            <span>{c.label}</span>
            <strong className="num" style={{ color: c.tone }}>{c.value}</strong>
          </div>
        ))}
      </div>
    </Card>
  );
}

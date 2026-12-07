import { dayHeading } from "../format";
import { Icon } from "../icons";
import { Activity, Asset, pendingCount, settledReports } from "../model";
import { go, useStore } from "../store";
import { ActivityRow, Card, LoadingOrError, Screen, SectionHeader, Thumb, TopBar } from "../ui";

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
      <SectionHeader title="검증 현황" />
      {state.assets.map((a) => (
        <PipelineCard key={a.id} asset={a} />
      ))}
      <SectionHeader title="소식" />
      {state.activity.length === 0 && (
        <Card>
          <p className="label dim">아직 소식이 없어요.</p>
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

/** Where each product's reports stand between submission and payout. */
export function PipelineCard({ asset, compact }: { asset: Asset; compact?: boolean }) {
  const pending = pendingCount(asset);
  const stages = [
    { label: "검증 대기", count: asset.waiting.submitted, tone: "var(--sub)" },
    { label: "확인 필요", count: asset.waiting.flagged, tone: "var(--warn)" },
    { label: "정산 대기", count: asset.waiting.verified, tone: "var(--good)" },
    { label: "정산 완료", count: settledReports(asset).length, tone: "var(--brand)" },
  ];
  return (
    <Card pad={16} onClick={() => go(`/asset/${asset.id}?tab=verification`)} className={compact ? "compact" : undefined}>
      <div className="pipeline-head">
        <Thumb asset={asset} size={40} />
        <div className="grow min0">
          <p className="row-title-15 ellipsis">{asset.name}</p>
          <p className="caption dim">{pending === 0 ? "제출된 실적이 모두 정산됐어요" : `처리 중인 실적 ${pending}건`}</p>
        </div>
        <Icon name="chevronRight" size={14} stroke={2.6} className="dim" />
      </div>
      <div className="stage-row">
        {stages.map((s) => (
          <div key={s.label} className="pipe-stage">
            <span>{s.label}</span>
            <strong className="num" style={{ color: s.count > 0 ? s.tone : undefined }}>{s.count}</strong>
          </div>
        ))}
      </div>
    </Card>
  );
}

import { useState } from "react";
import { BarChart } from "../charts";
import {
  assetTypeName,
  bps,
  clock,
  compactWon,
  count,
  cycle,
  metric,
  metricAxis,
  metricName,
  period,
  splitRoleName,
  units,
  won,
  yieldText,
} from "../format";
import { Icon } from "../icons";
import { Asset as AssetT, Holding, Report, Status, earned, perUnit, photoOf, remainingUnits, settledReports, soldRatio, wasCorrected } from "../model";
import { back, useStore } from "../store";
import {
  AsyncButton,
  Card,
  Hairline,
  InfoRow,
  LoadingOrError,
  PhotoLabel,
  ProgressBar,
  Screen,
  Sheet,
  StatTile,
  StatusChip,
  Steps,
  TopBar,
} from "../ui";
import { OrderFlow, TransferSheet } from "./Order";

const sections = [
  { key: "performance", label: "실적" },
  { key: "payouts", label: "배당" },
  { key: "verification", label: "검증" },
  { key: "info", label: "정보" },
] as const;
type SectionKey = (typeof sections)[number]["key"];

export function AssetScreen({ id, initial }: { id: number; initial?: string | null }) {
  const { state, asset: find, holding: findHolding } = useStore();
  const [section, setSection] = useState<SectionKey>(
    (sections.find((s) => s.key === initial)?.key as SectionKey) ?? "performance",
  );
  const [scrolled, setScrolled] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [reportIndex, setReportIndex] = useState<number | null>(null);

  const asset = find(id);
  if (!state || !asset) {
    return (
      <div className="screen-stack">
        <Screen tabbar={false} header={<TopBar backTo="/" />}>
          {state && !asset ? (
            <div className="empty-state">
              <h3>상품을 찾지 못했어요</h3>
              <p>목록에서 다시 골라 주세요.</p>
            </div>
          ) : (
            <LoadingOrError variant="detail" />
          )}
        </Screen>
      </div>
    );
  }
  const holding = findHolding(id);
  const held = holding?.units ?? 0;

  return (
    <div className="screen-stack">
      <div className={`detail-header ${scrolled ? "on" : ""}`}>
        <button className="glass-circle" aria-label="뒤로" onClick={() => back("/")}>
          <Icon name="chevronLeft" size={20} stroke={2.4} />
        </button>
        <span className="detail-header-title ellipsis">{asset.name}</span>
        <span style={{ width: 40 }} />
      </div>
      <Screen tabbar={false} bottomInset={70} onScroll={(top) => setScrolled(top > 236)} className="detail-screen">
        <div className="hero">
          <img src={photoOf(asset)} alt="" />
          <div className="hero-shade" />
          <div className="hero-label">
            <PhotoLabel parts={[assetTypeName(asset.assetType), asset.open ? "청약 중" : "모집 마감"]} />
          </div>
          <span className="hero-note">참고 사진</span>
        </div>
        <div className="detail-body">
          <Summary asset={asset} held={held} />
          <div className="section-tabs">
            {sections.map((s) => (
              <button
                key={s.key}
                className={section === s.key ? "on" : ""}
                data-testid={`detail-tab-${s.label}`}
                onClick={() => setSection(s.key)}
              >
                {s.label}
              </button>
            ))}
          </div>
          {section === "performance" && <PerformanceSection asset={asset} />}
          {section === "payouts" && <PayoutSection asset={asset} holding={holding} />}
          {section === "verification" && <VerificationSection asset={asset} onSelect={setReportIndex} />}
          {section === "info" && <InfoSection asset={asset} />}
        </div>
      </Screen>
      <div className="order-bar">
        {held > 0 && (
          <button className="glass-button" onClick={() => setTransferring(true)}>
            이전
          </button>
        )}
        <button className="glass-button prominent" data-testid="order-open" disabled={!asset.open} onClick={() => setOrdering(true)}>
          {asset.open ? "청약하기" : "모집 마감"}
        </button>
      </div>
      {ordering && <OrderFlow asset={asset} onClose={() => setOrdering(false)} />}
      {transferring && <TransferSheet asset={asset} held={held} onClose={() => setTransferring(false)} />}
      {reportIndex != null && <ReportSheet asset={asset} index={reportIndex} onClose={() => setReportIndex(null)} />}
    </div>
  );
}

function Summary({ asset, held }: { asset: AssetT; held: number }) {
  const ratio = soldRatio(asset);
  return (
    <Card>
      <h1 className="detail-name">{asset.name}</h1>
      <p className="label dim" style={{ marginTop: 3 }}>{asset.location}</p>
      <p className="baseline-row" style={{ marginTop: 14, gap: 8 }}>
        <span className="amount-xxl num" style={{ color: asset.annualYield == null ? "var(--dim)" : "var(--up)" }}>
          {yieldText(asset.annualYield)}
        </span>
        <span className="label sub">연 환산 배당수익률</span>
      </p>
      <p className="caption dim" style={{ marginTop: 3 }}>
        {asset.annualYield == null
          ? "정산된 기간이 3건을 넘으면 표시돼요"
          : `최근 ${Math.round(asset.yieldDays)}일 동안 정산된 실적 기준이며 앞으로의 수익을 보장하지 않아요`}
      </p>
      <div className="tile-grid" style={{ marginTop: 16 }}>
        <StatTile label="1좌 가격" value={won(asset.unitPrice)} />
        <StatTile label="배당" value={cycle(asset.assetType)} />
        <StatTile label="모집 금액" value={compactWon(asset.totalUnits * asset.unitPrice)} />
        <StatTile label="내 보유" value={held > 0 ? units(held) : "없음"} />
      </div>
      <div style={{ marginTop: 18 }}>
        <div className="row-between">
          <span className="label-medium sub">모집 현황</span>
          <strong className="num" style={{ color: "var(--brand)", fontSize: 15 }}>{Math.round(ratio * 100)}%</strong>
        </div>
        <div style={{ marginTop: 7 }}>
          <ProgressBar value={ratio} height={8} />
        </div>
        <div className="row-between caption dim num" style={{ marginTop: 7 }}>
          <span>
            {count(asset.unitsSold)} / {units(asset.totalUnits)}
          </span>
          <span>{units(remainingUnits(asset))} 남음</span>
        </div>
      </div>
    </Card>
  );
}

// ----- performance -----

const spans = [
  { label: "7건", count: 7 },
  { label: "14건", count: 14 },
  { label: "전체", count: 0 },
];

const barColor = (status: number) =>
  status === Status.settled
    ? "var(--brand)"
    : status === Status.verified
      ? "color-mix(in srgb, var(--brand) 55%, transparent)"
      : status === Status.flagged
        ? "var(--warn)"
        : status === Status.rejected
          ? "var(--bad)"
          : "color-mix(in srgb, var(--dim) 50%, transparent)";

function PerformanceSection({ asset }: { asset: AssetT }) {
  const [span, setSpan] = useState(14);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const points = span ? asset.reports.slice(-span) : asset.reports;
  const selected = points.find((r) => String(r.index) === selectedKey) ?? points[points.length - 1];
  const settled = settledReports(asset);
  const stopped = asset.reports.filter(
    (r) => wasCorrected(asset, r) || r.status === Status.flagged || r.status === Status.rejected,
  ).length;
  return (
    <>
      <Card>
        <div className="row-between">
          <span className="label dim">{selected ? period(selected.start, selected.end) : "실적"}</span>
          <div className="segmented">
            {spans.map((s) => (
              <button key={s.label} className={span === s.count ? "on" : ""} onClick={() => setSpan(s.count)}>
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <p className="amount-m num" style={{ marginTop: 2 }}>
          {selected ? metric(selected.metric, asset.metricUnit) : "제출된 실적이 없어요"}
        </p>
        {selected && (
          <div className="baseline-row" style={{ marginTop: 6, alignItems: "center" }}>
            <StatusChip status={selected.status} />
            {selected.reference > 0 && (
              <span
                className="caption num ellipsis"
                style={{ color: selected.deviationBps > asset.toleranceBps ? "var(--warn)" : "var(--dim)" }}
              >
                기준 {metric(selected.reference, asset.metricUnit)} · {wasCorrected(asset, selected) ? "정정 전 편차" : "편차"}{" "}
                {bps(selected.deviationBps)}
              </span>
            )}
          </div>
        )}
        <div style={{ marginTop: 16 }}>
          <BarChart
            bars={points.map((r) => ({ key: String(r.index), value: r.metric, color: barColor(r.status), marker: r.reference }))}
            axisLabel={(v) => metricAxis(v, asset.metricUnit)}
            selected={selectedKey}
            onSelect={setSelectedKey}
          />
        </div>
        <div className="legend">
          <span><i style={{ background: "var(--brand)" }} />보고된 실적</span>
          <span><i className="legend-line" />검증 기준값</span>
          <span><i style={{ background: "var(--warn)" }} />확인 필요</span>
        </div>
      </Card>
      <Card>
        <h3 className="heading" style={{ marginBottom: 8 }}>검증 요약</h3>
        <InfoRow label={`검증을 통과한 누적 ${metricName(asset.metricUnit)}`} value={metric(asset.totalMetricVerified, asset.metricUnit)} bold />
        <InfoRow label="제출된 실적" value={`${asset.reports.length}건`} />
        <InfoRow label="정산 완료" value={`${settled.length}건`} />
        <InfoRow label="기준값과 달라 멈췄던 실적" value={`${stopped}건`} color={stopped > 0 ? "var(--warn)" : undefined} />
        <InfoRow label="허용 편차" value={bps(asset.toleranceBps)} />
      </Card>
    </>
  );
}

// ----- payouts -----

function PayoutSection({ asset, holding }: { asset: AssetT; holding?: Holding }) {
  const { act } = useStore();
  const settled = settledReports(asset);
  const recent = settled.slice(-20);
  const held = holding?.units ?? 0;
  return (
    <>
      {holding && (holding.units > 0 || earned(holding) > 0) && (
        <Card>
          <div className="row-between">
            <div className="figure">
              <span className="caption dim">받을 배당</span>
              <span className="amount-l num" style={{ color: holding.claimable > 0 ? "var(--up)" : "var(--ink)" }}>
                {won(holding.claimable)}
              </span>
            </div>
            <AsyncButton className="pill pill-brand" disabled={holding.claimable <= 0} onClick={() => act("claim", { assetId: asset.id })}>
              받기
            </AsyncButton>
          </div>
          <Hairline style={{ margin: "12px 0" }} />
          <InfoRow label="지금까지 받은 배당" value={won(holding.claimed)} />
          <InfoRow label="보유" value={units(holding.units)} />
        </Card>
      )}
      <Card>
        <h3 className="heading">1좌당 배당</h3>
        {recent.length === 0 ? (
          <p className="label dim" style={{ marginTop: 8 }}>아직 정산된 기간이 없어요.</p>
        ) : (
          <div style={{ marginTop: 12 }}>
            <BarChart
              height={130}
              bars={recent.map((r) => ({ key: String(r.index), value: perUnit(asset, r), color: "color-mix(in srgb, var(--up) 85%, transparent)" }))}
              axisLabel={(v) => `${v.toFixed(1)}원`}
            />
          </div>
        )}
      </Card>
      <Card pad={16}>
        <div className="row-between" style={{ padding: "0 4px 4px" }}>
          <h3 className="heading">배당 내역</h3>
          {held > 0 && <span className="caption dim">내 배당은 현재 보유 기준</span>}
        </div>
        {[...settled].reverse().map((r) => (
          <div key={r.index} className="payout-row">
            <div>
              <p className="row-title-15">{period(r.start, r.end)}</p>
              <p className="caption dim num">투자자 몫 {won(r.investorAmount)}</p>
            </div>
            <div className="align-end">
              <p className="row-title-15 num bold">1좌당 {perUnit(asset, r).toFixed(1)}원</p>
              {held > 0 && <p className="caption num" style={{ color: "var(--up)" }}>+{won(Math.round(perUnit(asset, r) * held))}</p>}
            </div>
          </div>
        ))}
      </Card>
    </>
  );
}

// ----- verification -----

function VerificationSection({ asset, onSelect }: { asset: AssetT; onSelect: (index: number) => void }) {
  const list = [...asset.reports].reverse();
  return (
    <Card pad={16}>
      {list.length === 0 && <p className="label dim">아직 제출된 실적이 없어요.</p>}
      {list.map((r, i) => (
        <div key={r.index}>
          <div className="verify-row tappable" role="button" tabIndex={0} onClick={() => onSelect(r.index)} onKeyDown={(e) => e.key === "Enter" && onSelect(r.index)}>
            <div className="row-between">
              <span className="row-title">{period(r.start, r.end)}</span>
              <StatusChip status={r.status} />
            </div>
            <p className="caption-13 dim num ellipsis">
              보고 {metric(r.metric, asset.metricUnit)}
              {r.reference > 0 && (
                <>
                  {" "}· 기준 {metric(r.reference, asset.metricUnit)}{" "}
                  <span style={{ color: r.deviationBps > asset.toleranceBps ? "var(--warn)" : undefined }}>
                    · {wasCorrected(asset, r) ? "정정 전 편차" : "편차"} {bps(r.deviationBps)}
                  </span>
                </>
              )}
            </p>
            <Steps report={r} />
          </div>
          {i < list.length - 1 && <Hairline />}
        </div>
      ))}
    </Card>
  );
}

// ----- info -----

function InfoSection({ asset }: { asset: AssetT }) {
  const tones = [
    "color-mix(in srgb, var(--brand) 50%, transparent)",
    "color-mix(in srgb, var(--brand) 28%, transparent)",
    "color-mix(in srgb, var(--brand) 15%, transparent)",
  ];
  const parts = [
    { name: "투자자", bps: asset.investorShareBps, color: "var(--brand)" },
    ...asset.splits.map((s, i) => ({ name: splitRoleName(s.role), bps: s.bps, color: tones[i] ?? tones[2] })),
  ];
  const rule = ` 편차가 ${bps(asset.toleranceBps)}를 넘으면 정산이 자동으로 막혀요.`;
  const explanation =
    asset.assetType === 0
      ? "계량기 발전량을 그대로 믿지 않아요. 검증기관이 그날 현장의 일사량으로 기대 발전량을 따로 계산해서 대조합니다." + rule
      : asset.assetType === 1
        ? "선박이 보고한 절감량을 그대로 믿지 않아요. 검증기관이 항차의 거리와 속력으로 기준 소모량을 다시 계산해서 대조합니다." + rule
        : "제출된 실적을 검증기관이 독립 자료와 대조합니다." + rule;
  return (
    <>
      <Card>
        <h3 className="heading">수익을 나누는 방식</h3>
        <div className="split-bar">
          {parts.map((p, i) => (
            <i key={i} style={{ flex: p.bps, background: p.color }} />
          ))}
        </div>
        <div className="split-legend">
          {parts.map((p, i) => (
            <span key={i}>
              <i style={{ background: p.color }} />
              {p.name} {bps(p.bps)}
            </span>
          ))}
        </div>
        <p className="caption-13 dim" style={{ marginTop: 10 }}>
          검증을 통과한 기간의 수익만 들어오고 위 비율대로 바로 나뉘어요. 투자자 몫은 보유 좌수에 비례해 쌓입니다.
        </p>
      </Card>
      <Card>
        <h3 className="heading">실적을 믿는 근거</h3>
        <p className="prose" style={{ marginTop: 8 }}>{explanation}</p>
      </Card>
      <Card>
        <h3 className="heading" style={{ marginBottom: 6 }}>발행 정보</h3>
        <InfoRow label="발행 좌수" value={units(asset.totalUnits)} />
        <InfoRow label="일반투자자 보유 한도" value={asset.retailCapUnits > 0 ? units(asset.retailCapUnits) : "없음"} />
        <InfoRow label="누적 정산 수익" value={won(asset.totalRevenueSettled)} />
        <InfoRow label="발행인" value={asset.issuer} />
        <InfoRow label="검증기관" value={asset.verifier} />
        <InfoRow label="수익권 토큰" value="Token-2022 · 계좌 기본 동결" />
        <InfoRow label="등록 서류 해시" value={`${asset.docHash.slice(0, 12)}…`} />
        <a className="link-brand" href={asset.explorer} target="_blank" rel="noreferrer" style={{ marginTop: 8 }}>
          솔라나에 기록된 내용 보기 <Icon name="arrowUpRight" size={14} stroke={2.4} />
        </a>
      </Card>
      <Card>
        <h3 className="heading">유의사항</h3>
        <p className="caption-13 dim prose-tight" style={{ marginTop: 8 }}>
          수익권은 보유 승인을 받은 계좌끼리만 옮길 수 있고, 플랫폼을 거치지 않은 전송은 거부돼요. 배당은 설비 실적에 따라
          달라지며 원금과 수익이 보장되지 않습니다. 화면의 사진은 같은 종류 설비의 참고 사진입니다.
        </p>
      </Card>
    </>
  );
}

// ----- report sheet -----

function ReportSheet({ asset, index, onClose }: { asset: AssetT; index: number; onClose: () => void }) {
  const report: Report | undefined = asset.reports.find((r) => r.index === index);
  const dataLink = report && !report.dataUri.startsWith("sim:") && report.dataUri ? report.dataUri : null;
  return (
    <Sheet
      size="medium"
      onClose={onClose}
      title={report ? `${period(report.start, report.end)} 실적` : "실적"}
      trailing={
        <button className="text-button" onClick={onClose}>
          닫기
        </button>
      }
    >
      {report && (
        <div className="sheet-scroll" style={{ padding: "8px 20px 28px" }}>
          <StatusChip status={report.status} />
          <div style={{ marginTop: 12 }}>
            <Steps report={report} />
          </div>
          <div style={{ marginTop: 18 }}>
            <InfoRow label="보고값" value={metric(report.metric, asset.metricUnit)} bold />
            <InfoRow label="기준값" value={report.reference > 0 ? metric(report.reference, asset.metricUnit) : "검증 전"} />
            {report.reference > 0 && (
              <InfoRow
                label={wasCorrected(asset, report) ? "정정 전 편차" : "편차"}
                value={`${bps(report.deviationBps)} (허용 ${bps(asset.toleranceBps)})`}
                color={report.deviationBps > asset.toleranceBps ? "var(--warn)" : undefined}
              />
            )}
            <InfoRow label="수익" value={won(report.revenue)} />
            <InfoRow label="투자자 몫" value={report.status === Status.settled ? won(report.investorAmount) : "정산 전"} />
            <InfoRow label="제출" value={clock(report.submittedAt)} />
            {report.verifiedAt > 0 && <InfoRow label="대조" value={clock(report.verifiedAt)} />}
            {report.settledAt > 0 && <InfoRow label="정산" value={clock(report.settledAt)} />}
          </div>
          {report.status === Status.flagged && (
            <p className="callout warn" style={{ marginTop: 18 }}>
              보고값이 기준값과 크게 달라 정산이 멈춰 있어요. 검증기관이 고쳐 승인하거나 반려해야 풀립니다.
            </p>
          )}
          <h3 className="heading" style={{ marginTop: 18 }}>근거 자료</h3>
          <div className="link-list">
            {report.dataUri.startsWith("sim:") ? (
              <p className="label dim">데모에서 만든 모의 자료라 원본 파일은 없고 해시만 기록됐어요.</p>
            ) : dataLink ? (
              <a href={dataLink} target="_blank" rel="noreferrer">보고 원본 파일</a>
            ) : null}
            {report.evidenceUri.startsWith("http") ? (
              <a href={report.evidenceUri} target="_blank" rel="noreferrer">검증에 쓴 일사량 자료 (Open-Meteo)</a>
            ) : report.evidenceUri.startsWith("data/") ? (
              <a href={report.evidenceUri} target="_blank" rel="noreferrer">검증기관 계산 근거</a>
            ) : null}
            <a href={report.explorer} target="_blank" rel="noreferrer">솔라나에 기록된 내용 보기</a>
          </div>
        </div>
      )}
    </Sheet>
  );
}

import { useState } from "react";
import { sha256Hex } from "../chain";
import { BarChart } from "../charts";
import {
  assetTypeName,
  bps,
  clock,
  co2FactorText,
  co2Text,
  compactWon,
  count,
  cycle,
  dateTime,
  day,
  metric,
  metricAxis,
  metricName,
  period,
  rangeText,
  shortHash,
  splitRoleName,
  units,
  untilText,
  won,
  yieldText,
} from "../format";
import { Icon } from "../icons";
import {
  Asset as AssetT,
  AssetDoc,
  Holding,
  Report,
  Stage,
  Status,
  allocRatio,
  earned,
  myCo2Kg,
  perUnit,
  photoOf,
  settledReports,
  stageOf,
  subscriptionOf,
  supplyMatches,
  wasCorrected,
} from "../model";
import { back, useStore } from "../store";
import {
  AsyncButton,
  Card,
  Chip,
  DemandBar,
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
  demandLabel,
  stageText,
  useNow,
} from "../ui";
import { OrderFlow, TransferSheet } from "./Order";

const allSections = [
  { key: "performance", label: "실적" },
  { key: "payouts", label: "배당" },
  { key: "verification", label: "검증" },
  { key: "issuance", label: "발행" },
  { key: "info", label: "정보" },
] as const;
type SectionKey = (typeof allSections)[number]["key"];

/** Before issuance there is no performance to show, so only the issuance and the terms. */
const sectionsFor = (stage: Stage) =>
  stage === "issued" ? allSections : allSections.filter((s) => s.key === "issuance" || s.key === "info");

export function AssetScreen({ id, initial }: { id: number; initial?: string | null }) {
  const { state, asset: find, holding: findHolding } = useStore();
  const now = useNow();
  const [chosen, setSection] = useState<SectionKey | null>(
    (allSections.find((s) => s.key === initial)?.key as SectionKey) ?? null,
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
  const locked = holding?.locked ?? 0;
  const stage = stageOf(asset, now);
  const label = stageText(asset, now);
  const sections = sectionsFor(stage);
  const section: SectionKey = sections.some((s) => s.key === chosen) ? chosen! : sections[0].key;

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
            <PhotoLabel parts={[assetTypeName(asset.assetType), label.text]} />
          </div>
          <span className="hero-note">참고 사진</span>
        </div>
        <div className="detail-body">
          <Summary asset={asset} held={held} stage={stage} now={now} />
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
          {section === "verification" && <VerificationSection asset={asset} held={held} onSelect={setReportIndex} />}
          {section === "issuance" && <IssuanceSection asset={asset} stage={stage} now={now} />}
          {section === "info" && <InfoSection asset={asset} />}
        </div>
      </Screen>
      <div className="order-bar">
        {stage === "offering" ? (
          <button className="glass-button prominent" data-testid="order-open" onClick={() => setOrdering(true)}>
            청약하기
          </button>
        ) : stage === "issued" && held > 0 ? (
          <button className="glass-button prominent" data-testid="transfer-open" onClick={() => setTransferring(true)}>
            보유자 간 이전
          </button>
        ) : (
          <button className="glass-button prominent" data-testid="order-open" disabled>
            {stage === "closing"
              ? "배정 대기 중"
              : stage === "draft"
                ? "심사 대기 중"
                : stage === "upcoming"
                  ? `${dateTime(asset.offeringStart)}부터 청약`
                  : stage === "cancelled"
                    ? "발행이 취소된 상품이에요"
                    : "청약이 끝난 상품이에요"}
          </button>
        )}
      </div>
      {ordering && <OrderFlow asset={asset} onClose={() => setOrdering(false)} />}
      {transferring && <TransferSheet asset={asset} held={held} locked={locked} onClose={() => setTransferring(false)} />}
      {reportIndex != null && <ReportSheet asset={asset} index={reportIndex} onClose={() => setReportIndex(null)} />}
    </div>
  );
}

function Summary({ asset, held, stage, now }: { asset: AssetT; held: number; stage: Stage; now: number }) {
  const { state } = useStore();
  const mine = subscriptionOf(state?.portfolio, asset.id);
  const head = (
    <>
      <h1 className="detail-name">{asset.name}</h1>
      <p className="label dim" style={{ marginTop: 3 }}>{asset.location}</p>
    </>
  );
  if (stage === "issued") {
    const alloc = allocRatio(asset);
    return (
      <Card>
        {head}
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
          <StatTile label="발행 금액" value={compactWon(asset.unitsSold * asset.unitPrice)} />
          <StatTile label="내 보유" value={held > 0 ? units(held) : "없음"} />
        </div>
        <div style={{ marginTop: 12 }}>
          <InfoRow label="발행일" value={asset.issuedAt ? day(asset.issuedAt) : "-"} />
          <InfoRow
            label="발행 수량"
            value={`${count(asset.unitsSold)} / ${units(asset.totalUnits)}`}
          />
          <InfoRow
            label="배정"
            value={alloc == null ? "-" : alloc >= 1 ? "청약 전량 배정" : `안분배정 ${Math.round(alloc * 1000) / 10}%`}
          />
        </div>
      </Card>
    );
  }
  const minPct = Math.round((asset.minUnits / Math.max(1, asset.totalUnits)) * 100);
  const big =
    stage === "draft" ? "심사 대기" : stage === "cancelled" ? "발행 취소" : demandLabel(asset);
  const bigColor = stage === "cancelled" ? "var(--bad)" : stage === "draft" ? "var(--sub)" : "var(--brand)";
  const caption =
    stage === "draft"
      ? "전자등록기관이 제출 서류를 심사하고 있어요. 승인되면 청약이 열립니다."
      : stage === "cancelled"
        ? `청약이 최소 모집(${units(asset.minUnits)})에 못 미쳐 발행이 취소됐어요. 청약금은 전액 돌려드려요.`
        : stage === "closing"
          ? "청약 기간이 끝났어요. 마감 처리 후 배정과 환불이 진행됩니다."
          : stage === "upcoming"
            ? `${dateTime(asset.offeringStart)}부터 청약을 받아요.`
            : `${dateTime(asset.offeringEnd)}에 마감해요 · ${untilText(asset.offeringEnd, now)}`;
  return (
    <Card>
      {head}
      <p className="baseline-row" style={{ marginTop: 14, gap: 8 }}>
        <span className="amount-xxl num" style={{ color: bigColor }}>{big}</span>
        {(stage === "offering" || stage === "closing" || stage === "upcoming") && (
          <span className="label sub num">{count(asset.unitsRequested)}좌 청약 · {asset.subscriberCount}명</span>
        )}
      </p>
      <p className="caption dim" style={{ marginTop: 3 }}>{caption}</p>
      <div className="tile-grid" style={{ marginTop: 16 }}>
        <StatTile label="청약 기간" value={rangeText(asset.offeringStart, asset.offeringEnd)} />
        <StatTile label="모집 금액" value={compactWon(asset.totalUnits * asset.unitPrice)} />
        <StatTile label="최소 모집" value={`${minPct}% · ${units(asset.minUnits)}`} />
        <StatTile label="1인당 한도" value={asset.retailCapUnits > 0 ? `${units(asset.retailCapUnits)}` : "없음"} />
      </div>
      {stage !== "draft" && (
        <div style={{ marginTop: 18 }}>
          <div className="row-between">
            <span className="label-medium sub">청약 현황</span>
            <strong className="num" style={{ color: stage === "cancelled" ? "var(--bad)" : "var(--brand)", fontSize: 15 }}>
              {demandLabel(asset).replace(/^(청약률|경쟁률) /, "")}
            </strong>
          </div>
          <div style={{ marginTop: 9 }}>
            <DemandBar asset={asset} height={8} labels />
          </div>
          <div className="row-between caption dim num" style={{ marginTop: 8 }}>
            <span>
              {count(asset.unitsRequested)} / {units(asset.totalUnits)}
            </span>
            <span>1좌 {won(asset.unitPrice)}</span>
          </div>
        </div>
      )}
      {mine && (
        <div className="my-subscription">
          <span className="caption dim">내 청약</span>
          <strong className="num">
            {units(mine.requested)} · {won(mine.paid)}
          </strong>
          <span className="caption sub">
            {mine.settled
              ? mine.allocated > 0
                ? `${units(mine.allocated)} 배정${mine.refunded > 0 ? ` · ${won(mine.refunded)} 환불` : ""}`
                : "전액 환불"
              : stage === "cancelled"
                ? "환불 대기"
                : "마감 때까지 보관 중"}
          </span>
        </div>
      )}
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

function VerificationSection({ asset, held, onSelect }: { asset: AssetT; held: number; onSelect: (index: number) => void }) {
  const list = [...asset.reports].reverse();
  return (
    <>
    <Card>
      <div className="row-between">
        <div className="figure">
          <span className="caption dim">검증된 탄소감축량</span>
          <span className="amount-l num" style={{ color: "var(--good)" }}>{co2Text(asset.totalCo2Kg)}</span>
        </div>
        <span className="co2-icon">
          <Icon name="leaf" size={22} stroke={2} />
        </span>
      </div>
      <p className="caption-13 dim" style={{ marginTop: 6 }}>
        정산까지 끝난 {metricName(asset.metricUnit)} {metric(asset.totalMetricVerified, asset.metricUnit)} × {co2FactorText(asset.co2Factor, asset.metricUnit)}
      </p>
      {held > 0 && (
        <InfoRow label="내 보유분 몫" value={co2Text(myCo2Kg(asset, held))} />
      )}
    </Card>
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
    </>
  );
}

// ----- issuance -----

type StepState = "done" | "now" | "todo" | "stop";

function IssuanceSection({ asset, stage, now }: { asset: AssetT; stage: Stage; now: number }) {
  const alloc = allocRatio(asset);
  const settledCount = settledReports(asset).length;
  const steps: { title: string; detail: string; state: StepState }[] = [
    {
      title: "서류 등록",
      detail: `서류 ${asset.docs.length}건의 해시를 체인에 기록`,
      state: "done",
    },
    {
      title: "발행 심사",
      detail: asset.approvedAt ? `${dateTime(asset.approvedAt)} 전자등록기관 승인 · 발행 한도 ${units(asset.totalUnits)}` : "전자등록기관 심사 중",
      state: stage === "draft" ? "now" : "done",
    },
    {
      title: "청약",
      detail:
        stage === "draft"
          ? `${rangeText(asset.offeringStart, asset.offeringEnd)} 예정`
          : `${rangeText(asset.offeringStart, asset.offeringEnd)} · ${count(asset.unitsRequested)}좌 청약, ${asset.subscriberCount}명`,
      state: stage === "draft" ? "todo" : stage === "offering" || stage === "upcoming" ? "now" : "done",
    },
    {
      title: "마감·배정",
      detail:
        stage === "cancelled"
          ? `최소 모집 ${units(asset.minUnits)} 미달로 발행 취소, 청약금 전액 환불`
          : stage === "issued"
            ? `${dateTime(asset.issuedAt)} · ${alloc != null && alloc < 1 ? `안분배정 ${Math.round(alloc * 1000) / 10}%, 초과 청약금 환불` : "청약 전량 배정"} · ${units(asset.unitsSold)} 발행`
            : stage === "closing"
              ? "청약 기간 종료, 마감 처리 대기"
              : `${dateTime(asset.offeringEnd)} 마감 예정 · 최소 ${units(asset.minUnits)}`,
      state: stage === "cancelled" ? "stop" : stage === "issued" ? "done" : stage === "closing" ? "now" : "todo",
    },
    {
      title: "운용",
      detail:
        stage === "issued"
          ? `실적 ${asset.reports.length}건 제출, ${settledCount}건 정산`
          : stage === "cancelled"
            ? "발행되지 않아 운용하지 않아요"
            : "발행 뒤 실적 검증과 배당이 시작돼요",
      state: stage === "issued" ? "now" : stage === "cancelled" ? "stop" : "todo",
    },
  ];
  return (
    <>
      <Card>
        <h3 className="heading">발행 과정</h3>
        <ol className="timeline">
          {steps.map((step) => (
            <li key={step.title} className={`tl-${step.state}`}>
              <span className="tl-dot">
                {step.state === "done" ? <Icon name="check" size={12} stroke={3.2} /> : step.state === "stop" ? <Icon name="x" size={11} stroke={3.2} /> : null}
              </span>
              <div>
                <strong>{step.title}</strong>
                <p className="num">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
        {stage === "offering" && (
          <p className="caption-13 dim prose-tight" style={{ marginTop: 6 }}>
            청약금은 마감까지 따로 보관돼요. 청약이 모집 수량을 넘으면 비율대로 나눠 배정하고 남는 금액은 돌려드려요. 최소 모집에
            못 미치면 발행하지 않고 전액 환불합니다.
          </p>
        )}
      </Card>
      <DocumentsCard asset={asset} />
      <Card>
        <h3 className="heading" style={{ marginBottom: 6 }}>총량 대사</h3>
        {stage === "issued" ? (
          <>
            <InfoRow label="장부의 발행 수량" value={units(asset.unitsSold)} />
            <InfoRow label="체인의 토큰 총량" value={asset.mintSupply == null ? "읽지 못함" : units(asset.mintSupply)} />
            <div className="row-between" style={{ padding: "7px 0" }}>
              <span className="info-label">결과</span>
              {supplyMatches(asset) ? <Chip text="일치" tone="good" /> : <Chip text="불일치" tone="bad" />}
            </div>
            <InfoRow
              label="전자등록기관 확인"
              value={asset.supplyChecks > 0 ? `${clock(asset.supplyCheckedAt)} · ${asset.supplyChecks}회` : "아직 없음"}
            />
          </>
        ) : (
          <InfoRow label="체인의 토큰 총량" value={`${units(asset.mintSupply ?? 0)} (발행 전)`} />
        )}
        {(stage === "offering" || stage === "closing") && asset.escrow > 0 && (
          <InfoRow label="보관 중인 청약금" value={won(asset.escrow)} />
        )}
        <p className="caption-13 dim prose-tight" style={{ marginTop: 8 }}>
          수익권 토큰은 배정 때만 만들어지고 발행 한도를 넘을 수 없어요. 전자등록기관이 토큰 수량과 장부의 발행 수량이 같은지
          확인하고 그 결과를 체인에 남깁니다.
        </p>
      </Card>
    </>
  );
}

type Check = { state: "idle" | "running" | "match" | "mismatch" | "error"; computed?: string };

function DocumentsCard({ asset }: { asset: AssetT }) {
  const [checks, setChecks] = useState<Record<number, Check>>({});
  const verify = async (doc: AssetDoc) => {
    if (!doc.uri) return;
    setChecks((c) => ({ ...c, [doc.kind]: { state: "running" } }));
    try {
      const res = await fetch(doc.uri, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      // Hash the bytes exactly as served.
      const computed = await sha256Hex(await res.arrayBuffer());
      setChecks((c) => ({ ...c, [doc.kind]: { state: computed === doc.hash ? "match" : "mismatch", computed } }));
    } catch {
      setChecks((c) => ({ ...c, [doc.kind]: { state: "error" } }));
    }
  };
  return (
    <Card pad={16}>
      <div style={{ padding: "0 4px 4px" }}>
        <h3 className="heading">제출 서류</h3>
        <p className="caption-13 dim" style={{ marginTop: 4 }}>
          원문은 체인 밖에 두고 해시만 기록해요. 원문을 받아 해시를 다시 계산하면 바뀐 곳이 없는지 바로 확인할 수 있어요.
        </p>
      </div>
      {asset.docs.length === 0 && <p className="label dim" style={{ padding: "8px 4px" }}>제출된 서류가 없어요.</p>}
      {asset.docs.map((doc, i) => {
        const check = checks[doc.kind] ?? { state: "idle" };
        return (
          <div key={doc.kind}>
            <div className="doc-row">
              <span className="doc-icon">
                <Icon name="doc" size={18} stroke={1.9} />
              </span>
              <div className="grow min0">
                <p className="row-title-15">{doc.name}</p>
                <p className="caption dim mono ellipsis" title={doc.hash}>
                  {shortHash(doc.hash)}
                </p>
                {check.state === "mismatch" && check.computed && (
                  <p className="caption mono ellipsis" style={{ color: "var(--bad)" }}>계산값 {shortHash(check.computed)}</p>
                )}
              </div>
              <div className="doc-actions">
                {!doc.uri ? (
                  <Chip text="원문 없음(데모)" />
                ) : check.state === "match" ? (
                  <Chip text="일치" tone="good" />
                ) : check.state === "mismatch" ? (
                  <Chip text="불일치" tone="bad" />
                ) : check.state === "error" ? (
                  <button className="pill pill-soft small" onClick={() => verify(doc)}>다시 시도</button>
                ) : (
                  <button className="pill pill-soft small" disabled={check.state === "running"} onClick={() => verify(doc)}>
                    {check.state === "running" ? "계산 중" : "원문 대조"}
                  </button>
                )}
                {doc.uri && (
                  <a className="caption link-dim-plain" href={doc.uri} target="_blank" rel="noreferrer">
                    원문
                  </a>
                )}
              </div>
            </div>
            {i < asset.docs.length - 1 && <Hairline style={{ marginLeft: 52 }} />}
          </div>
        );
      })}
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
        <InfoRow label="발행 한도" value={units(asset.totalUnits)} />
        <InfoRow label="발행된 좌수" value={units(asset.unitsSold)} />
        <InfoRow label="최소 모집" value={units(asset.minUnits)} />
        <InfoRow label="일반투자자 1인당 한도" value={asset.retailCapUnits > 0 ? units(asset.retailCapUnits) : "없음"} />
        <InfoRow label="누적 정산 수익" value={won(asset.totalRevenueSettled)} />
        <InfoRow label="발행인" value={asset.issuer} />
        <InfoRow label="검증기관" value={`${(asset as any).verifiers?.join(", ") ?? ""} (${(asset as any).quorum ?? 1}곳 이상 확인)`} />
        <InfoRow label="수익권 토큰" value="Token-2022 · 계좌 기본 동결" />
        <InfoRow label="제출 서류" value={`${asset.docs.length}건 (발행 탭에서 대조)`} />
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

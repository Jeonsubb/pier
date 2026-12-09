import { useState } from "react";
import { VerifyScene } from "../visual/VerifyScene";
import { MoneyFlow } from "../visual/MoneyFlow";
import { CarbonCard, ReserveCard, TrustCard } from "../visual/TrustCards";
import { reportExtras, reserveOf, trustOf } from "../visual/extras";
import "../detail.css";
import { sha256Hex } from "../chain";
import { BarChart } from "../charts";
import {
  assetTypeName,
  bps,
  clock,
  co2Text,
  compactWon,
  count,
  cycle,
  dateTime,
  day,
  metric,
  metricAxis,
  period,
  rangeText,
  shortHash,
  splitRoleName,
  units,
  untilText,
  fullDay,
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
  attestedText,
  earned,
  freeUnits,
  outstandingUnits,
  shortWallet,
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
  Screen,
  Sheet,
  StatTile,
  StatusChip,
  TopBar,
  demandLabel,
  stageText,
  useNow,
} from "../ui";
import { BuyFlow, ListingRow, OrderFlow, SellSheet, TransferSheet } from "./Order";

const allSections = [
  { key: "overview", label: "개요" },
  { key: "reports", label: "실적·검증" },
  { key: "market", label: "매매" },
  { key: "info", label: "정보" },
] as const;
type SectionKey = (typeof allSections)[number]["key"];
type Jump = (key: SectionKey, anchor?: string) => void;

/** Links written for the former six tabs still land on the right place. */
const formerTabs: Record<string, SectionKey> = {
  performance: "reports",
  verification: "reports",
  payouts: "info",
  issuance: "info",
};
const sectionNamed = (name?: string | null): SectionKey | null =>
  name ? (allSections.find((s) => s.key === name)?.key ?? formerTabs[name] ?? null) : null;

/** Before issuance there is no performance or trading, so only the offer and the terms. */
const sectionsFor = (stage: Stage) =>
  stage === "issued"
    ? allSections
    : stage === "redeemed"
      ? allSections.filter((s) => s.key !== "market")
      : allSections.filter((s) => s.key === "overview" || s.key === "info");

export function AssetScreen({ id, initial }: { id: number; initial?: string | null }) {
  const { state, asset: find, holding: findHolding } = useStore();
  const now = useNow();
  const [chosen, setSection] = useState<SectionKey | null>(sectionNamed(initial));
  const [scrolled, setScrolled] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [buying, setBuying] = useState<{ seller?: string } | null>(null);
  const [selling, setSelling] = useState(false);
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
  const me = state.account.wallet;
  const othersListings = asset.listings.filter((l) => l.seller !== me);
  const canSell = held > 0 && freeUnits(holding) > 0;
  const section: SectionKey = sections.some((s) => s.key === chosen) ? chosen! : sections[0].key;
  const jump: Jump = (key, anchor) => {
    setSection(key);
    setTimeout(() => document.getElementById(anchor ?? "detail-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  };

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
          <div className="section-tabs" id="detail-tabs">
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
          {section === "overview" && (
            <OverviewSection asset={asset} holding={holding} stage={stage} onJump={jump} onReport={setReportIndex} />
          )}
          {section === "reports" && <ReportsSection asset={asset} onSelect={setReportIndex} />}
          {section === "market" && (
            <MarketSection
              asset={asset}
              holding={holding}
              onBuy={(seller) => setBuying({ seller })}
              onSell={() => setSelling(true)}
              onTransfer={() => setTransferring(true)}
            />
          )}
          {section === "info" && <InfoSection asset={asset} holding={holding} stage={stage} now={now} />}
        </div>
      </Screen>
      <div className="order-bar">
        {stage === "offering" ? (
          <button className="glass-button prominent" data-testid="order-open" onClick={() => setOrdering(true)}>
            청약하기
          </button>
        ) : stage === "issued" && (othersListings.length > 0 || held > 0) ? (
          <>
            {held > 0 && (
              <button
                className={`glass-button ${othersListings.length > 0 ? "" : "prominent"}`}
                data-testid="sell-open"
                disabled={!canSell}
                onClick={() => setSelling(true)}
              >
                매도
              </button>
            )}
            {othersListings.length > 0 && (
              <button className="glass-button prominent" data-testid="buy-open" onClick={() => setBuying({})}>
                매수 · {won(othersListings[0].price)}
              </button>
            )}
          </>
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
                    : stage === "redeemed"
                      ? "상환이 끝난 상품이에요"
                      : stage === "issued"
                        ? "지금은 나온 매도 주문이 없어요"
                        : "청약이 끝난 상품이에요"}
          </button>
        )}
      </div>
      {ordering && <OrderFlow asset={asset} onClose={() => setOrdering(false)} />}
      {transferring && <TransferSheet asset={asset} held={held} locked={locked} onClose={() => setTransferring(false)} />}
      {reportIndex != null && <ReportSheet asset={asset} index={reportIndex} onClose={() => setReportIndex(null)} />}
      {buying && <BuyFlow asset={asset} seller={buying.seller} onClose={() => setBuying(null)} />}
      {selling && <SellSheet asset={asset} onClose={() => setSelling(false)} />}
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
  if (stage === "redeemed") {
    const perUnitFinal = asset.unitsSold > 0 ? asset.redemptionAmount / asset.unitsSold : 0;
    return (
      <Card>
        {head}
        <p className="baseline-row" style={{ marginTop: 14, gap: 8 }}>
          <span className="amount-xxl num" style={{ color: "var(--good)" }}>상환 완료</span>
        </p>
        <p className="caption dim" style={{ marginTop: 3 }}>
          만기에 마지막 금액을 보유 좌수대로 나눠 드렸어요. 받을 배당은 홈과 내 자산에서 받을 수 있어요.
        </p>
        <div className="tile-grid" style={{ marginTop: 16 }}>
          <StatTile label="만기 상환금" value={compactWon(asset.redemptionAmount)} />
          <StatTile label="1좌당" value={won(Math.round(perUnitFinal))} />
          <StatTile label="누적 투자자 몫" value={compactWon(asset.totalToInvestors)} />
          <StatTile label="소각" value={units(asset.unitsRetired)} />
        </div>
        <div style={{ marginTop: 12 }}>
          <InfoRow label="발행일" value={asset.issuedAt ? day(asset.issuedAt) : "-"} />
          <InfoRow label="상환일" value={asset.redeemedAt ? dateTime(asset.redeemedAt) : "-"} />
          <InfoRow label="남은 수익권" value={units(outstandingUnits(asset))} />
        </div>
      </Card>
    );
  }
  if (stage === "issued") {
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
          <StatTile label="만기" value={fullDay(asset.maturityAt)} />
          <StatTile label="내 보유" value={held > 0 ? units(held) : "없음"} />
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

function OverviewSection({
  asset,
  holding,
  stage,
  onJump,
  onReport,
}: {
  asset: AssetT;
  holding?: Holding;
  stage: Stage;
  onJump: Jump;
  onReport: (index: number) => void;
}) {
  const { act } = useStore();
  const issued = stage === "issued" || stage === "redeemed";
  const held = holding?.units ?? 0;
  const trust = trustOf(asset);
  const reserve = reserveOf(asset);
  const stopped = trust.flagged + trust.rejected;
  const others = asset.splits.map((p) => `${splitRoleName(p.role)} ${bps(p.bps)}`).join(" · ");
  return (
    <>
      {issued && holding && holding.claimable > 0 && (
        <Card>
          <div className="row-between">
            <div className="figure">
              <span className="caption dim">받을 배당</span>
              <span className="amount-l num" style={{ color: "var(--up)" }}>{won(holding.claimable)}</span>
            </div>
            <AsyncButton className="pill pill-brand" onClick={() => act("claim", { assetId: asset.id })}>
              받기
            </AsyncButton>
          </div>
        </Card>
      )}
      {issued ? (
        <RecentPerformance asset={asset} onReport={onReport} />
      ) : (
        <Card>
          <h3 className="heading">청약은 이렇게 진행돼요</h3>
          <ul className="plain-list">
            <li>청약금은 마감까지 따로 보관되고, 수익권은 마감 뒤 배정될 때 발행돼요.</li>
            <li>청약이 모집 수량({units(asset.totalUnits)})을 넘으면 청약 수량에 비례해 배정하고 남는 금액은 돌려드려요.</li>
            <li>최소 모집({units(asset.minUnits)})에 못 미치면 발행하지 않고 전액 환불해요.</li>
          </ul>
        </Card>
      )}
      <Card pad={8}>
        {issued && trust.reports > 0 && (
          <GlanceRow
            icon="seal"
            title="검증 이력"
            value={`통과율 ${trust.passRate == null ? "-" : `${Math.round(trust.passRate * 100)}%`}`}
            note={stopped > 0 ? `실적 ${trust.reports}건 가운데 ${stopped}건이 기준값과 달라 멈췄어요` : `실적 ${trust.reports}건이 모두 한 번에 통과했어요`}
            tone={stopped > 0 ? "warn" : undefined}
            onClick={() => onJump("reports")}
          />
        )}
        {!issued && (
          <GlanceRow
            icon="seal"
            title="실적 검증"
            value={`검증기관 ${asset.verifiers.length}곳 중 ${asset.quorum}곳`}
            note={`기준값과 ${bps(asset.toleranceBps)} 넘게 다르면 정산이 막혀요`}
            onClick={() => onJump("info", "info-verify")}
          />
        )}
        {reserve && (
          <GlanceRow
            icon="shield"
            title="운용사 보증금"
            value={won(reserve.balance)}
            note={
              reserve.slashedTotal > 0
                ? `투자자에게 넘어간 금액 ${won(reserve.slashedTotal)}`
                : "부풀린 실적이 걸리면 투자자에게 넘어가요"
            }
            tone={reserve.slashedTotal > 0 ? "bad" : undefined}
            onClick={() => onJump("info", "info-reserve")}
          />
        )}
        {issued && (
          <GlanceRow
            icon="leaf"
            title="검증된 탄소감축"
            value={co2Text(asset.totalCo2Kg)}
            note={held > 0 ? `내 보유분 몫 ${co2Text(myCo2Kg(asset, held))}` : "정산까지 끝난 실적만 세요"}
            onClick={() => onJump("info", "info-carbon")}
          />
        )}
        <GlanceRow
          icon="won"
          title="수익 배분"
          value={`투자자 ${bps(asset.investorShareBps)}`}
          note={others || "나머지는 운용사 몫이에요"}
          onClick={() => onJump("info", "info-split")}
        />
        <GlanceRow
          icon="doc"
          title="발행 서류"
          value={`${asset.docs.length}건`}
          note="원문을 받아 체인에 남은 해시와 맞춰 볼 수 있어요"
          onClick={() => onJump("info", "info-docs")}
        />
      </Card>
    </>
  );
}

/** One line of the overview: what it is, the number, and a second line of context. Opens the detail. */
function GlanceRow({
  icon,
  title,
  value,
  note,
  tone,
  onClick,
}: {
  icon: Parameters<typeof Icon>[0]["name"];
  title: string;
  value: string;
  note: string;
  tone?: "warn" | "bad";
  onClick: () => void;
}) {
  return (
    <div className="glance-row tappable" role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => e.key === "Enter" && onClick()}>
      <span className="rule-icon">
        <Icon name={icon} size={17} stroke={2} />
      </span>
      <div className="grow min0">
        <div className="row-between">
          <span className="glance-title">{title}</span>
          <strong className="num glance-value">{value}</strong>
        </div>
        <p className={`caption-13 ellipsis ${tone === "bad" ? "v-bad" : tone === "warn" ? "v-warn" : "dim"}`}>{note}</p>
      </div>
      <Icon name="chevronRight" size={15} stroke={2.2} />
    </div>
  );
}

function RecentPerformance({ asset, onReport }: { asset: AssetT; onReport: (index: number) => void }) {
  const [span, setSpan] = useState(14);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const points = span ? asset.reports.slice(-span) : asset.reports;
  const selected = points.find((r) => String(r.index) === selectedKey) ?? points[points.length - 1];
  return (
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
      <div className="row-between" style={{ marginTop: 4 }}>
        <div className="legend" style={{ marginTop: 0 }}>
          <span><i style={{ background: "var(--brand)" }} />보고값</span>
          <span><i className="legend-line" />기준값</span>
          <span><i style={{ background: "var(--warn)" }} />확인 필요</span>
        </div>
        {selected && (
          <button className="link-dim nowrap" data-testid="open-scene" onClick={() => onReport(selected.index)}>
            대조 보기
            <Icon name="chevronRight" size={13} stroke={2.4} />
          </button>
        )}
      </div>
    </Card>
  );
}

// ----- reports and verification -----

function HowVerified({ asset }: { asset: AssetT }) {
  const basis =
    asset.assetType === 0
      ? "계량기 발전량을 그대로 믿지 않아요. 검증기관이 그날 현장의 일사량으로 기대 발전량을 따로 계산해 대조해요."
      : asset.assetType === 1
        ? "선박이 보고한 절감량을 그대로 믿지 않아요. 검증기관이 항차의 거리와 속력으로 기준 소모량을 다시 계산해 대조해요."
        : "제출된 실적을 검증기관이 독립 자료와 대조해요.";
  return (
    <>
      <p className="caption-13 dim prose-tight" style={{ margin: "2px 0 4px" }}>{basis}</p>
      <div className="rule-row">
        <span className="rule-icon"><Icon name="key" size={17} stroke={2} /></span>
        <div className="grow min0">
          <strong>계량기 서명</strong>
          <p>설비 계량기의 키({shortWallet(asset.meter)})로 서명한 값만 받아요. 서명 뒤에 값이 바뀌면 거부돼요.</p>
        </div>
      </div>
      <div className="rule-row">
        <span className="rule-icon"><Icon name="seal" size={17} stroke={2} /></span>
        <div className="grow min0">
          <strong>검증기관 {asset.verifiers.length}곳 중 {asset.quorum}곳 확인</strong>
          <p>{asset.verifiers.join(", ")}이 각자 기준값을 계산해요. {asset.quorum}곳이 모여야 결과가 나오고, 고쳐 승인도 {asset.quorum}곳이 함께 서명해야 해요.</p>
        </div>
      </div>
      <div className="rule-row">
        <span className="rule-icon"><Icon name="gauge" size={17} stroke={2} /></span>
        <div className="grow min0">
          <strong>허용 편차 {bps(asset.toleranceBps)}</strong>
          <p>보고값이 기준값과 이보다 크게 다르면 정산이 자동으로 막혀요.</p>
        </div>
      </div>
    </>
  );
}

function ReportsSection({ asset, onSelect }: { asset: AssetT; onSelect: (index: number) => void }) {
  const [all, setAll] = useState(false);
  const every = [...asset.reports].reverse();
  const list = all ? every : every.slice(0, 8);
  return (
    <>
      <TrustCard asset={asset} />
      <details className="card disclosure">
        <summary>
          어떻게 검증하나요
          <Icon name="chevronDown" size={16} stroke={2.2} />
        </summary>
        <div className="disclosure-body">
          <HowVerified asset={asset} />
        </div>
      </details>
      <Card pad={16}>
        <div className="row-between" style={{ padding: "0 4px 2px" }}>
          <h3 className="heading">기간별 실적</h3>
          <span className="caption dim">누르면 대조 장면이 열려요</span>
        </div>
        {list.length === 0 && <p className="label dim" style={{ padding: "8px 4px" }}>아직 제출된 실적이 없어요.</p>}
        {list.map((r, i) => {
          const over = r.deviationBps > asset.toleranceBps;
          const attested = r.attestations?.length ?? 0;
          const extra = reportExtras(r);
          return (
            <div key={r.index}>
              <div
                className="report-row tappable"
                role="button"
                tabIndex={0}
                data-testid={`report-row-${r.index}`}
                onClick={() => onSelect(r.index)}
                onKeyDown={(e) => e.key === "Enter" && onSelect(r.index)}
              >
                <div className="row-between">
                  <span className="row-title">{period(r.start, r.end)}</span>
                  <StatusChip status={r.status} />
                </div>
                <div className="report-nums num">
                  <div>
                    <span>보고값</span>
                    <b>{metric(r.metric, asset.metricUnit)}</b>
                  </div>
                  <div>
                    <span>기준값</span>
                    <b>{r.reference > 0 ? metric(r.reference, asset.metricUnit) : "대조 전"}</b>
                  </div>
                  <div>
                    <span>{wasCorrected(asset, r) ? "정정 전 편차" : "편차"}</span>
                    <b className={over ? "v-warn" : ""}>{r.reference > 0 ? bps(r.deviationBps) : "-"}</b>
                  </div>
                </div>
                <div className="proof-row">
                  <span className={`proof ${r.meterSigned ? "ok" : ""}`}>
                    <Icon name="key" size={12} stroke={2.4} />
                    {r.meterSigned ? "계량기 서명" : "서명 기록 없음"}
                  </span>
                  <span
                    className={`proof ${attested >= asset.quorum ? "ok" : ""}`}
                    title={(r.attestations ?? []).map((a) => `${a.verifier} ${metric(a.reference, asset.metricUnit)}`).join(" · ") || "아직 대조 전"}
                  >
                    <Icon name="seal" size={12} stroke={2.2} />
                    검증기관 {attestedText(asset, r)}
                  </span>
                  {extra.slashed && (
                    <span className="proof slashed">
                      <Icon name="shield" size={12} stroke={2.2} />
                      보증금 {extra.slashAmount != null ? won(extra.slashAmount) : ""} 투자자에게
                    </span>
                  )}
                </div>
              </div>
              {i < list.length - 1 && <Hairline />}
            </div>
          );
        })}
        {every.length > 8 && (
          <button className="more-button" data-testid="reports-more" onClick={() => setAll(!all)}>
            {all ? "접기" : `전체 ${every.length}건 보기`}
          </button>
        )}
      </Card>
    </>
  );
}

// ----- payouts -----

function PayoutHistory({ asset, holding }: { asset: AssetT; holding?: Holding }) {
  const [all, setAll] = useState(false);
  const settled = settledReports(asset);
  const held = holding?.units ?? 0;
  const rows = [...settled].reverse();
  const shown = all ? rows : rows.slice(0, 5);
  return (
    <Card pad={16}>
      <div className="row-between" style={{ padding: "0 4px 4px" }}>
        <h3 className="heading">배당 내역</h3>
        {holding && earned(holding) > 0 ? (
          <span className="caption dim num">받은 배당 {won(holding.claimed)}</span>
        ) : (
          <span className="caption dim">정산 {settled.length}건</span>
        )}
      </div>
      {settled.length === 0 ? (
        <p className="label dim" style={{ padding: "8px 4px" }}>아직 정산된 기간이 없어요.</p>
      ) : (
        <div style={{ margin: "8px 4px 6px" }}>
          <BarChart
            height={110}
            bars={settled.slice(-20).map((r) => ({ key: String(r.index), value: perUnit(asset, r), color: "color-mix(in srgb, var(--up) 85%, transparent)" }))}
            axisLabel={(v) => `${v.toFixed(1)}원`}
          />
        </div>
      )}
      {shown.map((r) => (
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
      {rows.length > 5 && (
        <button className="more-button" onClick={() => setAll(!all)}>
          {all ? "접기" : `전체 ${rows.length}건 보기`}
        </button>
      )}
      {held > 0 && shown.length > 0 && <p className="caption dim" style={{ padding: "6px 4px 0" }}>내 배당은 지금 보유한 좌수로 계산한 값이에요.</p>}
    </Card>
  );
}

// ----- trading -----

function MarketSection({
  asset,
  holding,
  onBuy,
  onSell,
  onTransfer,
}: {
  asset: AssetT;
  holding?: Holding;
  onBuy: (seller?: string) => void;
  onSell: () => void;
  onTransfer: () => void;
}) {
  const { state, act } = useStore();
  const me = state?.account.wallet;
  const mine = asset.listings.find((l) => l.seller === me);
  const held = holding?.units ?? 0;
  const free = freeUnits(holding);
  const best = asset.listings.find((l) => l.seller !== me);
  const supply = asset.listings.reduce((s, l) => s + l.units, 0);
  return (
    <>
      <Card pad={16}>
        <div className="row-between" style={{ padding: "0 4px 8px" }}>
          <h3 className="heading">매도 호가</h3>
          <span className="caption dim num">발행가 {won(asset.unitPrice)}</span>
        </div>
        <div className="book-head caption dim">
          <span>1좌 가격</span>
          <span>수량</span>
          <span>파는 사람</span>
        </div>
        {asset.listings.length === 0 && <p className="label dim" style={{ padding: "10px 4px" }}>지금은 나온 매도 주문이 없어요.</p>}
        {asset.listings.map((l) => (
          <ListingRow key={l.seller} asset={asset} listing={l} mine={l.seller === me} onClick={l.seller === me ? undefined : () => onBuy(l.seller)} />
        ))}
        {asset.listings.length > 0 && (
          <p className="caption dim num" style={{ padding: "10px 4px 0" }}>
            {asset.listings.length}건 · 모두 {units(supply)}
            {best && ` · 최저 ${won(best.price)}`}
          </p>
        )}
      </Card>
      {held > 0 && (
        <Card>
          <div className="row-between">
            <h3 className="heading">내 주문</h3>
            <span className="caption dim num">
              보유 {units(held)} · 팔 수 있는 {units(free)}
            </span>
          </div>
          {mine ? (
            <div className="my-order">
              <div className="grow">
                <p className="row-title-15 num">
                  {units(mine.units)} · 1좌 {won(mine.price)}
                </p>
                <p className="caption dim num">다 팔리면 {won(mine.units * mine.price)} · {clock(mine.updatedAt)} 주문</p>
              </div>
              <AsyncButton className="pill pill-soft" onClick={() => act("cancel-listing", { assetId: asset.id })}>
                주문 취소
              </AsyncButton>
            </div>
          ) : (
            <p className="label dim" style={{ marginTop: 8 }}>걸어 둔 매도 주문이 없어요.</p>
          )}
          <div className="button-row" style={{ marginTop: 12 }}>
            <button className="pill pill-brand" disabled={free <= 0} onClick={onSell}>
              {mine ? "주문 더 내기" : "매도 주문"}
            </button>
            <button className="pill pill-soft" onClick={onTransfer}>
              보유자 간 이전
            </button>
          </div>
        </Card>
      )}
      <details className="card disclosure">
        <summary>
          매매는 어떻게 이뤄지나요
          <Icon name="chevronDown" size={16} stroke={2.2} />
        </summary>
        <div className="disclosure-body">
          <ul className="plain-list" style={{ marginTop: 0 }}>
            <li>대금과 수익권이 한 거래에서 함께 이동해요. 하나라도 실패하면 둘 다 취소돼요.</li>
            <li>사는 사람의 보유 자격과 일반투자자 1인당 한도({units(asset.retailCapUnits)})를 프로그램이 확인해요.</li>
            <li>주문에 건 수량과 처분제한이 걸린 수량은 다른 곳으로 옮길 수 없어요.</li>
          </ul>
        </div>
      </details>
    </>
  );
}

// ----- issuance -----

type StepState = "done" | "now" | "todo" | "stop";

function IssuanceCards({ asset, stage }: { asset: AssetT; stage: Stage }) {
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
          : stage === "issued" || stage === "redeemed"
            ? `${dateTime(asset.issuedAt)} · ${alloc != null && alloc < 1 ? `안분배정 ${Math.round(alloc * 1000) / 10}%, 초과 청약금 환불` : "청약 전량 배정"} · ${units(asset.unitsSold)} 발행`
            : stage === "closing"
              ? "청약 기간 종료, 마감 처리 대기"
              : `${dateTime(asset.offeringEnd)} 마감 예정 · 최소 ${units(asset.minUnits)}`,
      state: stage === "cancelled" ? "stop" : stage === "issued" || stage === "redeemed" ? "done" : stage === "closing" ? "now" : "todo",
    },
    {
      title: "운용",
      detail:
        stage === "issued" || stage === "redeemed"
          ? `실적 ${asset.reports.length}건 제출, ${settledCount}건 정산`
          : stage === "cancelled"
            ? "발행되지 않아 운용하지 않아요"
            : "발행 뒤 실적 검증과 배당이 시작돼요",
      state: stage === "issued" ? "now" : stage === "redeemed" ? "done" : stage === "cancelled" ? "stop" : "todo",
    },
    {
      title: "만기 상환",
      detail:
        stage === "redeemed"
          ? `${dateTime(asset.redeemedAt)} · ${won(asset.redemptionAmount)}을 보유 좌수대로 배분 · ${units(asset.unitsRetired)} 소각`
          : stage === "cancelled"
            ? "발행되지 않았어요"
            : `${fullDay(asset.maturityAt)} 만기 · 마지막 금액을 나누고 수익권을 소각해요`,
      state: stage === "redeemed" ? "done" : stage === "cancelled" ? "stop" : "todo",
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
      </Card>
      <div id="info-docs" className="anchor">
        <DocumentsCard asset={asset} />
      </div>
      <Card>
        <h3 className="heading" style={{ marginBottom: 6 }}>총량 대사</h3>
        {stage === "issued" || stage === "redeemed" ? (
          <>
            <InfoRow label="장부의 발행 수량" value={units(asset.unitsSold)} />
            {asset.unitsRetired > 0 && <InfoRow label="만기 소각" value={units(asset.unitsRetired)} />}
            {asset.unitsRetired > 0 && <InfoRow label="남은 수량" value={units(outstandingUnits(asset))} />}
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
          수익권은 배정 때만 만들어지고 발행 한도를 넘을 수 없어요. 전자등록기관이 토큰 수량과 장부의 발행 수량이 같은지
          확인해 체인에 남겨요.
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
          원문 대조를 누르면 파일을 받아 해시를 다시 계산하고, 체인에 남은 값과 같은지 보여 줘요.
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
                  <Chip text="원문 미등록" />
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

function InfoSection({ asset, holding, stage }: { asset: AssetT; holding?: Holding; stage: Stage; now: number }) {
  const issued = stage === "issued" || stage === "redeemed";
  const held = holding?.units ?? 0;
  const alloc = allocRatio(asset);
  const tones = [
    "color-mix(in srgb, var(--brand) 50%, transparent)",
    "color-mix(in srgb, var(--brand) 28%, transparent)",
    "color-mix(in srgb, var(--brand) 15%, transparent)",
  ];
  const parts = [
    { name: "투자자", bps: asset.investorShareBps, color: "var(--brand)" },
    ...asset.splits.map((s, i) => ({ name: splitRoleName(s.role), bps: s.bps, color: tones[i] ?? tones[2] })),
  ];
  return (
    <>
      <p className="group-label" id="info-issuance">발행</p>
      <IssuanceCards asset={asset} stage={stage} />

      <p className="group-label">수익과 배당</p>
      <div id="info-split" className="anchor">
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
            검증을 통과한 기간의 수익만 들어와 이 비율대로 나뉘고, 투자자 몫은 보유 좌수에 비례해 쌓여요.
          </p>
        </Card>
      </div>
      <div id="info-reserve" className="anchor">
        <ReserveCard asset={asset} />
      </div>
      {issued && <PayoutHistory asset={asset} holding={holding} />}

      {issued ? (
        <>
          <p className="group-label">탄소</p>
          <div id="info-carbon" className="anchor">
            <CarbonCard asset={asset} held={held} />
          </div>
        </>
      ) : (
        <>
          <p className="group-label">실적 검증</p>
          <div id="info-verify" className="anchor">
            <Card>
              <h3 className="heading" style={{ marginBottom: 4 }}>실적이 통과하는 조건</h3>
              <HowVerified asset={asset} />
            </Card>
          </div>
        </>
      )}

      <p className="group-label">상품 정보</p>
      <Card>
        <InfoRow label="발행인" value={asset.issuer} />
        <InfoRow label="1좌 가격" value={won(asset.unitPrice)} />
        <InfoRow label="발행 한도" value={units(asset.totalUnits)} />
        {issued && <InfoRow label="발행된 좌수" value={units(asset.unitsSold)} />}
        {issued && (
          <InfoRow
            label="배정"
            value={alloc == null ? "-" : alloc >= 1 ? "청약 전량 배정" : `안분배정 ${Math.round(alloc * 1000) / 10}%`}
          />
        )}
        <InfoRow label="최소 모집" value={units(asset.minUnits)} />
        <InfoRow label="일반투자자 1인당 한도" value={asset.retailCapUnits > 0 ? units(asset.retailCapUnits) : "없음"} />
        {issued && <InfoRow label="발행일" value={asset.issuedAt ? day(asset.issuedAt) : "-"} />}
        <InfoRow label="만기" value={fullDay(asset.maturityAt)} />
        <InfoRow label="배당 주기" value={cycle(asset.assetType)} />
        {issued && <InfoRow label="누적 정산 수익" value={won(asset.totalRevenueSettled)} />}
        <InfoRow label="검증기관" value={`${asset.verifiers.join(", ")} 중 ${asset.quorum}곳`} />
        <InfoRow label="계량기 키" value={<span className="mono">{shortWallet(asset.meter)}</span>} />
        <InfoRow label="수익권 토큰" value="Token-2022 · 계좌 기본 동결" />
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
  const { state } = useStore();
  const report: Report | undefined = asset.reports.find((r) => r.index === index);
  const holders = state?.holders.find((h) => h.assetId === asset.id)?.holders ?? [];
  const dataLink = report && !report.dataUri.startsWith("sim:") && report.dataUri ? report.dataUri : null;
  return (
    <Sheet
      size="large"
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
          <VerifyScene asset={asset} report={report} />
          {report.status === Status.settled && (
            <>
              <h3 className="heading" style={{ marginTop: 22 }}>정산된 돈의 흐름</h3>
              <MoneyFlow asset={asset} report={report} holders={holders} />
            </>
          )}
          <h3 className="heading" style={{ marginTop: 22 }}>기록</h3>
          <div style={{ marginTop: 6 }}>
            <InfoRow label="보고값" value={metric(report.metric, asset.metricUnit)} bold />
            <InfoRow label="기준값" value={report.reference > 0 ? metric(report.reference, asset.metricUnit) : "검증 전"} />
            {report.reference > 0 && (
              <InfoRow
                label={wasCorrected(asset, report) ? "정정 전 편차" : "편차"}
                value={`${bps(report.deviationBps)} (허용 ${bps(asset.toleranceBps)})`}
                color={report.deviationBps > asset.toleranceBps ? "var(--warn)" : undefined}
              />
            )}
            <InfoRow label="계량기 서명" value={report.meterSigned ? "확인됨" : "기록 없음"} color={report.meterSigned ? "var(--good)" : undefined} />
            <InfoRow label="검증기관 확인" value={`${attestedText(asset, report)} (${asset.quorum}곳 필요)`} />
            {(report.attestations ?? []).map((a) => (
              <InfoRow key={a.verifier} label={`· ${a.verifier}`} value={`기준 ${metric(a.reference, asset.metricUnit)}`} />
            ))}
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
              <p className="label dim">이 실적은 원본 파일 없이 해시만 기록됐어요.</p>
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

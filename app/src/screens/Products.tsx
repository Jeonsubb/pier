import { useState } from "react";
import { assetTypeName, compactWon, cycle, day, units, yieldText, won } from "../format";
import { Asset, Stage, stageOf, stageOrder } from "../model";
import { go, useStore } from "../store";
import { Card, Chip, DemandBar, Hairline, LoadingOrError, Screen, StageChip, Thumb, TopBar, demandLabel, useNow } from "../ui";

const filters = ["전체", "청약 중", "운용 중", "태양광", "선박"] as const;
type Filter = (typeof filters)[number];

const isOffer = (s: Stage) => s === "offering" || s === "upcoming" || s === "closing";

const matches = (f: Filter, a: Asset, now: number) => {
  const stage = stageOf(a, now);
  if (f === "청약 중") return isOffer(stage);
  if (f === "운용 중") return stage === "issued";
  if (f === "태양광") return a.assetType === 0;
  if (f === "선박") return a.assetType === 1;
  return true;
};

export function Products() {
  const { state, holding } = useStore();
  const [filter, setFilter] = useState<Filter>("전체");
  const now = useNow();
  const header = <TopBar title="상품" account />;
  if (!state) return <Screen header={header}><LoadingOrError /></Screen>;
  const assets = state.assets
    .filter((a) => matches(filter, a, now))
    .sort(
      (a, b) =>
        stageOrder[stageOf(a, now)] - stageOrder[stageOf(b, now)] ||
        (isOffer(stageOf(a, now)) ? a.offeringEnd - b.offeringEnd : (b.annualYield ?? -1) - (a.annualYield ?? -1)),
    );
  return (
    <Screen header={header}>
      <div className="filter-row">
        {filters.map((f) => (
          <button key={f} className={`filter-chip ${filter === f ? "on" : ""}`} onClick={() => setFilter(f)}>
            {f}
          </button>
        ))}
      </div>
      <div className="row-between caption dim" style={{ padding: "6px 6px 0" }}>
        <span>상품 {assets.length}개</span>
        <span>청약 중인 상품부터</span>
      </div>
      <Card pad={8}>
        {assets.length === 0 && <p className="label dim" style={{ padding: 12 }}>조건에 맞는 상품이 없어요.</p>}
        {assets.map((a, i) => (
          <div key={a.id}>
            <ProductRow asset={a} held={holding(a.id)?.units ?? 0} now={now} />
            {i < assets.length - 1 && <Hairline style={{ marginLeft: 96 }} />}
          </div>
        ))}
      </Card>
    </Screen>
  );
}

function ProductRow({ asset, held, now }: { asset: Asset; held: number; now: number }) {
  const stage = stageOf(asset, now);
  return (
    <div
      className="product-row tappable"
      role="button"
      tabIndex={0}
      onClick={() => go(`/asset/${asset.id}`)}
      onKeyDown={(e) => e.key === "Enter" && go(`/asset/${asset.id}`)}
    >
      <Thumb asset={asset} size={72} />
      <div className="grow min0">
        <div className="chips">
          <Chip text={assetTypeName(asset.assetType)} tone="brand" />
          <StageChip asset={asset} />
          {held > 0 && <Chip text="보유" />}
        </div>
        <p className="row-title ellipsis" style={{ marginTop: 5 }}>{asset.name}</p>
        {isOffer(stage) ? (
          <>
            <p className="baseline-row" style={{ marginTop: 3 }}>
              <span className="figure-18 num" style={{ color: "var(--brand)" }}>{demandLabel(asset)}</span>
              <span className="caption dim num">모집 {compactWon(asset.totalUnits * asset.unitPrice)}</span>
            </p>
            <div className="baseline-row" style={{ marginTop: 6, alignItems: "center" }}>
              <div style={{ width: 96 }}>
                <DemandBar asset={asset} height={4} />
              </div>
              <span className="caption sub num nowrap">
                {stage === "closing" ? "청약 마감, 배정 대기" : `${day(asset.offeringEnd)} 마감 · 최소 ${Math.round((asset.minUnits / Math.max(1, asset.totalUnits)) * 100)}%`}
              </span>
            </div>
          </>
        ) : stage === "issued" ? (
          <>
            <p className="baseline-row" style={{ marginTop: 3 }}>
              <span className="figure-18 num" style={{ color: asset.annualYield == null ? "var(--dim)" : "var(--up)" }}>
                {yieldText(asset.annualYield)}
              </span>
              <span className="caption dim">{cycle(asset.assetType)}</span>
            </p>
            <p className="caption sub num" style={{ marginTop: 4 }}>
              발행 {units(asset.unitsSold)}
              {asset.listings.length > 0 && ` · 매도 호가 ${won(asset.listings[0].price)}`}
            </p>
          </>
        ) : stage === "redeemed" ? (
          <p className="caption sub num" style={{ marginTop: 5 }}>
            {day(asset.redeemedAt)} 만기 상환 · {compactWon(asset.redemptionAmount)} 배분
          </p>
        ) : stage === "draft" ? (
          <p className="caption sub num" style={{ marginTop: 5 }}>
            발행 심사 중 · 모집 {compactWon(asset.totalUnits * asset.unitPrice)} · 서류 {asset.docs.length}건
          </p>
        ) : (
          <p className="caption num" style={{ marginTop: 5, color: "var(--bad)" }}>
            최소 모집에 못 미쳐 발행 취소, 청약금 전액 환불
          </p>
        )}
      </div>
    </div>
  );
}

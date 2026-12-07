import { useState } from "react";
import { assetTypeName, cycle, yieldText } from "../format";
import { Asset, soldRatio } from "../model";
import { go, useStore } from "../store";
import { Card, Chip, Hairline, LoadingOrError, ProgressBar, Screen, Thumb, TopBar } from "../ui";

const filters = ["전체", "청약 중", "태양광", "선박"] as const;
type Filter = (typeof filters)[number];

const matches = (f: Filter, a: Asset) =>
  f === "전체" ? true : f === "청약 중" ? a.open : f === "태양광" ? a.assetType === 0 : a.assetType === 1;

export function Products() {
  const { state, holding } = useStore();
  const [filter, setFilter] = useState<Filter>("전체");
  const header = <TopBar title="상품" account />;
  if (!state) return <Screen header={header}><LoadingOrError /></Screen>;
  const assets = state.assets
    .filter((a) => matches(filter, a))
    .sort((a, b) => (b.annualYield ?? -1) - (a.annualYield ?? -1));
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
        <span>배당수익률 높은 순</span>
      </div>
      <Card pad={8}>
        {assets.length === 0 && <p className="label dim" style={{ padding: 12 }}>조건에 맞는 상품이 없어요.</p>}
        {assets.map((a, i) => (
          <div key={a.id}>
            <ProductRow asset={a} held={holding(a.id)?.units ?? 0} />
            {i < assets.length - 1 && <Hairline style={{ marginLeft: 96 }} />}
          </div>
        ))}
      </Card>
    </Screen>
  );
}

function ProductRow({ asset, held }: { asset: Asset; held: number }) {
  const ratio = soldRatio(asset);
  return (
    <div className="product-row tappable" role="button" tabIndex={0} onClick={() => go(`/asset/${asset.id}`)} onKeyDown={(e) => e.key === "Enter" && go(`/asset/${asset.id}`)}>
      <Thumb asset={asset} size={72} />
      <div className="grow min0">
        <div className="chips">
          <Chip text={assetTypeName(asset.assetType)} tone="brand" />
          <Chip text={asset.open ? "청약 중" : "모집 마감"} />
          {held > 0 && <Chip text="보유" />}
        </div>
        <p className="row-title ellipsis" style={{ marginTop: 5 }}>{asset.name}</p>
        <p className="baseline-row" style={{ marginTop: 3 }}>
          <span className="figure-18 num" style={{ color: asset.annualYield == null ? "var(--dim)" : "var(--up)" }}>
            {yieldText(asset.annualYield)}
          </span>
          <span className="caption dim">{cycle(asset.assetType)}</span>
        </p>
        <div className="baseline-row" style={{ marginTop: 5, alignItems: "center" }}>
          <div style={{ width: 96 }}>
            <ProgressBar value={ratio} height={4} />
          </div>
          <span className="caption sub num">{Math.round(ratio * 100)}% 모집</span>
        </div>
      </div>
    </div>
  );
}

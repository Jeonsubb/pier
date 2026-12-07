import { useState } from "react";
import { Donut } from "../charts";
import { pct, won, yieldText } from "../format";
import { Activity, Asset, Holding, earned, earnedRatio, portfolioTotal } from "../model";
import { go, goTab, useStore } from "../store";
import { ActivityRow, AsyncButton, Card, Hairline, InfoRow, LoadingOrError, Screen, SectionHeader, StatTile, TopBar } from "../ui";
import { HoldingRow } from "./Home";

const historyFilters = [
  { label: "전체", match: () => true },
  { label: "청약", match: (a: Activity) => a.kind === "Subscribe" },
  { label: "배당", match: (a: Activity) => a.kind === "Claim" },
  { label: "이전", match: (a: Activity) => a.kind === "TransferUnits" || a.kind === "ForceTransfer" },
];

const sliceColors = ["var(--brand)", "var(--down)", "var(--warn)", "var(--up)"];

export function My() {
  const { state, act } = useStore();
  const [filter, setFilter] = useState(0);
  const header = <TopBar title="내 자산" account />;
  if (!state) return <Screen header={header}><LoadingOrError /></Screen>;
  const p = state.portfolio;
  const held = p.holdings.filter((h) => h.units > 0);
  const slices = held
    .map((h, i) => {
      const asset = state.assets.find((a) => a.id === h.assetId);
      return asset ? { key: `asset-${asset.id}`, name: asset.name, value: h.units * asset.unitPrice, color: sliceColors[i % sliceColors.length] } : null;
    })
    .filter((s): s is NonNullable<typeof s> => !!s);
  if (p.balance > 0) slices.push({ key: "cash", name: "예치금", value: p.balance, color: "color-mix(in srgb, var(--dim) 45%, transparent)" });
  const total = Math.max(1, slices.reduce((s, x) => s + x.value, 0));
  const history = state.activity.filter((a) => a.mine && historyFilters[filter].match(a));
  const gain = earned(p);
  const ratio = earnedRatio(p);

  return (
    <Screen header={header}>
      <Card>
        <span className="eyebrow">총 자산</span>
        <p className="amount-xl num" style={{ marginTop: 4 }}>{won(portfolioTotal(p))}</p>
        {gain > 0 && (
          <p className="gain-line num" style={{ marginTop: 4 }}>
            누적 배당 +{won(gain)}
            {ratio != null && ` (${pct(ratio, 2)})`}
          </p>
        )}
        {slices.length > 0 && (
          <div className="donut-row">
            <Donut slices={slices} />
            <div className="donut-legend">
              {slices.map((s) => (
                <div key={s.key}>
                  <i style={{ background: s.color }} />
                  <span className="ellipsis">{s.name}</span>
                  <strong className="num">{Math.round((s.value / total) * 100)}%</strong>
                </div>
              ))}
            </div>
          </div>
        )}
        <Hairline style={{ margin: "16px 0" }} />
        <div className="tile-row">
          <StatTile label="투자 원금" value={won(p.invested)} />
          <StatTile label="예치금" value={won(p.balance)} />
        </div>
      </Card>
      <Card>
        <div className="row-between">
          <div className="figure">
            <span className="caption dim">받을 배당</span>
            <span className="amount-l num" style={{ color: p.claimable > 0 ? "var(--up)" : "var(--ink)" }}>{won(p.claimable)}</span>
          </div>
          <AsyncButton className="pill pill-brand" disabled={p.claimable <= 0} onClick={() => act("claim-all")}>
            모두 받기
          </AsyncButton>
        </div>
        <Hairline style={{ margin: "12px 0" }} />
        <InfoRow label="지금까지 받은 배당" value={won(p.claimed)} />
      </Card>
      <SectionHeader title="보유 상품" />
      {held.length === 0 && (
        <Card>
          <p className="label dim">아직 보유한 상품이 없어요.</p>
          <button className="pill pill-brand" style={{ marginTop: 12 }} onClick={() => goTab("/products")}>
            상품 둘러보기
          </button>
        </Card>
      )}
      {held.map((h) => {
        const asset = state.assets.find((a) => a.id === h.assetId);
        return asset ? <HoldingCard key={h.assetId} asset={asset} holding={h} /> : null;
      })}
      <SectionHeader title="거래 내역" />
      <Card pad={16}>
        <div className="filter-row small">
          {historyFilters.map((f, i) => (
            <button key={f.label} className={`filter-chip sunken ${filter === i ? "on" : ""}`} onClick={() => setFilter(i)}>
              {f.label}
            </button>
          ))}
        </div>
        {history.length === 0 && <p className="label dim" style={{ padding: "12px 0" }}>거래 내역이 없어요.</p>}
        {history.map((item) => (
          <ActivityRow key={item.signature} item={item} personal />
        ))}
      </Card>
    </Screen>
  );
}

function HoldingCard({ asset, holding }: { asset: Asset; holding: Holding }) {
  const { act } = useStore();
  const invested = holding.units * asset.unitPrice;
  return (
    <Card pad={16}>
      <HoldingRow asset={asset} holding={holding} onClick={() => go(`/asset/${asset.id}`)} />
      <div className="tile-row" style={{ marginTop: 8 }}>
        <StatTile label="배당수익률" value={yieldText(asset.annualYield)} color={asset.annualYield == null ? "var(--dim)" : "var(--up)"} />
        <StatTile label="누적 배당" value={won(earned(holding))} />
        <StatTile label="수익률" value={invested > 0 ? pct(earned(holding) / invested, 2) : "0%"} />
      </div>
      <div className="row-between" style={{ padding: "12px 4px 0" }}>
        <span className="baseline-row">
          <span className="label dim">받을 배당</span>
          <strong className="num" style={{ fontSize: 15, color: holding.claimable > 0 ? "var(--up)" : "var(--ink)" }}>
            {won(holding.claimable)}
          </strong>
        </span>
        <AsyncButton disabled={holding.claimable <= 0} onClick={() => act("claim", { assetId: asset.id })}>
          받기
        </AsyncButton>
      </div>
    </Card>
  );
}

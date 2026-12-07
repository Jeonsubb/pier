import { assetTypeName, compactWon, units, won, yieldText, pct } from "../format";
import { Icon } from "../icons";
import { Asset, Holding, earned, earnedRatio, photoOf, portfolioTotal, remainingUnits, soldRatio } from "../model";
import { go, goTab, useStore } from "../store";
import {
  ActivityRow,
  AsyncButton,
  Card,
  GainText,
  Hairline,
  LoadingOrError,
  PhotoLabel,
  ProgressBar,
  Screen,
  SectionHeader,
  Thumb,
  TopBar,
} from "../ui";

export function Home() {
  const { state } = useStore();
  const header = <TopBar wordmark account />;
  if (!state) return <Screen header={header}><LoadingOrError variant="home" /></Screen>;
  const held = state.portfolio.holdings.filter((h) => h.units > 0);
  return (
    <Screen header={header}>
      <InvestmentCard />
      <Card pad={16}>
        <div className="row-between" style={{ padding: "0 4px 6px" }}>
          <h3 className="heading">보유 상품</h3>
          {held.length > 0 && <span className="label dim">{held.length}개</span>}
        </div>
        {held.length === 0 ? (
          <div style={{ padding: "6px 4px" }}>
            <p className="label dim" style={{ whiteSpace: "pre-line" }}>
              {"아직 보유한 상품이 없어요.\n청약 중인 상품을 둘러보세요."}
            </p>
            <button className="pill pill-brand" style={{ marginTop: 12 }} onClick={() => goTab("/products")}>
              상품 둘러보기
            </button>
          </div>
        ) : (
          held.map((h) => {
            const asset = state.assets.find((a) => a.id === h.assetId);
            return asset ? <HoldingRow key={h.assetId} asset={asset} holding={h} onClick={() => go(`/asset/${asset.id}`)} /> : null;
          })
        )}
      </Card>
      <SectionHeader title="청약할 수 있는 상품" trailing="전체 보기" onTrailing={() => goTab("/products")} />
      {state.assets
        .filter((a) => a.open)
        .map((a) => (
          <OfferCard key={a.id} asset={a} />
        ))}
      <SectionHeader title="최근 소식" trailing="전체 보기" onTrailing={() => goTab("/news")} />
      <Card pad={16}>
        {state.activity.length === 0 && <p className="label dim">아직 소식이 없어요.</p>}
        {state.activity.slice(0, 3).map((item) => (
          <ActivityRow key={item.signature} item={item} />
        ))}
      </Card>
      <p className="fineprint">
        배당수익률은 지금까지 정산된 실적을 1년으로 환산한 값이며 앞으로의 수익을 보장하지 않습니다. 투자 전에 상품 정보와
        유의사항을 확인해 주세요.
      </p>
    </Screen>
  );
}

/** Total at the top of the home screen, with cash and dividends to collect. */
function InvestmentCard() {
  const { state, act } = useStore();
  const p = state!.portfolio;
  const gain = earned(p);
  const ratio = earnedRatio(p);
  return (
    <Card>
      <button className="plain-block" onClick={() => goTab("/my")}>
        <span className="eyebrow">
          내 투자 <Icon name="chevronRight" size={12} stroke={2.6} />
        </span>
        <span className="amount-xl num">{won(portfolioTotal(p))}</span>
        {gain > 0 ? (
          <span className="gain-line num">
            누적 배당 +{won(gain)}
            {ratio != null && ` (${pct(ratio, 2)})`}
          </span>
        ) : (
          <span className="body-dim">아직 받은 배당이 없어요</span>
        )}
      </button>
      <Hairline style={{ margin: "16px 0" }} />
      <div className="row-between">
        <div className="figure">
          <span className="caption dim">예치금</span>
          <strong className="num">{won(p.balance)}</strong>
        </div>
        <AsyncButton onClick={() => act("faucet")}>채우기</AsyncButton>
      </div>
      <div className="row-between" style={{ marginTop: 14 }}>
        <div className="figure">
          <span className="caption dim">받을 배당</span>
          <strong className="num" style={{ color: p.claimable > 0 ? "var(--up)" : undefined }}>
            {won(p.claimable)}
          </strong>
        </div>
        <AsyncButton className="pill pill-brand" id="claim-all" disabled={p.claimable <= 0} onClick={() => act("claim-all")}>
          받기
        </AsyncButton>
      </div>
    </Card>
  );
}

/** A holding in a list: thumbnail and name on the left, value and gain on the right. */
export function HoldingRow({ asset, holding, onClick }: { asset: Asset; holding: Holding; onClick?: () => void }) {
  const invested = holding.units * asset.unitPrice;
  const gain = earned(holding);
  return (
    <div className="holding-row tappable" role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => e.key === "Enter" && onClick?.()}>
      <Thumb asset={asset} size={44} />
      <div className="grow min0">
        <p className="row-title ellipsis">{asset.name}</p>
        <p className="row-sub num">{units(holding.units)}</p>
      </div>
      <div className="align-end">
        <p className="row-title num">{won(invested)}</p>
        <GainText amount={gain} ratio={invested > 0 ? gain / invested : null} />
      </div>
    </div>
  );
}

/** Product on offer: photo, yield, and how much has been subscribed. */
export function OfferCard({ asset }: { asset: Asset }) {
  const ratio = soldRatio(asset);
  return (
    <div
      className="offer-card tappable"
      role="button"
      tabIndex={0}
      data-testid={`offer-card-${asset.id}`}
      onClick={() => go(`/asset/${asset.id}`)}
      onKeyDown={(e) => e.key === "Enter" && go(`/asset/${asset.id}`)}
    >
      <div className="offer-photo">
        <img src={photoOf(asset)} alt="" loading="lazy" />
        <div className="photo-corner">
          <PhotoLabel parts={[assetTypeName(asset.assetType), "청약 중"]} />
        </div>
      </div>
      <div className="offer-body">
        <div>
          <h3 className="offer-name ellipsis">{asset.name}</h3>
          <p className="caption-13 dim">{asset.location}</p>
        </div>
        <div className="row-between baseline" style={{ marginTop: 12 }}>
          <div>
            <p className="amount-l num" style={{ color: asset.annualYield == null ? "var(--dim)" : "var(--up)" }}>
              {yieldText(asset.annualYield)}
            </p>
            <p className="caption dim">연 환산 배당수익률</p>
          </div>
          <div className="align-end">
            <p className="figure-17 num">{won(asset.unitPrice)}</p>
            <p className="caption dim">1좌</p>
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <ProgressBar value={ratio} />
          <div className="row-between caption sub num" style={{ marginTop: 7 }}>
            <span>
              {compactWon(asset.totalUnits * asset.unitPrice)} 중 {Math.round(ratio * 100)}% 모집
            </span>
            <span>{units(remainingUnits(asset))} 남음</span>
          </div>
        </div>
      </div>
    </div>
  );
}

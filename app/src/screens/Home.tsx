import { assetTypeName, compactWon, count, cycle, dateTime, units, untilText, won, yieldText, pct } from "../format";
import { Icon } from "../icons";
import { nowSec, Asset, Holding, earned, earnedRatio, photoOf, portfolioTotal, stageOf, stageOrder } from "../model";
import { go, goTab, useStore } from "../store";
import {
  ActivityRow,
  AsyncButton,
  Card,
  Chip,
  DemandBar,
  GainText,
  Hairline,
  LoadingOrError,
  PhotoLabel,
  ProgressBar,
  Screen,
  SectionHeader,
  StageChip,
  Thumb,
  TopBar,
  demandLabel,
  stageText,
  useNow,
} from "../ui";

export function Home() {
  const { state } = useStore();
  const header = <TopBar wordmark account />;
  if (!state) return <Screen header={header}><LoadingOrError variant="home" /></Screen>;
  const held = state.portfolio.holdings.filter((h) => h.units > 0);
  const now = nowSec();
  const offers = state.assets.filter((a) => stageOf(a, now) === "offering");
  const running = state.assets
    .filter((a) => stageOf(a, now) !== "offering")
    .sort((a, b) => stageOrder[stageOf(a, now)] - stageOrder[stageOf(b, now)] || (b.annualYield ?? -1) - (a.annualYield ?? -1));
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
      {offers.length === 0 && (
        <Card>
          <p className="label dim">지금 청약을 받는 상품이 없어요. 새 상품은 발행 심사를 거쳐 청약이 열립니다.</p>
        </Card>
      )}
      {offers.map((a) => (
        <OfferCard key={a.id} asset={a} />
      ))}
      {running.length > 0 && (
        <>
          <SectionHeader title="운용 중인 상품" trailing="전체 보기" onTrailing={() => goTab("/products")} />
          <Card pad={8}>
            {running.map((a, i) => (
              <div key={a.id}>
                <CompactRow asset={a} />
                {i < running.length - 1 && <Hairline style={{ marginLeft: 70 }} />}
              </div>
            ))}
          </Card>
        </>
      )}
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
      {p.pendingSubscriptions > 0 && (
        <div className="row-between" style={{ marginTop: 14 }}>
          <div className="figure">
            <span className="caption dim">청약 대기금</span>
            <strong className="num">{won(p.pendingSubscriptions)}</strong>
          </div>
          <span className="caption dim">마감 후 배정, 남는 금액은 환불</span>
        </div>
      )}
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
        <p className="row-sub num baseline-row" style={{ gap: 6 }}>
          <span>{units(holding.units)}</span>
          {holding.locked > 0 && <Chip text={`처분제한 ${count(holding.locked)}좌`} tone="warn" />}
          {(holding.listed ?? 0) > 0 && <Chip text={`매도 주문 ${count(holding.listed)}좌`} tone="brand" />}
        </p>
      </div>
      <div className="align-end">
        <p className="row-title num">{won(invested)}</p>
        <GainText amount={gain} ratio={invested > 0 ? gain / invested : null} />
      </div>
    </div>
  );
}

/** Product on offer: photo, how much has been asked for, and when it closes. */
export function OfferCard({ asset }: { asset: Asset }) {
  const now = useNow();
  const stage = stageText(asset, now);
  const open = stage.stage === "offering" || stage.stage === "closing" || stage.stage === "upcoming";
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
          <PhotoLabel parts={[assetTypeName(asset.assetType), stage.text]} />
        </div>
      </div>
      <div className="offer-body">
        <div>
          <h3 className="offer-name ellipsis">{asset.name}</h3>
          <p className="caption-13 dim">{asset.location}</p>
        </div>
        {open ? (
          <>
            <div className="row-between baseline" style={{ marginTop: 12 }}>
              <div>
                <p className="amount-l num" style={{ color: "var(--brand)" }}>
                  {demandLabel(asset)}
                </p>
                <p className="caption dim">
                  {count(asset.unitsRequested)}좌 청약 · {asset.subscriberCount}명
                </p>
              </div>
              <div className="align-end">
                <p className="figure-17 num">{compactWon(asset.totalUnits * asset.unitPrice)}</p>
                <p className="caption dim">모집 금액</p>
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <DemandBar asset={asset} />
              <div className="row-between caption sub num" style={{ marginTop: 7 }}>
                <span>최소 모집 {Math.round((asset.minUnits / Math.max(1, asset.totalUnits)) * 100)}%</span>
                <span>
                  {dateTime(asset.offeringEnd)} 마감 · {untilText(asset.offeringEnd, now)}
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="row-between baseline" style={{ marginTop: 12 }}>
            <div>
              <p className="amount-l num" style={{ color: asset.annualYield == null ? "var(--dim)" : "var(--up)" }}>
                {yieldText(asset.annualYield)}
              </p>
              <p className="caption dim">연 환산 배당수익률</p>
            </div>
            <div className="align-end">
              <p className="figure-17 num">{units(asset.unitsSold)}</p>
              <p className="caption dim">발행</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** One line per product: thumbnail, name, stage and the figure that matters at that stage. */
export function CompactRow({ asset }: { asset: Asset }) {
  const stage = stageOf(asset);
  return (
    <div
      className="compact-row tappable"
      role="button"
      tabIndex={0}
      onClick={() => go(`/asset/${asset.id}`)}
      onKeyDown={(e) => e.key === "Enter" && go(`/asset/${asset.id}`)}
    >
      <Thumb asset={asset} size={46} />
      <div className="grow min0">
        <p className="row-title ellipsis">{asset.name}</p>
        <p className="baseline-row" style={{ marginTop: 3, gap: 6 }}>
          <StageChip asset={asset} />
          <span className="caption dim num">
            {stage === "issued" || stage === "redeemed" ? `발행 ${units(asset.unitsSold)}` : `모집 ${compactWon(asset.totalUnits * asset.unitPrice)}`}
          </span>
        </p>
      </div>
      <div className="align-end">
        {stage === "issued" ? (
          <p className="figure-17 num" style={{ color: asset.annualYield == null ? "var(--dim)" : "var(--up)" }}>
            {yieldText(asset.annualYield)}
          </p>
        ) : (
          <p className="caption dim">{stage === "draft" ? "심사 중" : stage === "cancelled" ? "전액 환불" : stage === "redeemed" ? "만기 상환" : ""}</p>
        )}
      </div>
    </div>
  );
}

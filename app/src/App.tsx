import { config, explorerUrl } from "./chain";
import { timeOfDay } from "./format";
import { Icon, IconName } from "./icons";
import { shortWallet } from "./model";
import { AssetScreen } from "./screens/Asset";
import { Console } from "./screens/Console";
import { Home } from "./screens/Home";
import { Connection, Credits, Guide, More } from "./screens/More";
import { My } from "./screens/My";
import { News, PipelineCard } from "./screens/News";
import { Products } from "./screens/Products";
import { Route, go, goTab, useRoute, useStore } from "./store";
import { ActivityRow, NoticeBanner } from "./ui";
import { ChainProgress } from "./visual/progress";
import { LiveBoard } from "./visual/LiveBoard";

type Tab = "home" | "products" | "my" | "news" | "more";

const tabs: { key: Tab; label: string; icon: IconName; path: string }[] = [
  { key: "home", label: "홈", icon: "home", path: "/" },
  { key: "products", label: "상품", icon: "grid", path: "/products" },
  { key: "my", label: "내 자산", icon: "pie", path: "/my" },
  { key: "news", label: "소식", icon: "bell", path: "/news" },
  { key: "more", label: "전체", icon: "menu", path: "/more" },
];

function screenFor(route: Route) {
  const [first, second] = route.path;
  switch (first) {
    case "asset":
      return { tab: null, view: <AssetScreen id={Number(second)} initial={route.query.get("tab")} /> };
    case "products":
      return { tab: "products" as Tab, view: <Products /> };
    case "my":
      return { tab: "my" as Tab, view: <My /> };
    case "news":
      return { tab: "news" as Tab, view: <News /> };
    case "more":
      if (second === "console") return { tab: "more" as Tab, view: <Console /> };
      if (second === "guide") return { tab: null, view: <Guide /> };
      if (second === "connection") return { tab: null, view: <Connection /> };
      if (second === "credits") return { tab: null, view: <Credits /> };
      return { tab: "more" as Tab, view: <More /> };
    default:
      return { tab: "home" as Tab, view: <Home /> };
  }
}

function TabBar({ active }: { active: Tab }) {
  return (
    <nav className="tabbar glass" aria-label="탭">
      {tabs.map((t) => (
        <button
          key={t.key}
          className={active === t.key ? "on" : ""}
          aria-current={active === t.key ? "page" : undefined}
          onClick={() => goTab(t.path)}
        >
          <Icon name={t.icon} size={23} stroke={2.2} />
          <span>{t.label}</span>
        </button>
      ))}
    </nav>
  );
}

function PhoneApp() {
  const route = useRoute();
  const { tab, view } = screenFor(route);
  return (
    <div className="app">
      <div className="app-view" key={route.path.join("/")}>
        {view}
      </div>
      {tab && <TabBar active={tab} />}
      <div id="overlay-root" />
      <ChainProgress />
      <NoticeBanner />
    </div>
  );
}

/** Desktop only: what this is and how to try it. */
function IntroPanel() {
  const { state, switchAccount } = useStore();
  const programId = state?.programId ?? config.programId;
  const firstOffer = state?.assets.find((a) => a.open);
  const traded = state?.assets.find((a) => a.status === 2 && a.listings.length > 0);
  const tour: [string, () => void][] = [
    ["청약 중인 상품에 청약하고 서류 원문 대조해 보기", () => go(firstOffer ? `/asset/${firstOffer.id}` : "/products")],
    ["운용 중인 상품을 다른 보유자에게서 매수하기", () => go(traded ? `/asset/${traded.id}?tab=market` : "/products")],
    ["데모 콘솔에서 새 상품 등록, 심사 승인, 마감·배정", () => go("/more/console")],
    ["실적 제출과 대조(검증기관 2곳), 부풀린 실적 보류", () => go("/more/console")],
    ["값 바꿔 제출하면 계량기 서명이 맞지 않아 거부되는지 보기", () => go("/more/console")],
    ["만기가 된 상품의 상환과 수익권 소각", () => go("/more/console")],
    ["박서준 계좌로 바꿔 청약이 거부되는지 보기", () => switchAccount("investorD")],
    ["발표용 부산 관제 화면 열기", () => go("/live")],
  ];
  return (
    <aside className="side side-left">
      <div className="brand-block">
        <img src="icon.png" alt="" width={52} height={52} />
        <div>
          <h1>Pier</h1>
          <p>부산 실물자산 수익권</p>
        </div>
      </div>
      <p className="side-lead">부산의 실물자산에 조각으로 투자하고, 검증을 통과한 실적만큼 배당을 받는 서비스입니다.</p>
      <h2 className="side-title">둘러보는 순서</h2>
      <ol className="tour">
        {tour.map(([label, run], i) => (
          <li key={label}>
            <button onClick={run}>
              <span className="tour-num">{i + 1}</span>
              <span>{label}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="side-meta">
        <div>
          <span className={`live-dot ${state ? "on" : ""}`} />
          {state?.network ?? "연결하는 중"}
        </div>
        <a href={explorerUrl("address", programId)} target="_blank" rel="noreferrer">
          프로그램 {shortWallet(programId)} <Icon name="arrowUpRight" size={12} stroke={2.4} />
        </a>
      </div>
      <p className="side-note">
        화면의 숫자는 모두 솔라나에 기록된 값을 읽어 온 것입니다. 예치금은 테스트 원화이고 설비와 선박은 가상입니다.
      </p>
    </aside>
  );
}

/** Desktop only: what is happening on chain right now. */
function LivePanel() {
  const { state, updatedAt, loading } = useStore();
  return (
    <aside className="side side-right">
      <div className="side-head">
        <h2 className="side-title">체인 기록</h2>
        <span className="side-updated">
          {loading ? "읽는 중" : updatedAt ? `${timeOfDay(updatedAt)} 기준` : ""}
        </span>
      </div>
      {state ? (
        <>
          <div className="side-stack">
            {state.assets.map((a) => (
              <PipelineCard key={a.id} asset={a} compact />
            ))}
          </div>
          <div className="card side-feed" style={{ padding: 16 }}>
            {state.activity.slice(0, 10).map((item) => (
              <ActivityRow key={item.signature} item={item} />
            ))}
            {state.activity.length === 0 && <p className="label dim">아직 기록이 없어요.</p>}
          </div>
        </>
      ) : (
        <div className="side-stack">
          <div className="sk" style={{ height: 120, borderRadius: 24 }} />
          <div className="sk" style={{ height: 320, borderRadius: 24 }} />
        </div>
      )}
    </aside>
  );
}

export function App() {
  const route = useRoute();
  if (route.path[0] === "live") {
    return (
      <>
        <LiveBoard />
        <div id="overlay-root" />
        <ChainProgress />
        <NoticeBanner />
      </>
    );
  }
  return (
    <div className="stage">
      <IntroPanel />
      <PhoneApp />
      <LivePanel />
    </div>
  );
}

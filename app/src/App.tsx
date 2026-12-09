import { EmptyNote, Mascot } from "./visual/Mascot";
import "./shell.css";
import { config, explorerUrl } from "./chain";
import { compactWon, pct, timeOfDay } from "./format";
import { Icon, IconName } from "./icons";
import { shortWallet } from "./model";
import { AssetScreen } from "./screens/Asset";
import { Console } from "./screens/Console";
import { Home } from "./screens/Home";
import { Connection, Credits, Guide, More, TrialLine } from "./screens/More";
import { My } from "./screens/My";
import { News, PipelineCard } from "./screens/News";
import { Products } from "./screens/Products";
import { Route, go, goTab, useRoute, useStore } from "./store";
import { ActivityRow, NoticeBanner } from "./ui";
import { ChainProgress } from "./visual/progress";
import { LiveBoard } from "./visual/LiveBoard";
import { LogoMark } from "./visual/Logo";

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
    case "console":
      return { tab: null, view: <Console /> };
    case "more":
      if (second === "console") return { tab: null, view: <Console /> };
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

/** Desktop only: what the service is, three live figures, and where to go. */
function IntroPanel() {
  const { state } = useStore();
  const programId = state?.programId ?? config.programId;
  const assets = state?.assets ?? [];
  const firstOffer = assets.find((a) => a.open);
  const traded = assets.find((a) => a.status === 2 && a.listings.length > 0);
  const running = assets.filter((a) => a.status === 2).length;
  const toInvestors = assets.reduce((sum, a) => sum + a.totalToInvestors, 0);
  let checked = 0;
  let passed = 0;
  for (const a of assets) {
    for (const r of a.reports) {
      if (r.reference > 0) {
        checked += 1;
        if (r.deviationBps <= a.toleranceBps) passed += 1;
      }
    }
  }
  const figures: [string, string][] = [
    ["운용 중 상품", state ? `${running}개` : "-"],
    ["누적 투자자 배당", state ? compactWon(toInvestors) : "-"],
    ["검증 통과율", state && checked > 0 ? pct(passed / checked, 1) : "-"],
  ];
  const links: [IconName, string, string, () => void][] = [
    ["globe", "부산 관제 화면", "지도 위에서 보는 정산과 탄소감축", () => go("/live")],
    ["sliders", "기관 콘솔", "발행인, 검증기관 등 기관이 하는 일", () => go("/console")],
    ["book", "서비스 안내", "발행부터 배당까지 어떻게 움직이나", () => go("/more/guide")],
  ];
  const tour: [string, () => void][] = [
    ["청약 중인 상품에 청약해 보기", () => go(firstOffer ? `/asset/${firstOffer.id}` : "/products")],
    ["운용 중인 상품의 검증 기록 보기", () => go(traded ? `/asset/${traded.id}?tab=verification` : "/products")],
    ["다른 보유자에게서 매수하기", () => go(traded ? `/asset/${traded.id}?tab=market` : "/products")],
    ["기관 콘솔에서 부풀린 실적이 걸리는지 보기", () => go("/console")],
  ];
  return (
    <aside className="side side-left">
      <div className="brand-block">
        <LogoMark size={44} scale={false} />
        <div>
          <h1>Pier</h1>
          <p>부산 실물자산 수익권</p>
        </div>
      </div>
      <p className="side-lead">검증을 통과한 실적만큼만 배당되는 부산 실물자산 투자</p>
      <div className="intro-figures">
        {figures.map(([label, value]) => (
          <div key={label}>
            <strong className="num">{value}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      <nav className="intro-links" aria-label="바로 가기">
        {links.map(([icon, title, detail, run]) => (
          <button key={title} onClick={run}>
            <span className="intro-link-icon">
              <Icon name={icon} size={18} stroke={1.9} />
            </span>
            <span className="intro-link-text">
              <strong>{title}</strong>
              <small>{detail}</small>
            </span>
            <Icon name="chevronRight" size={14} stroke={2.6} className="dim" />
          </button>
        ))}
      </nav>
      <details className="intro-tour">
        <summary>
          <Mascot pose="guide" size={44} />
          처음이라면 3분 둘러보기
          <Icon name="chevronDown" size={14} stroke={2.6} />
        </summary>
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
      </details>
      <div className="side-meta">
        <div>
          <span className={`live-dot ${state ? "on" : ""}`} />
          {state?.network ?? "연결하는 중"}
        </div>
        <a href={explorerUrl("address", programId)} target="_blank" rel="noreferrer">
          프로그램 {shortWallet(programId)} <Icon name="arrowUpRight" size={12} stroke={2.4} />
        </a>
      </div>
    </aside>
  );
}

/** Desktop only: what is happening on chain right now. */
function LivePanel() {
  const { state, updatedAt, loading } = useStore();
  return (
    <aside className="side side-right">
      <div className="side-head">
        <h2 className="side-title">실시간 기록</h2>
        <span className="side-updated">
          {loading ? "읽는 중" : updatedAt ? `${timeOfDay(updatedAt)} 기준` : ""}
        </span>
      </div>
      {state ? (
        <>
          <div className="card side-feed" style={{ padding: 16 }}>
            {state.activity.slice(0, 6).map((item) => (
              <ActivityRow key={item.signature} item={item} />
            ))}
            {state.activity.length === 0 && <EmptyNote text="아직 기록이 없어요." />}
          </div>
          <h2 className="side-title">상품 현황</h2>
          <div className="side-stack">
            {state.assets.map((a) => (
              <PipelineCard key={a.id} asset={a} compact />
            ))}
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
      <TrialLine variant="strip" />
    </div>
  );
}

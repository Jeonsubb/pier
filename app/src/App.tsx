import { config } from "./chain";
import { Notices } from "./components";
import { Process } from "./Process";
import { AssetScreen, Home, More, My } from "./screens";
import { AppProvider, useApp, useRoute } from "./store";

function Phone() {
  const { account } = useApp();
  const route = useRoute();
  const assetMatch = /^\/asset\/(\d+)/.exec(route);
  const tab = route.startsWith("/my") ? "my" : route.startsWith("/process") ? "process" : route.startsWith("/more") ? "more" : "home";
  const titles: Record<string, string> = { my: "내 자산", process: "진행 과정", more: "전체" };

  return (
    <div className="phone">
      <header className="app-head">
        {assetMatch ? (
          <a className="back" href="#/" aria-label="뒤로">
            ‹
          </a>
        ) : (
          <a className="brand" href="#/">
            Pier
          </a>
        )}
        <div className="app-title">{assetMatch ? "" : (titles[tab] ?? "")}</div>
        <a className="account" href="#/more">
          {account.label}
        </a>
      </header>
      <div className="app-body">
        {assetMatch ? (
          <AssetScreen id={Number(assetMatch[1])} />
        ) : tab === "my" ? (
          <My />
        ) : tab === "process" ? (
          <Process />
        ) : tab === "more" ? (
          <More />
        ) : (
          <Home />
        )}
      </div>
      <nav className="tabbar">
        <a className={tab === "home" ? "on" : ""} href="#/">
          홈
        </a>
        <a className={tab === "my" ? "on" : ""} href="#/my">
          내 자산
        </a>
        <a className={`only-narrow ${tab === "process" ? "on" : ""}`} href="#/process">
          진행 과정
        </a>
        <a className={tab === "more" ? "on" : ""} href="#/more">
          전체
        </a>
      </nav>
    </div>
  );
}

function Stage() {
  const route = useRoute();
  const assetMatch = /^\/asset\/(\d+)/.exec(route);
  return (
    <div className="stage">
      <div className="stage-phone">
        <div className="stage-caption">
          <strong>투자자가 쓰는 앱</strong>
          <span>{config.cluster === "devnet" ? "솔라나 devnet" : "로컬 테스트 네트워크"} · 테스트 원화</span>
        </div>
        <Phone />
      </div>
      <div className="stage-process">
        <Process focusId={assetMatch ? Number(assetMatch[1]) : undefined} />
      </div>
      <Notices />
    </div>
  );
}

export function App() {
  return (
    <AppProvider>
      <Stage />
    </AppProvider>
  );
}

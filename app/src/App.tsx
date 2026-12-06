import { config, roles } from "./chain";
import { Activity } from "./pages/Activity";
import { AssetDetail } from "./pages/AssetDetail";
import { AssetList } from "./pages/AssetList";
import { Holders } from "./pages/Holders";
import { Register } from "./pages/Register";
import { AppProvider, Notices, useApp, useRoute } from "./ui";

function Shell() {
  const { role, setRole } = useApp();
  const route = useRoute();
  const assetMatch = /^\/asset\/(\d+)/.exec(route);
  const is = (prefix: string) => (prefix === "/" ? route === "/" || route.startsWith("/asset") : route.startsWith(prefix));

  return (
    <>
      <header className="top">
        <div className="top-inner">
          <a className="brand" href="#/">
            Pier
          </a>
          <nav>
            <a className={is("/") ? "on" : ""} href="#/">
              자산
            </a>
            <a className={is("/holders") ? "on" : ""} href="#/holders">
              자격 관리
            </a>
            <a className={is("/activity") ? "on" : ""} href="#/activity">
              활동 기록
            </a>
          </nav>
          <label className="role">
            <span>역할</span>
            <select value={role.id} onChange={(e) => setRole(e.target.value)}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="demo-bar">
          데모 환경입니다. {config.cluster === "devnet" ? "솔라나 devnet" : "로컬 테스트 네트워크"}에서 동작하고, 돈은 테스트 원화 토큰입니다.{" "}
          <span className="role-hint">{role.hint}</span>
        </div>
      </header>
      <main>
        {assetMatch ? (
          <AssetDetail id={Number(assetMatch[1])} />
        ) : route.startsWith("/register") ? (
          <Register />
        ) : route.startsWith("/holders") ? (
          <Holders />
        ) : route.startsWith("/activity") ? (
          <Activity />
        ) : (
          <AssetList />
        )}
      </main>
      <Notices />
    </>
  );
}

export function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}

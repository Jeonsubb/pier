import { ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Account, PROGRAM_ID, accounts, connection } from "./chain";
import { explain } from "./errors";

export { explain };

type Notice = { id: number; kind: "ok" | "error"; text: string; signature?: string };

type AppState = {
  /** Investor account that is using the app right now. */
  account: Account;
  setAccount: (id: string) => void;
  /** Bumps whenever something on chain changed. */
  tick: number;
  refresh: () => void;
  /** Runs an on-chain action, reports the result, and reloads data. */
  run: (label: string, action: () => Promise<string | void>, okText?: string) => Promise<boolean>;
  notify: (kind: "ok" | "error", text: string, signature?: string) => void;
  notices: Notice[];
  dismiss: (id: number) => void;
};

const Ctx = createContext<AppState | null>(null);
export const useApp = () => useContext(Ctx)!;

export function AppProvider({ children }: { children: ReactNode }) {
  const [accountId, setAccountId] = useState(() => localStorage.getItem("pier-account") ?? "investorA");
  const [tick, setTick] = useState(0);
  const [notices, setNotices] = useState<Notice[]>([]);
  const nextId = useRef(1);
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];

  const setAccount = useCallback((id: string) => {
    localStorage.setItem("pier-account", id);
    setAccountId(id);
  }, []);
  const refresh = useCallback(() => setTick((t) => t + 1), []);
  const dismiss = useCallback((id: number) => setNotices((list) => list.filter((n) => n.id !== id)), []);
  const notify = useCallback(
    (kind: "ok" | "error", text: string, signature?: string) => {
      const id = nextId.current++;
      setNotices((list) => [...list.slice(-2), { id, kind, text, signature }]);
      setTimeout(() => dismiss(id), kind === "ok" ? 6000 : 10000);
    },
    [dismiss],
  );

  const run = useCallback(
    async (label: string, action: () => Promise<string | void>, okText?: string) => {
      try {
        const signature = await action();
        notify("ok", okText ?? `${label} 완료`, signature || undefined);
        refresh();
        return true;
      } catch (err) {
        console.error(err);
        notify("error", `${label} 거부: ${explain(err)}`);
        refresh();
        return false;
      }
    },
    [notify, refresh],
  );

  // Reload when anyone, in any tab or device, touches the program.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const bump = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 600);
    };
    let subscription: number | undefined;
    try {
      subscription = connection.onLogs(PROGRAM_ID, bump, "confirmed");
    } catch {
      /* websocket not available; the interval below still refreshes */
    }
    const interval = setInterval(refresh, 20_000);
    return () => {
      clearTimeout(timer);
      clearInterval(interval);
      if (subscription !== undefined) connection.removeOnLogsListener(subscription).catch(() => {});
    };
  }, [refresh]);

  return (
    <Ctx.Provider value={{ account, setAccount, tick, refresh, run, notify, notices, dismiss }}>
      {children}
    </Ctx.Provider>
  );
}

/** Loads data, keeping the previous result on screen while a reload is in flight. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]): { data?: T; error?: string; loading: boolean } {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    load()
      .then((data) => alive && setState({ data, loading: false }))
      .catch((err) => alive && setState((s) => ({ data: s.data, error: explain(err), loading: false })));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

export function useRoute(): string {
  const [route, setRoute] = useState(() => window.location.hash.slice(1) || "/");
  useEffect(() => {
    const onChange = () => setRoute(window.location.hash.slice(1) || "/");
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

export const go = (path: string) => {
  window.location.hash = path;
};

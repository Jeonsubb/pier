import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { config } from "./chain";
import { ActionResponse, getState, perform } from "./api";
import { PROGRAM_ID, connection } from "./chain";
import { explain } from "./errors";
import type { AppState, Asset, Holding } from "./model";
import { syncClock } from "./model";
import { track } from "./visual/progress";

export type Notice = { id: number; text: string; tone: "ok" | "warn" | "error"; link?: string | null };

type Store = {
  state: AppState | null;
  /** Set when the first load failed and there is nothing to show. */
  error: string | null;
  accountId: string;
  /** A reload is in flight. */
  loading: boolean;
  /** The account was switched and its data has not arrived yet. */
  switching: boolean;
  updatedAt: number;
  refresh: () => Promise<void>;
  switchAccount: (id: string) => void;
  /** Runs an action and reloads. The caller decides how to show the outcome. */
  request: (name: string, body?: Record<string, unknown>) => Promise<ActionResponse>;
  /** Runs an action, shows the outcome as a notice, and reloads. Returns whether it went through. */
  act: (name: string, body?: Record<string, unknown>) => Promise<boolean>;
  notice: Notice | null;
  show: (text: string, tone: Notice["tone"], link?: string | null) => void;
  dismiss: () => void;
  asset: (id: number) => Asset | undefined;
  holding: (assetId: number) => Holding | undefined;
};

const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

// The public devnet RPC is rate limited; poll it less often than a local node.
const POLL_MS = config.cluster === "devnet" ? 30_000 : 15_000;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accountId, setAccountId] = useState(() => localStorage.getItem("pier-account") ?? "investorA");
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);

  const accountRef = useRef(accountId);
  const inflight = useRef<Promise<void> | null>(null);
  const again = useRef(false);
  const noticeId = useRef(1);
  const noticeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const load = useCallback(async () => {
    const id = accountRef.current;
    setLoading(true);
    try {
      const next = await getState(id);
      // A switch happened while this was loading; the next pass picks up the new account.
      if (id === accountRef.current) {
        syncClock((next as any).now);
        setState(next);
        setError(null);
        setUpdatedAt(Date.now());
      } else {
        again.current = true;
      }
    } catch (err) {
      console.error(err);
      setError(`솔라나 네트워크에서 읽어 오지 못했습니다. ${explain(err)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  /** Coalesces overlapping reloads: at most one in flight and one queued. */
  const refresh = useCallback((): Promise<void> => {
    if (inflight.current) {
      again.current = true;
      return inflight.current;
    }
    const run = (async () => {
      do {
        again.current = false;
        await load();
      } while (again.current);
      inflight.current = null;
    })();
    inflight.current = run;
    return run;
  }, [load]);

  const switchAccount = useCallback(
    (id: string) => {
      localStorage.setItem("pier-account", id);
      accountRef.current = id;
      setAccountId(id);
      void refresh();
    },
    [refresh],
  );

  const dismiss = useCallback(() => setNotice(null), []);
  const show = useCallback((text: string, tone: Notice["tone"], link?: string | null) => {
    const next = { id: noticeId.current++, text, tone, link };
    setNotice(next);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(
      () => setNotice((n) => (n?.id === next.id ? null : n)),
      tone === "ok" ? 3800 : 5500,
    );
  }, []);

  const run = useCallback(async (name: string, body: Record<string, unknown>): Promise<ActionResponse> => {
    try {
      return await track(name, () => perform(name, { account: accountRef.current, ...body }));
    } catch (err) {
      return { ok: false, error: explain(err) };
    }
  }, []);

  const request = useCallback(
    async (name: string, body: Record<string, unknown> = {}) => {
      const result = await run(name, body);
      await refresh();
      return result;
    },
    [run, refresh],
  );

  const act = useCallback(
    async (name: string, body: Record<string, unknown> = {}) => {
      const result = await run(name, body);
      if (result.ok) show(result.text, result.warn ? "warn" : "ok", result.explorer);
      else show(result.error, "error");
      await refresh();
      return result.ok;
    },
    [run, refresh, show],
  );

  // First load, polling while the page is visible, and a reload whenever the program is touched.
  useEffect(() => {
    void refresh();
    const tick = setInterval(() => {
      if (!document.hidden) void refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let subscription: number | undefined;
    try {
      subscription = connection.onLogs(
        PROGRAM_ID,
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => void refresh(), 900);
        },
        "confirmed",
      );
    } catch {
      /* no websocket; polling still runs */
    }
    return () => {
      clearInterval(tick);
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      if (subscription !== undefined) connection.removeOnLogsListener(subscription).catch(() => {});
    };
  }, [refresh]);

  const value = useMemo<Store>(
    () => ({
      state,
      error,
      accountId,
      loading,
      switching: !!state && state.account.id !== accountId,
      updatedAt,
      refresh,
      switchAccount,
      request,
      act,
      notice,
      show,
      dismiss,
      asset: (id) => state?.assets.find((a) => a.id === id),
      holding: (assetId) => state?.portfolio.holdings.find((h) => h.assetId === assetId),
    }),
    [state, error, accountId, loading, updatedAt, refresh, switchAccount, request, act, notice, show, dismiss],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// ----- routing (hash based, so it works from a static host) -----

export type Route = { path: string[]; query: URLSearchParams };

function parse(): Route {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const [p, q] = raw.split("?");
  return { path: p.split("/").filter(Boolean), query: new URLSearchParams(q ?? "") };
}

let depth = 0;

export function useRoute(): Route {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const onChange = () => setRoute(parse());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return route;
}

/** Opens a screen inside the app. */
export function go(path: string) {
  if (`#${path}` === window.location.hash) return;
  depth += 1;
  window.location.hash = path;
}

/** Goes back within the app, or to the given screen when the page was opened directly. */
export function back(fallback = "/") {
  if (depth > 0) {
    depth -= 1;
    window.history.back();
  } else {
    window.location.replace(`#${fallback}`);
  }
}

/** Switching tabs starts a fresh stack, like a tab bar does. */
export function goTab(path: string) {
  depth = 0;
  window.location.replace(`#${path}`);
}

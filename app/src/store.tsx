import { ReactNode, createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Account, PROGRAM_ID, accounts, connection } from "./chain";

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

const messages: Record<string, string> = {
  Unauthorized: "이 계정에는 권한이 없습니다.",
  IssuerNotApproved: "승인된 발행인만 자산을 등록할 수 있습니다.",
  InvestorNotApproved: "보유 승인을 받지 않은 지갑입니다.",
  OfferingClosed: "모집이 마감됐습니다.",
  NotEnoughUnits: "좌수가 부족합니다.",
  RetailCapExceeded: "일반투자자 보유 한도를 넘습니다.",
  SplitsMustSumToWhole: "배분 비율의 합이 100%가 아닙니다.",
  SplitAccountsMismatch: "배분 대상 계좌가 자산 정보와 다릅니다.",
  WrongReportStatus: "지금 상태에서는 할 수 없는 처리입니다.",
  NoUnitsOutstanding: "발행된 좌수가 없습니다.",
  NothingToClaim: "받을 배당이 없습니다.",
  StringTooLong: "입력한 글자가 너무 깁니다.",
  InvalidArgument: "입력값이 올바르지 않습니다.",
  MathOverflow: "계산 범위를 넘었습니다.",
  AccountNotInitialized: "보유 승인 기록이 없는 지갑입니다.",
};

export function explain(err: any): string {
  const code = err?.error?.errorCode?.code;
  if (code && messages[code]) return messages[code];
  const text = `${err?.message ?? err}`;
  for (const [key, message] of Object.entries(messages)) {
    if (text.includes(key)) return message;
  }
  if (text.includes("insufficient funds")) return "테스트 원화 잔액이 부족합니다.";
  if (text.includes("frozen")) return "수익권 토큰은 플랫폼을 거치지 않고는 옮길 수 없습니다.";
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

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

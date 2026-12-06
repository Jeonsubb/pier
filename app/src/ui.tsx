import {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Role, explorerUrl, roles } from "./chain";

// ----- shared state: who is acting, and when to reload -----

type Notice = { id: number; kind: "ok" | "error"; text: string; signature?: string };

type AppState = {
  role: Role;
  setRole: (id: string) => void;
  /** Bumps whenever something on chain changed. */
  tick: number;
  /** Runs an on-chain action, reports the result, and reloads data. */
  run: (label: string, action: () => Promise<string | void>) => Promise<boolean>;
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
  if (text.includes("frozen")) return "이 토큰은 플랫폼을 거치지 않고는 옮길 수 없습니다.";
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [roleId, setRoleId] = useState(() => localStorage.getItem("pier-role") ?? "visitor");
  const [tick, setTick] = useState(0);
  const [notices, setNotices] = useState<Notice[]>([]);
  const nextId = useRef(1);
  const role = roles.find((r) => r.id === roleId) ?? roles[0];

  const setRole = useCallback((id: string) => {
    localStorage.setItem("pier-role", id);
    setRoleId(id);
  }, []);

  const dismiss = useCallback((id: number) => {
    setNotices((list) => list.filter((n) => n.id !== id));
  }, []);

  const push = useCallback(
    (notice: Omit<Notice, "id">) => {
      const id = nextId.current++;
      setNotices((list) => [...list.slice(-3), { ...notice, id }]);
      setTimeout(() => dismiss(id), notice.kind === "ok" ? 7000 : 12000);
    },
    [dismiss],
  );

  const run = useCallback(
    async (label: string, action: () => Promise<string | void>) => {
      try {
        const signature = await action();
        push({ kind: "ok", text: `${label} 완료`, signature: signature || undefined });
        setTick((t) => t + 1);
        return true;
      } catch (err) {
        console.error(err);
        push({ kind: "error", text: `${label} 실패: ${explain(err)}` });
        setTick((t) => t + 1);
        return false;
      }
    },
    [push],
  );

  return (
    <Ctx.Provider value={{ role, setRole, tick, run, notices, dismiss }}>{children}</Ctx.Provider>
  );
}

// ----- data loading -----

export function useLoad<T>(load: () => Promise<T>, deps: unknown[]): { data?: T; error?: string; loading: boolean } {
  const [state, setState] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    load()
      .then((data) => alive && setState({ data, loading: false }))
      .catch((err) => alive && setState({ error: explain(err), loading: false }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

// ----- small components -----

export function ActionButton(props: {
  label: string;
  busyLabel?: string;
  onRun: () => Promise<unknown>;
  disabled?: boolean;
  kind?: "primary" | "plain" | "danger";
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={`btn ${props.kind ?? "primary"}`}
      disabled={busy || props.disabled}
      onClick={async () => {
        setBusy(true);
        try {
          await props.onRun();
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? (props.busyLabel ?? "처리 중") : props.label}
    </button>
  );
}

export function Notices() {
  const { notices, dismiss } = useApp();
  if (notices.length === 0) return null;
  return (
    <div className="notices">
      {notices.map((n) => (
        <div key={n.id} className={`notice ${n.kind}`}>
          <span>{n.text}</span>
          {n.signature && (
            <a href={explorerUrl("tx", n.signature)} target="_blank" rel="noreferrer">
              거래 보기
            </a>
          )}
          <button className="close" onClick={() => dismiss(n.id)} aria-label="닫기">
            닫기
          </button>
        </div>
      ))}
    </div>
  );
}

export function Address({ value, kind = "address" }: { value: string; kind?: "address" | "tx" }) {
  return (
    <a className="mono" href={explorerUrl(kind, value)} target="_blank" rel="noreferrer" title={value}>
      {value.slice(0, 6)}…{value.slice(-6)}
    </a>
  );
}

export function StatusBadge({ status }: { status: number }) {
  const names = ["검증 대기", "검증 완료", "확인 필요", "반려", "정산 완료"];
  const tones = ["wait", "good", "warn", "bad", "done"];
  return <span className={`badge ${tones[status] ?? ""}`}>{names[status] ?? "알 수 없음"}</span>;
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {note && <div className="stat-note">{note}</div>}
    </div>
  );
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {aside && <div className="section-aside">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

// ----- hash routing -----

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

// Progress of an on-chain action: signed in the browser, sent to the network, confirmed.
//
// The steps are real: the connection's own send and confirm calls are observed,
// so "전송" starts when a signed transaction leaves for the RPC node and "확정"
// when the node is asked to confirm it. An action can send several transactions
// (two verifiers, or a close that settles every subscription); each one is counted.
import { useEffect, useState, useSyncExternalStore } from "react";
import { connection } from "../chain";
import { Icon } from "../icons";

type Phase = "sign" | "send" | "confirm" | "done" | "failed";
export type ChainAction = {
  id: number;
  label: string;
  phase: Phase;
  startedAt: number;
  endedAt?: number;
  txCount: number;
  link?: string | null;
};

let current: ChainAction | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const update = (patch: Partial<ChainAction>) => {
  if (!current) return;
  current = { ...current, ...patch };
  emit();
};

// Observe the connection once.
let patched = false;
function patchConnection() {
  if (patched) return;
  patched = true;
  const c = connection as any;
  const send = c.sendRawTransaction.bind(c);
  c.sendRawTransaction = async (...args: any[]) => {
    if (current && current.phase !== "done") update({ phase: "send", txCount: current.txCount + 1 });
    return send(...args);
  };
  const confirm = c.confirmTransaction.bind(c);
  c.confirmTransaction = async (...args: any[]) => {
    if (current && current.phase !== "done") update({ phase: "confirm" });
    return confirm(...args);
  };
}

const labels: Record<string, string> = {
  subscribe: "청약",
  buy: "매수",
  list: "매도 주문",
  "cancel-listing": "주문 취소",
  claim: "배당 받기",
  "claim-all": "배당 받기",
  transfer: "이전",
  "direct-transfer": "직접 전송",
  faucet: "예치금 채우기",
  "process/submit": "실적 제출",
  "process/verify": "대조",
  "process/resolve": "확인 필요 건 처리",
  "process/settle": "정산",
  "process/approve": "발행 심사 승인",
  "process/finalize": "마감·배정",
  "process/attest": "총량 대사",
  "process/restrict": "처분제한",
  "process/force": "강제 이전",
  "process/investor": "투자자 자격 변경",
  "process/new-asset": "상품 등록",
  "process/redeem": "만기 상환",
  "process/retire": "수익권 소각",
  "process/slash": "보증금 몰수",
  "process/init-reserve": "보증금 설정",
  "process/release-reserve": "보증금 반환",
};

/** Runs one action while tracking its progress. */
export async function track<T extends { ok: boolean; explorer?: string | null }>(name: string, run: () => Promise<T>): Promise<T> {
  patchConnection();
  const action: ChainAction = { id: nextId++, label: labels[name] ?? "처리", phase: "sign", startedAt: Date.now(), txCount: 0 };
  current = action;
  emit();
  try {
    const result = await run();
    if (current?.id === action.id) update({ phase: result.ok ? "done" : "failed", endedAt: Date.now(), link: result.ok ? result.explorer : null });
    return result;
  } catch (err) {
    if (current?.id === action.id) update({ phase: "failed", endedAt: Date.now() });
    throw err;
  } finally {
    const id = action.id;
    setTimeout(() => {
      if (current?.id === id) {
        current = null;
        emit();
      }
    }, 2600);
  }
}

export const useChainAction = () => useSyncExternalStore(subscribe, () => current);

const steps: { key: Phase; label: string }[] = [
  { key: "sign", label: "서명" },
  { key: "send", label: "전송" },
  { key: "confirm", label: "확정" },
];
const order: Record<Phase, number> = { sign: 0, send: 1, confirm: 2, done: 3, failed: 3 };

/** A small bar above the tab bar while an action is on its way to the chain. */
export function ChainProgress() {
  const action = useChainAction();
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!action || action.endedAt) return;
    const t = setInterval(() => setTick((n) => n + 1), 100);
    return () => clearInterval(t);
  }, [action?.id, action?.endedAt]);
  if (!action) return null;
  const elapsed = ((action.endedAt ?? Date.now()) - action.startedAt) / 1000;
  const at = order[action.phase];
  const failed = action.phase === "failed";
  return (
    <div className="chain-progress-wrap" key={action.id}>
      <div className={`chain-progress glass ${failed ? "failed" : ""} ${action.phase === "done" ? "done" : ""}`} role="status">
        <span className="cp-label">{action.label}</span>
        <ol className="cp-steps">
          {steps.map((s, i) => {
            const state = failed && i >= at - 1 && i === Math.min(at, 2) ? "fail" : i < at ? "done" : i === at ? "now" : "todo";
            return (
              <li key={s.key} className={`cp-step ${state}`}>
                <span className="cp-dot">{state === "done" && <Icon name="check" size={10} stroke={3.4} />}</span>
                {s.label}
              </li>
            );
          })}
        </ol>
        <span className="cp-time num">
          {action.txCount > 1 ? `${action.txCount}건 · ` : ""}
          {elapsed.toFixed(1)}초
        </span>
        {action.phase === "done" && action.link && (
          <a className="cp-link" href={action.link} target="_blank" rel="noreferrer">
            기록
          </a>
        )}
        {failed && <span className="cp-fail">거부됨</span>}
      </div>
    </div>
  );
}

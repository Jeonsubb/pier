import { useCallback, useEffect, useState } from "react";
import type { ActionResponse } from "../api";
import { count, dateTime, units as unitsText, won } from "../format";
import { Icon } from "../icons";
import { Asset, shortWallet, subscriptionOf } from "../model";
import { useStore } from "../store";
import { AsyncButton, CloseButton, Hairline, InfoRow, Sheet, Spinner, Thumb } from "../ui";

const LIMIT = 9_999_999;

/**
 * Subscribing, the way a broker app takes an order:
 * enter a quantity on a keypad, confirm, then see the result.
 */
export function OrderFlow({ asset: initial, onClose }: { asset: Asset; onClose: () => void }) {
  const { state, asset: find, holding, request, act } = useStore();
  const [step, setStep] = useState<"quantity" | "confirm" | "done">("quantity");
  const [units, setUnits] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ActionResponse | null>(null);

  const live = find(initial.id) ?? initial;
  const portfolio = state?.portfolio;
  void holding;
  // What this investor already asked for in this offering. The per-person limit counts subscriptions.
  const requested = subscriptionOf(portfolio, live.id)?.requested ?? 0;
  const balance = portfolio?.balance ?? 0;
  const cost = units * live.unitPrice;
  const capLeft =
    portfolio && portfolio.approved && !portfolio.professional && live.retailCapUnits > 0
      ? Math.max(0, live.retailCapUnits - requested)
      : null;
  // No limit from the offered amount: an oversubscribed offering is allocated pro rata at the close.
  let maxUnits = Math.floor(balance / Math.max(1, live.unitPrice));
  if (capLeft != null) maxUnits = Math.min(maxUnits, capLeft);
  maxUnits = Math.max(0, maxUnits);
  const after = live.unitsRequested + units;
  const oversubscribed = after > live.totalUnits;

  /** Why the order cannot go ahead as entered, if it cannot. */
  let problem: string | null = null;
  if (units > 0) {
    if (capLeft != null && units > capLeft)
      problem = `일반투자자는 1인당 ${unitsText(live.retailCapUnits)}까지 청약할 수 있어요 (청약 ${unitsText(requested)})`;
    else if (cost > balance) problem = "예치금이 부족해요";
  }

  const apply = useCallback((key: string) => {
    setUnits((u) => {
      if (key === "delete") return Math.floor(u / 10);
      if (key === "00") return Math.min(u * 100, LIMIT);
      const digit = Number(key);
      return Number.isInteger(digit) ? Math.min(u * 10 + digit, LIMIT) : u;
    });
  }, []);

  const submit = async () => {
    setSubmitting(true);
    const r = await request("subscribe", { assetId: live.id, units });
    setSubmitting(false);
    setResult(r);
    setStep("done");
  };

  // A physical keyboard works too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (step !== "quantity" || e.metaKey || e.ctrlKey) return;
      if (/^[0-9]$/.test(e.key)) apply(e.key);
      else if (e.key === "Backspace") apply("delete");
      else if (e.key === "Enter" && units > 0 && !problem) setStep("confirm");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [step, apply, units, problem]);

  const head =
    step === "done"
      ? {}
      : {
          leading:
            step === "confirm" ? (
              <button className="soft-circle" aria-label="뒤로" onClick={() => setStep("quantity")}>
                <Icon name="chevronLeft" size={19} stroke={2.4} />
              </button>
            ) : (
              <CloseButton onClick={onClose} />
            ),
          title: (
            <span className="order-title">
              <Thumb asset={live} size={24} />
              <span className="ellipsis">{live.name}</span>
            </span>
          ),
          trailing: <span style={{ width: 36 }} />,
        };

  return (
    <Sheet onClose={onClose} locked={submitting} {...head}>
      {step === "quantity" && (
        <div className="order-step">
          <div className="order-display">
            <p className="order-question">몇 좌 청약할까요?</p>
            <p className={`order-units num ${units > 0 ? "" : "empty"}`} data-testid="order-units">
              {units > 0 ? count(units) : "0"}
              <small>좌</small>
            </p>
            {problem ? (
              <div className="order-problem">
                <span>{problem}</span>
                {problem.startsWith("예치금") && <AsyncButton onClick={() => act("faucet")}>채우기</AsyncButton>}
              </div>
            ) : (
              <p className="order-cost num">{units > 0 ? won(cost) : `1좌 ${won(live.unitPrice)}`}</p>
            )}
          </div>
          <div className="order-controls">
            <div className="row-between caption-13 dim num">
              <span>청약 가능 {won(balance)}</span>
              <span>최대 {unitsText(maxUnits)}</span>
            </div>
            <div className="quick-row">
              <button onClick={() => setUnits((u) => Math.min(u + 10, LIMIT))}>+10좌</button>
              <button onClick={() => setUnits((u) => Math.min(u + 100, LIMIT))}>+100좌</button>
              <button onClick={() => setUnits((u) => Math.min(u + 1000, LIMIT))}>+1,000좌</button>
              <button onClick={() => setUnits(maxUnits)}>최대</button>
            </div>
            {portfolio?.approved !== true && (
              <p className="caption-13" style={{ color: "var(--warn)" }}>보유 승인을 받지 않은 계좌예요. 청약하면 거부돼요.</p>
            )}
            <div className="keypad">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "delete"].map((key) => (
                <button key={key} data-testid={`key-${key}`} aria-label={key === "delete" ? "지우기" : key} onClick={() => apply(key)}>
                  {key === "delete" ? <Icon name="deleteLeft" size={24} stroke={1.8} /> : key}
                </button>
              ))}
            </div>
            <button className="fill-button" data-testid="order-next" disabled={units <= 0 || !!problem} onClick={() => setStep("confirm")}>
              다음
            </button>
          </div>
        </div>
      )}

      {step === "confirm" && (
        <div className="order-step padded">
          <div style={{ paddingTop: 12 }}>
            <h2 className="order-confirm-title">
              {unitsText(units)}를
              <br />
              청약할게요
            </h2>
            <p className="body-dim" style={{ marginTop: 6 }}>내용을 확인해 주세요</p>
          </div>
          <div className="summary-box">
            <InfoRow label="상품" value={live.name} />
            <InfoRow label="수량" value={unitsText(units)} />
            <InfoRow label="1좌 가격" value={won(live.unitPrice)} />
            <Hairline style={{ margin: "8px 0" }} />
            <InfoRow label="청약금" value={won(cost)} bold />
            <InfoRow label="청약 후 예치금" value={won(Math.max(0, balance - cost))} />
            <InfoRow label="마감·배정" value={dateTime(live.offeringEnd)} />
          </div>
          <ul className="order-notes">
            <li>청약금은 마감({dateTime(live.offeringEnd)})까지 따로 보관돼요.</li>
            <li>
              {oversubscribed
                ? `지금 청약이 모집 수량(${unitsText(live.totalUnits)})을 넘었어요. 마감 때 비율대로 나눠 배정하고 차액은 돌려드려요.`
                : "청약이 모집 수량을 넘으면 비율대로 나눠 배정하고 차액은 돌려드려요."}
            </li>
            <li>최소 모집({unitsText(live.minUnits)})에 못 미치면 발행이 취소되고 전액 환불돼요.</li>
          </ul>
          <p className="caption dim prose-tight" style={{ marginTop: 10 }}>
            배정된 수익권은 보유 승인을 받은 계좌끼리만 옮길 수 있습니다.
          </p>
          <div className="grow" />
          <button className="fill-button" data-testid="order-confirm" disabled={submitting} onClick={submit}>
            {submitting ? <Spinner light /> : `${won(cost)} 청약하기`}
          </button>
        </div>
      )}

      {step === "done" && result && (
        <div className="order-step padded done">
          <div className="grow" />
          <span className={`result-mark ${result.ok ? "ok" : "bad"}`}>
            <Icon name={result.ok ? "check" : "x"} size={40} stroke={3.2} />
          </span>
          <h2 className="result-title">{result.ok ? "청약이 접수됐어요" : "청약이 거부됐어요"}</h2>
          <p className="result-text">
            {result.ok ? (
              <>
                {live.name}
                <br />
                {unitsText(units)} · {won(cost)}
                <br />
                <span className="result-sub">배정 예정 {dateTime(live.offeringEnd)}</span>
              </>
            ) : (
              result.error
            )}
          </p>
          {result.ok && result.explorer && (
            <a className="link-brand" href={result.explorer} target="_blank" rel="noreferrer" style={{ marginTop: 16 }}>
              솔라나 기록 보기 <Icon name="arrowUpRight" size={14} stroke={2.4} />
            </a>
          )}
          {!result.ok && <p className="caption-13 dim" style={{ marginTop: 10 }}>거부된 주문은 결제되지 않아요.</p>}
          <div className="grow" />
          <div className="grow" />
          <button className={`fill-button ${result.ok ? "" : "ink"}`} data-testid="order-done" onClick={onClose}>
            {result.ok ? "확인" : "닫기"}
          </button>
        </div>
      )}
    </Sheet>
  );
}

// ----- transfer -----

export function TransferSheet({ asset, held: total, locked = 0, onClose }: { asset: Asset; held: number; locked?: number; onClose: () => void }) {
  // Units under a disposal restriction stay put. The sheet still lets you try, and the program refuses.
  const held = total;
  const free = Math.max(0, total - locked);
  const { state, accountId, act } = useStore();
  const others = (state?.accounts ?? []).filter((a) => a.id !== accountId);
  const [to, setTo] = useState("");
  const [units, setUnits] = useState(Math.min(10, Math.max(1, held)));
  const target = others.some((a) => a.id === to) ? to : (others[0]?.id ?? "");
  const invalid = units <= 0 || units > held || !target;
  return (
    <Sheet
      onClose={onClose}
      title="수익권 이전"
      leading={<CloseButton onClick={onClose} />}
      trailing={<span style={{ width: 36 }} />}
    >
      <div className="sheet-scroll" style={{ padding: "8px 20px 28px" }}>
        <p className="label-medium sub">받는 계좌</p>
        <div className="choice-list">
          {others.map((a) => (
            <button key={a.id} className="choice" onClick={() => setTo(a.id)}>
              <span className="grow align-start">
                <strong>{a.label}</strong>
                <small style={{ color: a.approved ? "var(--dim)" : "var(--warn)" }}>
                  {a.status} · {shortWallet(a.wallet)}
                </small>
              </span>
              <span className={`radio ${target === a.id ? "on" : ""}`}>{target === a.id && <Icon name="check" size={14} stroke={3} />}</span>
            </button>
          ))}
        </div>
        <div className="row-between" style={{ marginTop: 20 }}>
          <p className="label-medium sub">수량</p>
          <span className="caption dim">
            보유 {unitsText(total)}
            {locked > 0 && <span style={{ color: "var(--warn)" }}> · 처분제한 {unitsText(locked)}</span>}
          </span>
        </div>
        {locked > 0 && units > free && (
          <p className="caption-13" style={{ color: "var(--warn)", marginTop: 6 }}>
            처분제한이 걸린 {unitsText(locked)}는 옮길 수 없어요. 이대로 보내면 프로그램이 거부해요.
          </p>
        )}
        <div className="stepper-box">
          <strong className="num">{unitsText(units)}</strong>
          <div className="stepper">
            <button aria-label="줄이기" onClick={() => setUnits((u) => Math.max(1, u - 10))}>−</button>
            <button aria-label="늘리기" onClick={() => setUnits((u) => Math.min(Math.max(1, held), u + 10))}>+</button>
          </div>
        </div>
        <div className="quick-row" style={{ marginTop: 8 }}>
          <button onClick={() => setUnits((u) => Math.min(Math.max(1, held), u + 100))}>+100좌</button>
          {locked > 0 && <button onClick={() => setUnits(Math.max(1, free))}>제한 외 전부</button>}
          <button onClick={() => setUnits(Math.max(1, held))}>보유 전부</button>
        </div>
        <AsyncButton
          className="fill-button"
          disabled={invalid}
          onClick={async () => {
            if (await act("transfer", { assetId: asset.id, to: target, units })) onClose();
          }}
        >
          이전하기
        </AsyncButton>
        <div className="explain-box">
          <strong>플랫폼을 거치지 않고 보내면 어떻게 되나요?</strong>
          <p>
            수익권 토큰 계좌는 평소에 동결돼 있어요. 이전은 플랫폼이 양쪽의 보유 자격을 확인한 뒤에만 되고, 지갑에서 직접 보내는
            전송은 토큰 프로그램이 거부합니다.
          </p>
          <AsyncButton disabled={invalid} onClick={() => act("direct-transfer", { assetId: asset.id, to: target, units })}>
            직접 보내 보기
          </AsyncButton>
        </div>
      </div>
    </Sheet>
  );
}

import { useCallback, useEffect, useState } from "react";
import type { ActionResponse } from "../api";
import { changeText, count, dateTime, units as unitsText, won } from "../format";
import { Icon } from "../icons";
import { Asset, Listing, freeUnits, priceChange, shortWallet, subscriptionOf } from "../model";
import { useStore } from "../store";
import { AsyncButton, Chip, CloseButton, Hairline, InfoRow, Sheet, Spinner, Thumb } from "../ui";

const LIMIT = 9_999_999;

/**
 * Subscribing, the way a broker app takes an order:
 * enter a quantity on a keypad, confirm, then see the result.
 */
/** What the investor can do after a refusal, read from the reason. */
function nextStep(reason?: string): string {
  const r = reason ?? "";
  if (/승인/.test(r)) return "보유 승인을 받은 계좌로 바꾸거나 본인확인을 마친 뒤 다시 시도해 주세요.";
  if (/한도/.test(r)) return "수량을 한도 안으로 줄여 다시 시도해 주세요.";
  if (/예치금|잔액|부족/.test(r)) return "예치금을 채운 뒤 다시 시도해 주세요.";
  if (/기간|마감/.test(r)) return "청약 기간을 확인해 주세요.";
  if (/가격|주문/.test(r)) return "호가를 새로 확인한 뒤 다시 시도해 주세요.";
  return "잠시 뒤 다시 시도해 주세요.";
}

function Sending() {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <Spinner light />
      솔라나에 기록하는 중
    </span>
  );
}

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
            <li>청약금은 마감까지 따로 보관되고, 수익권은 마감 뒤 배정돼요.</li>
            <li>
              {oversubscribed
                ? `지금 청약이 모집 수량(${unitsText(live.totalUnits)})을 넘었어요. 비율대로 배정하고 차액은 돌려드려요.`
                : `모집 수량을 넘으면 비율대로 배정하고 차액을, 최소 모집(${unitsText(live.minUnits)})에 못 미치면 전액을 돌려드려요.`}
            </li>
          </ul>
          <div className="grow" />
          <button className="fill-button" data-testid="order-confirm" disabled={submitting} onClick={submit}>
            {submitting ? <Sending /> : `${won(cost)} 청약하기`}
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
                <span className="result-sub">{dateTime(live.offeringEnd)}에 마감하고 배정해요. 결과는 내 자산의 청약 내역에서 볼 수 있어요.</span>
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
          {!result.ok && (
            <p className="caption-13 dim prose-tight" style={{ marginTop: 10, textAlign: "center" }}>
              청약금은 빠져나가지 않았어요. {nextStep(result.error)}
            </p>
          )}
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

// ----- trading between holders -----

const changeColor = (ratio: number) => (ratio > 0.0005 ? "var(--up)" : ratio < -0.0005 ? "var(--down)" : "var(--sub)");

/** One sell order in the order book: price per unit, change from the issue price, size and seller. */
export function ListingRow({ asset, listing, mine, selected, onClick }: { asset: Asset; listing: Listing; mine?: boolean; selected?: boolean; onClick?: () => void }) {
  const change = priceChange(asset, listing.price);
  return (
    <button className={`book-row ${selected ? "on" : ""}`} onClick={onClick} disabled={!onClick}>
      <span className="book-price num">
        <strong>{won(listing.price)}</strong>
        <small style={{ color: changeColor(change) }}>{changeText(change)}</small>
      </span>
      <span className="book-units num">{unitsText(listing.units)}</span>
      <span className="book-seller ellipsis">
        {mine ? <Chip text="내 주문" tone="brand" /> : listing.sellerLabel}
      </span>
      {onClick && selected != null && (
        <span className={`radio ${selected ? "on" : ""}`}>{selected && <Icon name="check" size={14} stroke={3} />}</span>
      )}
    </button>
  );
}

/**
 * Buying from another holder. Payment and units move in one transaction on
 * chain, so either both go through or neither does.
 */
export function BuyFlow({ asset: initial, seller, onClose }: { asset: Asset; seller?: string; onClose: () => void }) {
  const { state, asset: find, holding, request, act } = useStore();
  const live = find(initial.id) ?? initial;
  const me = state?.account.wallet;
  const book = live.listings.filter((l) => l.seller !== me);
  const [chosen, setChosen] = useState<string | undefined>(seller);
  const listing = book.find((l) => l.seller === chosen) ?? book[0];
  const [step, setStep] = useState<"quantity" | "confirm" | "done">("quantity");
  const [units, setUnits] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ActionResponse | null>(null);
  const [bought, setBought] = useState<{ units: number; price: number; seller: string } | null>(null);

  const portfolio = state?.portfolio;
  const held = holding(live.id)?.units ?? 0;
  const balance = portfolio?.balance ?? 0;
  const price = listing?.price ?? live.unitPrice;
  const cost = units * price;
  const capLeft =
    portfolio && portfolio.approved && !portfolio.professional && live.retailCapUnits > 0
      ? Math.max(0, live.retailCapUnits - held)
      : null;
  let maxUnits = Math.min(listing?.units ?? 0, Math.floor(balance / Math.max(1, price)));
  if (capLeft != null) maxUnits = Math.min(maxUnits, capLeft);
  maxUnits = Math.max(0, maxUnits);

  let problem: string | null = null;
  if (units > 0) {
    if (listing && units > listing.units) problem = `이 주문에는 ${unitsText(listing.units)}만 나와 있어요`;
    else if (capLeft != null && units > capLeft)
      problem = `일반투자자는 1인당 ${unitsText(live.retailCapUnits)}까지 보유할 수 있어요 (보유 ${unitsText(held)})`;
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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (step !== "quantity" || e.metaKey || e.ctrlKey) return;
      if (/^[0-9]$/.test(e.key)) apply(e.key);
      else if (e.key === "Backspace") apply("delete");
      else if (e.key === "Enter" && units > 0 && !problem && listing) setStep("confirm");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [step, apply, units, problem, listing]);

  const submit = async () => {
    if (!listing) return;
    setSubmitting(true);
    setBought({ units, price: listing.price, seller: listing.sellerLabel });
    const r = await request("buy", { assetId: live.id, seller: listing.seller, units, maxPrice: listing.price });
    setSubmitting(false);
    setResult(r);
    setStep("done");
  };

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
          <div className="buy-book">
            <div className="row-between caption dim" style={{ padding: "0 4px 6px" }}>
              <span>매도 호가 · 발행가 {won(live.unitPrice)}</span>
              <span>{book.length}건</span>
            </div>
            {book.length === 0 && <p className="label dim" style={{ padding: "8px 4px" }}>지금은 살 수 있는 매도 주문이 없어요.</p>}
            {book.slice(0, 3).map((l) => (
              <ListingRow
                key={l.seller}
                asset={live}
                listing={l}
                selected={listing?.seller === l.seller}
                onClick={() => {
                  setChosen(l.seller);
                  setUnits((u) => Math.min(u, l.units));
                }}
              />
            ))}
          </div>
          <div className="order-display compact">
            <p className="order-question">몇 좌 살까요?</p>
            <p className={`order-units num ${units > 0 ? "" : "empty"}`} data-testid="buy-units">
              {units > 0 ? count(units) : "0"}
              <small>좌</small>
            </p>
            {problem ? (
              <div className="order-problem">
                <span>{problem}</span>
                {problem.startsWith("예치금") && <AsyncButton onClick={() => act("faucet")}>채우기</AsyncButton>}
              </div>
            ) : (
              <p className="order-cost num">{units > 0 ? won(cost) : `1좌 ${won(price)}`}</p>
            )}
          </div>
          <div className="order-controls">
            <div className="row-between caption-13 dim num">
              <span>주문 가능 {won(balance)}</span>
              <span>최대 {unitsText(maxUnits)}</span>
            </div>
            <div className="quick-row">
              <button onClick={() => setUnits((u) => Math.min(u + 10, LIMIT))}>+10좌</button>
              <button onClick={() => setUnits((u) => Math.min(u + 100, LIMIT))}>+100좌</button>
              <button onClick={() => setUnits((u) => Math.min(u + 1000, LIMIT))}>+1,000좌</button>
              <button onClick={() => setUnits(maxUnits)}>최대</button>
            </div>
            {portfolio?.approved !== true && (
              <p className="caption-13" style={{ color: "var(--warn)" }}>보유 승인을 받지 않은 계좌예요. 사면 거부돼요.</p>
            )}
            <div className="keypad">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "delete"].map((key) => (
                <button key={key} aria-label={key === "delete" ? "지우기" : key} onClick={() => apply(key)}>
                  {key === "delete" ? <Icon name="deleteLeft" size={24} stroke={1.8} /> : key}
                </button>
              ))}
            </div>
            <button className="fill-button" data-testid="buy-next" disabled={units <= 0 || !!problem || !listing} onClick={() => setStep("confirm")}>
              다음
            </button>
          </div>
        </div>
      )}

      {step === "confirm" && listing && (
        <div className="order-step padded">
          <div style={{ paddingTop: 12 }}>
            <h2 className="order-confirm-title">
              {unitsText(units)}를
              <br />
              살게요
            </h2>
            <p className="body-dim" style={{ marginTop: 6 }}>내용을 확인해 주세요</p>
          </div>
          <div className="summary-box">
            <InfoRow label="상품" value={live.name} />
            <InfoRow label="파는 사람" value={listing.sellerLabel} />
            <InfoRow label="수량" value={unitsText(units)} />
            <InfoRow
              label="1좌 가격"
              value={
                <span>
                  {won(listing.price)}{" "}
                  <small style={{ color: changeColor(priceChange(live, listing.price)) }}>
                    발행가 대비 {changeText(priceChange(live, listing.price))}
                  </small>
                </span>
              }
            />
            <Hairline style={{ margin: "8px 0" }} />
            <InfoRow label="결제 금액" value={won(cost)} bold />
            <InfoRow label="결제 후 예치금" value={won(Math.max(0, balance - cost))} />
            <InfoRow label="매수 후 보유" value={unitsText(held + units)} />
          </div>
          <ul className="order-notes">
            <li>대금과 수익권이 한 거래에서 함께 이동해요. 하나라도 실패하면 둘 다 취소돼요.</li>
            <li>지금부터 정산되는 배당이 내 몫으로 쌓여요.</li>
          </ul>
          <div className="grow" />
          <button className="fill-button" data-testid="buy-confirm" disabled={submitting} onClick={submit}>
            {submitting ? <Sending /> : `${won(cost)} 사기`}
          </button>
        </div>
      )}

      {step === "done" && result && (
        <div className="order-step padded done">
          <div className="grow" />
          <span className={`result-mark ${result.ok ? "ok" : "bad"}`}>
            <Icon name={result.ok ? "check" : "x"} size={40} stroke={3.2} />
          </span>
          <h2 className="result-title">{result.ok ? "매수가 체결됐어요" : "매수가 거부됐어요"}</h2>
          <p className="result-text">
            {result.ok && bought ? (
              <>
                {live.name}
                <br />
                {unitsText(bought.units)} · {won(bought.units * bought.price)}
                <br />
                <span className="result-sub">{bought.seller}에게서 대금과 수익권을 한 거래로 주고받았어요</span>
              </>
            ) : (
              result.ok ? null : result.error
            )}
          </p>
          {result.ok && result.explorer && (
            <a className="link-brand" href={result.explorer} target="_blank" rel="noreferrer" style={{ marginTop: 16 }}>
              솔라나 기록 보기 <Icon name="arrowUpRight" size={14} stroke={2.4} />
            </a>
          )}
          {!result.ok && (
            <p className="caption-13 dim prose-tight" style={{ marginTop: 10, textAlign: "center" }}>
              대금도 수익권도 움직이지 않았어요. {nextStep(result.error)}
            </p>
          )}
          <div className="grow" />
          <div className="grow" />
          <button className={`fill-button ${result.ok ? "" : "ink"}`} data-testid="buy-done" onClick={onClose}>
            {result.ok ? "확인" : "닫기"}
          </button>
        </div>
      )}
    </Sheet>
  );
}

/** A holder offers units at a fixed price per unit. */
export function SellSheet({ asset, onClose }: { asset: Asset; onClose: () => void }) {
  const { state, holding, act } = useStore();
  const h = holding(asset.id);
  const free = freeUnits(h);
  const me = state?.account.wallet;
  const best = asset.listings.find((l) => l.seller !== me)?.price;
  const [units, setUnits] = useState(Math.min(100, Math.max(1, free)));
  const [price, setPrice] = useState(best ?? asset.unitPrice);
  const change = priceChange(asset, price);
  const invalid = units <= 0 || units > free || price <= 0;
  const step = (n: number) => setPrice((p) => Math.max(100, Math.round((p + n) / 100) * 100));
  return (
    <Sheet onClose={onClose} title="매도 주문" leading={<CloseButton onClick={onClose} />} trailing={<span style={{ width: 36 }} />}>
      <div className="sheet-scroll" style={{ padding: "8px 20px 28px" }}>
        <div className="row-between">
          <p className="label-medium sub">수량</p>
          <span className="caption dim num">
            팔 수 있는 수량 {unitsText(free)}
            {(h?.locked ?? 0) > 0 && <span style={{ color: "var(--warn)" }}> · 처분제한 {unitsText(h!.locked)}</span>}
            {(h?.listed ?? 0) > 0 && <span> · 주문 중 {unitsText(h!.listed)}</span>}
          </span>
        </div>
        <div className="stepper-box">
          <strong className="num">{unitsText(units)}</strong>
          <div className="stepper">
            <button aria-label="줄이기" onClick={() => setUnits((u) => Math.max(1, u - 10))}>−</button>
            <button aria-label="늘리기" onClick={() => setUnits((u) => Math.min(Math.max(1, free), u + 10))}>+</button>
          </div>
        </div>
        <div className="quick-row" style={{ marginTop: 8 }}>
          <button onClick={() => setUnits((u) => Math.min(Math.max(1, free), u + 100))}>+100좌</button>
          <button onClick={() => setUnits(Math.max(1, Math.floor(free / 2)))}>절반</button>
          <button onClick={() => setUnits(Math.max(1, free))}>전부</button>
        </div>
        <div className="row-between" style={{ marginTop: 20 }}>
          <p className="label-medium sub">1좌 가격</p>
          <span className="caption num" style={{ color: changeColor(change) }}>발행가 {won(asset.unitPrice)} 대비 {changeText(change)}</span>
        </div>
        <div className="stepper-box">
          <strong className="num">{won(price)}</strong>
          <div className="stepper">
            <button aria-label="내리기" onClick={() => step(-100)}>−</button>
            <button aria-label="올리기" onClick={() => step(100)}>+</button>
          </div>
        </div>
        <div className="quick-row" style={{ marginTop: 8 }}>
          <button onClick={() => setPrice(asset.unitPrice)}>발행가</button>
          {best != null && <button onClick={() => setPrice(best)}>최저 호가</button>}
          <button onClick={() => setPrice(Math.round((asset.unitPrice * 1.05) / 100) * 100)}>+5%</button>
        </div>
        <div className="summary-box" style={{ marginTop: 18 }}>
          <InfoRow label="다 팔리면 받는 금액" value={won(units * price)} bold />
        </div>
        <AsyncButton
          className="fill-button"
          disabled={invalid}
          onClick={async () => {
            if (await act("list", { assetId: asset.id, units, price })) onClose();
          }}
        >
          매도 주문 내기
        </AsyncButton>
        <div className="explain-box">
          <strong>주문을 걸면 어떻게 되나요?</strong>
          <p>
            수익권은 팔리기 전까지 내 계좌에 그대로 있고 배당도 계속 받아요. 다만 주문에 건 수량은 다른 곳으로 옮길 수 없어요.
            누군가 사면 대금과 수익권이 한 거래에서 함께 오가요.{(h?.listed ?? 0) > 0 && " 이미 건 주문이 있으면 수량이 더해지고 가격은 새 가격으로 바뀌어요."}
          </p>
        </div>
      </div>
    </Sheet>
  );
}

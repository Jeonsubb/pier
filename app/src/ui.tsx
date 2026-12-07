// Shared pieces, ported from the iPhone app (ios/Pier/Theme.swift and Components.swift).
import { CSSProperties, ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clock, statusLabel, won, pct } from "./format";
import { Icon, IconName } from "./icons";
import { Activity, Asset, Report, Status, photoOf } from "./model";
import { back, useStore } from "./store";

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");

// ----- layout -----

export function Card({
  children,
  pad = 20,
  className,
  onClick,
  style,
}: {
  children: ReactNode;
  pad?: number;
  className?: string;
  onClick?: () => void;
  style?: CSSProperties;
}) {
  const props = { className: cx("card", onClick && "tappable", className), style: { padding: pad, ...style } };
  if (onClick) {
    return (
      <div {...props} role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => e.key === "Enter" && onClick()}>
        {children}
      </div>
    );
  }
  return <div {...props}>{children}</div>;
}

export function SectionHeader({ title, trailing, onTrailing }: { title: string; trailing?: string; onTrailing?: () => void }) {
  return (
    <div className="section-header">
      <h2>{title}</h2>
      {trailing &&
        (onTrailing ? (
          <button className="link-dim" onClick={onTrailing}>
            {trailing}
            <Icon name="chevronRight" size={13} stroke={2.4} />
          </button>
        ) : (
          <span className="dim label">{trailing}</span>
        ))}
    </div>
  );
}

export const Hairline = ({ style }: { style?: CSSProperties }) => <div className="hairline" style={style} />;

/** Scroll area of one screen. */
export function Screen({
  children,
  header,
  tabbar = true,
  bottomInset = 0,
  scrollRef,
  onScroll,
  className,
}: {
  children: ReactNode;
  header?: ReactNode;
  tabbar?: boolean;
  bottomInset?: number;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
  onScroll?: (top: number) => void;
  className?: string;
}) {
  return (
    <div
      className={cx("screen", className)}
      ref={scrollRef}
      onScroll={onScroll ? (e) => onScroll((e.target as HTMLDivElement).scrollTop) : undefined}
    >
      {header}
      <div className="screen-body" style={{ paddingBottom: (tabbar ? 104 : 28) + bottomInset }}>
        {children}
      </div>
    </div>
  );
}

// ----- top bar and account menu -----

export function TopBar({
  title,
  wordmark,
  account,
  backTo,
}: {
  title?: string;
  wordmark?: boolean;
  account?: boolean;
  backTo?: string;
}) {
  return (
    <header className="topbar">
      <div className="topbar-side">
        {backTo !== undefined ? (
          <button className="glass-circle" aria-label="뒤로" onClick={() => back(backTo)}>
            <Icon name="chevronLeft" size={20} stroke={2.4} />
          </button>
        ) : wordmark ? (
          <span className="wordmark">Pier</span>
        ) : null}
      </div>
      <div className="topbar-title">{title}</div>
      <div className="topbar-side end">{account && <AccountMenu />}</div>
    </header>
  );
}

export function AccountMenu() {
  const { state, accountId, switchAccount, switching } = useStore();
  const [open, setOpen] = useState(false);
  return (
    <div className="popover-anchor">
      <button className="account-pill" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
        {switching ? <span className="spinner small" /> : null}
        <span>{state?.account.label ?? "계좌"}</span>
        <Icon name="chevronDown" size={13} stroke={2.6} />
      </button>
      {open && (
        <Popover onClose={() => setOpen(false)} align="end">
          {(state?.accounts ?? []).map((a) => (
            <button
              key={a.id}
              className="menu-item"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                switchAccount(a.id);
              }}
            >
              <span className="menu-check">{a.id === accountId && <Icon name="check" size={16} stroke={2.4} />}</span>
              <span className="menu-text">
                <strong>{a.label}</strong>
                <small className={a.approved ? "" : "warn"}>{a.status}</small>
              </span>
            </button>
          ))}
        </Popover>
      )}
    </div>
  );
}

export function Popover({
  children,
  onClose,
  align = "start",
}: {
  children: ReactNode;
  onClose: () => void;
  align?: "start" | "end";
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.parentElement?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [onClose]);
  return (
    <div ref={ref} className={cx("popover", align === "end" && "end")} role="menu">
      {children}
    </div>
  );
}

// ----- small pieces -----

export type Tone = "neutral" | "brand" | "good" | "warn" | "bad";

export const Chip = ({ text, tone = "neutral" }: { text: string; tone?: Tone }) => (
  <span className={`chip tone-${tone}`}>{text}</span>
);

const statusTone = (status: number): Tone =>
  status === Status.verified
    ? "good"
    : status === Status.flagged
      ? "warn"
      : status === Status.rejected
        ? "bad"
        : status === Status.settled
          ? "brand"
          : "neutral";

export const StatusChip = ({ status }: { status: number }) => <Chip text={statusLabel(status)} tone={statusTone(status)} />;

export function ProgressBar({ value, height = 6 }: { value: number; height?: number }) {
  const w = Math.min(1, Math.max(0, value)) * 100;
  return (
    <div className="progress" style={{ height }}>
      <div style={{ width: `max(${height}px, ${w}%)` }} />
    </div>
  );
}

export function InfoRow({ label, value, color, bold }: { label: string; value: ReactNode; color?: string; bold?: boolean }) {
  return (
    <div className="info-row">
      <span className="info-label">{label}</span>
      <span className={cx("info-value num", bold && "bold")} style={color ? { color } : undefined}>
        {value}
      </span>
    </div>
  );
}

export function StatTile({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="stat-tile">
      <span className="caption dim">{label}</span>
      <strong className="num" style={{ color, fontSize: value.length > 10 ? 13.5 : value.length > 7 ? 15 : undefined }}>
        {value}
      </strong>
    </div>
  );
}

/** Gain line under an amount: "+77,495원 (0.5%)" in the gain color. */
export function GainText({ amount, ratio, size = 13 }: { amount: number; ratio?: number | null; size?: number }) {
  const text = amount > 0 ? `+${won(amount)}${ratio != null ? ` (${pct(ratio)})` : ""}` : "배당 전";
  return (
    <span className="num" style={{ fontSize: size, fontWeight: 500, color: amount > 0 ? "var(--up)" : "var(--dim)" }}>
      {text}
    </span>
  );
}

/** The four steps every period goes through: reported, checked, settled, paid out. */
export function Steps({ report }: { report: Report }) {
  const s = report.status;
  const checked = s === Status.verified || s === Status.settled;
  const stopped = s === Status.flagged || s === Status.rejected;
  const settled = s === Status.settled;
  const steps: { label: string; state: "done" | "next" | "todo" | "stop" }[] = [
    { label: "제출", state: "done" },
    { label: stopped ? (s === Status.rejected ? "반려" : "보류") : "대조", state: checked ? "done" : stopped ? "stop" : "next" },
    { label: "정산", state: settled ? "done" : checked ? "next" : "todo" },
    { label: "배당", state: settled ? "done" : "todo" },
  ];
  return (
    <div className="steps">
      {steps.map((step, i) => (
        <div key={i} className={`step step-${step.state}`}>
          <div className="step-track">
            <i />
            <b />
          </div>
          <span>{step.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Thumb({ asset, size = 44 }: { asset: Asset; size?: number }) {
  return (
    <img
      className="thumb"
      src={photoOf(asset)}
      alt=""
      width={size}
      height={size}
      style={{ width: size, height: size, borderRadius: size * 0.28 }}
    />
  );
}

export const PhotoLabel = ({ parts }: { parts: string[] }) => <span className="photo-label">{parts.join(" · ")}</span>;

export const Spinner = ({ light }: { light?: boolean }) => <span className={cx("spinner", light && "light")} />;

/** Button that shows progress while its async action runs. */
export function AsyncButton({
  onClick,
  children,
  className = "pill pill-soft",
  disabled,
  id,
  light,
}: {
  onClick: () => Promise<unknown>;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
  id?: string;
  light?: boolean;
}) {
  const [running, setRunning] = useState(false);
  return (
    <button
      id={id}
      className={cx(className, running && "running")}
      disabled={disabled || running}
      onClick={async () => {
        if (running) return;
        setRunning(true);
        try {
          await onClick();
        } finally {
          setRunning(false);
        }
      }}
    >
      <span className="btn-label">{children}</span>
      {running && <Spinner light={light ?? className.includes("brand")} />}
    </button>
  );
}

// ----- activity -----

function activityStyle(item: Activity): [IconName, string] {
  switch (item.kind) {
    case "SubmitReport":
      return ["doc", "neutral"];
    case "VerifyReport":
      return item.text.includes("보류") ? ["warning", "warn"] : ["seal", "good"];
    case "ResolveReport":
      return item.text.includes("반려") ? ["xseal", "bad"] : ["seal", "good"];
    case "SettleReport":
      return ["won", "brand"];
    case "Claim":
      return ["won", "up"];
    case "Subscribe":
      return ["plus", "brand"];
    case "TransferUnits":
      return ["transfer", "neutral"];
    case "ForceTransfer":
      return ["transfer", "warn"];
    case "SetInvestor":
      return ["personCheck", "neutral"];
    case "CreateAsset":
      return ["building", "brand"];
    default:
      return ["circle", "neutral"];
  }
}

export function ActivityRow({ item, personal }: { item: Activity; personal?: boolean }) {
  const { state } = useStore();
  const [icon, tone] = activityStyle(item);
  // Report events only name the period, so say which product they are about.
  const product =
    item.kind?.endsWith("Report") && item.assetAddress
      ? state?.assets.find((a) => a.address === item.assetAddress)?.name
      : undefined;
  return (
    <div className="activity-row">
      <span className={`activity-icon tone-${tone}`}>
        <Icon name={icon} size={18} stroke={2} />
      </span>
      <div className="activity-text">
        <p>{item.text}</p>
        {product && <small className="sub">{product}</small>}
        <small className="dim">
          {!personal && <span>{item.actor}</span>}
          <span>{clock(item.time)}</span>
          <a href={item.explorer} target="_blank" rel="noreferrer">
            기록
          </a>
        </small>
      </div>
      {personal && item.amount != null && (
        <strong className="num activity-amount" style={{ color: item.amount >= 0 ? "var(--up)" : "var(--ink)" }}>
          {item.amount >= 0 ? "+" : "-"}
          {won(Math.abs(item.amount))}
        </strong>
      )}
    </div>
  );
}

// ----- notices, sheets, loading -----

export function NoticeBanner() {
  const { notice, dismiss } = useStore();
  if (!notice) return null;
  const icon: IconName = notice.tone === "error" ? "xseal" : notice.tone === "warn" ? "warning" : "seal";
  return (
    <div className="notice-wrap" key={notice.id}>
      <div className="notice glass" role="status" onClick={dismiss}>
        <Icon name={icon} size={20} stroke={2.1} className={`notice-icon tone-${notice.tone}`} />
        <p>{notice.text}</p>
        {notice.link && (
          <a href={notice.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
            기록
          </a>
        )}
      </div>
    </div>
  );
}

/** A sheet that rises over the app. Large sheets cover almost everything, medium ones about two thirds. */
export function Sheet({
  children,
  onClose,
  size = "large",
  title,
  leading,
  trailing,
  locked,
}: {
  children: ReactNode;
  onClose: () => void;
  size?: "large" | "medium";
  title?: ReactNode;
  leading?: ReactNode;
  trailing?: ReactNode;
  locked?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !locked && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, locked]);
  const layer = (
    <div className="sheet-layer">
      <div className="sheet-backdrop" onClick={() => !locked && onClose()} />
      <div className={`sheet sheet-${size}`} role="dialog" aria-modal="true">
        {(title !== undefined || leading !== undefined || trailing !== undefined) && (
          <div className="sheet-head">
            <div className="sheet-side">{leading}</div>
            <div className="sheet-title">{title}</div>
            <div className="sheet-side end">{trailing}</div>
          </div>
        )}
        {children}
      </div>
    </div>
  );
  // Sheets cover the whole app, wherever they are opened from.
  const root = document.getElementById("overlay-root");
  return root ? createPortal(layer, root) : layer;
}

export const CloseButton = ({ onClick, label = "닫기" }: { onClick: () => void; label?: string }) => (
  <button className="soft-circle" aria-label={label} onClick={onClick}>
    <Icon name="x" size={18} stroke={2.3} />
  </button>
);

/** Shown while the first load is in flight, or when the network cannot be reached. */
export function LoadingOrError({ variant = "list" }: { variant?: "home" | "list" | "detail" }) {
  const { error, refresh } = useStore();
  const [retrying, setRetrying] = useState(false);
  if (error) {
    return (
      <div className="empty-state">
        <span className="empty-icon">
          <Icon name="offline" size={28} />
        </span>
        <h3>연결하지 못했어요</h3>
        <p>{error}</p>
        <button
          className="pill pill-brand"
          disabled={retrying}
          onClick={async () => {
            setRetrying(true);
            await refresh();
            setRetrying(false);
          }}
        >
          다시 시도
        </button>
      </div>
    );
  }
  return <Skeleton variant={variant} />;
}

function Skeleton({ variant }: { variant: "home" | "list" | "detail" }) {
  const block = (w: string, h: number, mt = 0) => <div className="sk" style={{ width: w, height: h, marginTop: mt }} />;
  return (
    <div className="skeleton" aria-label="불러오는 중">
      {variant === "detail" && <div className="sk sk-hero" />}
      <div className="skeleton-body">
        <div className="card" style={{ padding: 20 }}>
          {block("34%", 14)}
          {block("62%", 30, 12)}
          {block("44%", 14, 10)}
          <div className="hairline" style={{ margin: "18px 0" }} />
          {block("28%", 12)}
          {block("40%", 18, 8)}
        </div>
        <div className="card" style={{ padding: 16 }}>
          {[0, 1].map((i) => (
            <div key={i} style={{ display: "flex", gap: 12, alignItems: "center", padding: "9px 4px" }}>
              <div className="sk" style={{ width: 44, height: 44, borderRadius: 12 }} />
              <div style={{ flex: 1 }}>
                {block("70%", 14)}
                {block("30%", 12, 7)}
              </div>
            </div>
          ))}
        </div>
        {variant !== "detail" && <div className="sk" style={{ height: 260, borderRadius: 24 }} />}
      </div>
    </div>
  );
}

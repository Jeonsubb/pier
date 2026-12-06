import { ReactNode, useEffect, useState } from "react";
import { ReportStatus } from "../../sdk";
import { explorerUrl } from "./chain";
import { AssetView, ReportView } from "./data";
import { metric, period } from "./format";
import { useApp } from "./store";

export function ActionButton(props: {
  label: ReactNode;
  busyLabel?: string;
  onRun: () => Promise<unknown>;
  disabled?: boolean;
  kind?: "primary" | "plain" | "danger" | "quiet";
  wide?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={`btn ${props.kind ?? "primary"}${props.wide ? " wide" : ""}`}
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
        <div key={n.id} className={`notice ${n.kind}`} onClick={() => dismiss(n.id)}>
          <span>{n.text}</span>
          {n.signature && (
            <a href={explorerUrl("tx", n.signature)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
              기록 보기
            </a>
          )}
        </div>
      ))}
    </div>
  );
}

/** Panel that slides up from the bottom of the phone. */
export function Sheet(props: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [props]);
  return (
    <div className="sheet-backdrop" onClick={props.onClose}>
      <div className="sheet" role="dialog" aria-label={props.title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h3>{props.title}</h3>
          <button className="sheet-close" onClick={props.onClose}>
            닫기
          </button>
        </div>
        <div className="sheet-body">{props.children}</div>
      </div>
    </div>
  );
}

const statusNames = ["검증 대기", "정산 대기", "확인 필요", "반려", "정산 완료"];
const statusTones = ["wait", "good", "warn", "bad", "done"];

export function StatusChip({ status }: { status: number }) {
  return <span className={`chip ${statusTones[status] ?? ""}`}>{statusNames[status] ?? ""}</span>;
}

/** Four steps every period goes through: reported, checked, settled, paid out. */
export function Steps({ report }: { report: ReportView }) {
  const s = report.status;
  const checked = s === ReportStatus.Verified || s === ReportStatus.Settled;
  const stopped = s === ReportStatus.Flagged || s === ReportStatus.Rejected;
  const settled = s === ReportStatus.Settled;
  const steps = [
    { label: "제출", state: "done" },
    { label: stopped ? (s === ReportStatus.Rejected ? "반려" : "보류") : "대조", state: checked ? "done" : stopped ? "stop" : "next" },
    { label: "정산", state: settled ? "done" : checked ? "next" : "todo" },
    { label: "배당", state: settled ? "done" : "todo" },
  ];
  return (
    <ol className="steps">
      {steps.map((step) => (
        <li key={step.label} className={step.state}>
          <span className="dot" />
          {step.label}
        </li>
      ))}
    </ol>
  );
}

export function ReportChart({ asset, height = 96 }: { asset: AssetView; height?: number }) {
  const reports = asset.reports.slice(-24);
  if (reports.length === 0) return null;
  const max = Math.max(...reports.map((r) => Math.max(r.metric, r.reference)), 1);
  const width = 340;
  const gap = 3;
  const bar = (width - gap * (reports.length - 1)) / reports.length;
  const tone = ["#b9c2cb", "#5b8fb0", "#d08a2c", "#c25a5a", "#1f6f97"];
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${width} ${height + 16}`} role="img" aria-label="기간별 보고값과 기준값">
        {reports.map((r, i) => {
          const x = i * (bar + gap);
          const h = Math.max(1, (r.metric / max) * height);
          const refY = height - (r.reference / max) * height;
          return (
            <g key={r.index}>
              <rect x={x} y={height - h} width={bar} height={h} rx={1.5} fill={tone[r.status]}>
                <title>{`${period(r.start, r.end)} 보고 ${metric(r.metric, asset.metricUnit)}`}</title>
              </rect>
              {r.reference > 0 && <line x1={x} x2={x + bar} y1={refY} y2={refY} stroke="#0e1b26" strokeWidth={1.6} />}
            </g>
          );
        })}
        <text x={0} y={height + 13} className="axis">
          {period(reports[0].start, reports[0].end)}
        </text>
        <text x={width} y={height + 13} textAnchor="end" className="axis">
          {period(reports[reports.length - 1].start, reports[reports.length - 1].end)}
        </text>
      </svg>
      <figcaption>막대는 보고된 실적, 가로선은 검증기관이 독립 자료로 계산한 기준값</figcaption>
    </figure>
  );
}

export function TxLink({ signature, children }: { signature: string; children?: ReactNode }) {
  return (
    <a className="tx" href={explorerUrl("tx", signature)} target="_blank" rel="noreferrer">
      {children ?? "기록"}
    </a>
  );
}

export function AddressLink({ value, label }: { value: string; label?: string }) {
  return (
    <a className="mono" href={explorerUrl("address", value)} target="_blank" rel="noreferrer" title={value}>
      {label ?? `${value.slice(0, 5)}…${value.slice(-5)}`}
    </a>
  );
}

export function yieldText(asset: AssetView): string {
  if (asset.annualYield === null) return "실적 쌓는 중";
  return `연 ${(asset.annualYield * 100).toFixed(1)}%`;
}

export function clock(unixSeconds: number): string {
  if (!unixSeconds) return "";
  const d = new Date(unixSeconds * 1000);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false });
  return sameDay ? time : `${d.getMonth() + 1}. ${d.getDate()}. ${time}`;
}

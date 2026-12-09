// The verification of one report, drawn from the same data the verifiers used.
//
// Solar: the hourly irradiance of that day at the site (Open-Meteo, real data)
// turned into what the plant should have produced, against what the meter
// reported, hour by hour. The gap between the two is what the program judged.
// Ship: the fuel the ship would have burned without the device (from distance
// and speed), what it burned, and the saving the contract expects.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  HourlyIrradiance,
  SolarSite,
  dayOf,
  defaultSite,
  fetchIrradiance,
  simulateMeter,
} from "../../../adapters/solar";
import { ShipProfile, VoyageLeg, baselineFuelKg, defaultProfile, legBounds, simulateLeg } from "../../../adapters/ship";
import { bps, clock, count, metric, won } from "../format";
import { Icon, IconName } from "../icons";
import { Asset, Report, Status, wasCorrected } from "../model";
import { reportExtras } from "./extras";

const loadJson = async (path: string) => {
  try {
    const res = await fetch(path);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
};
const cache = new Map<string, Promise<any>>();
const once = (key: string, load: () => Promise<any>) => {
  if (!cache.has(key)) cache.set(key, load());
  return cache.get(key)!;
};

type SolarCurves = { hours: { label: string; expected: number; metered: number }[]; source: string; real: boolean };

async function solarCurves(asset: Asset, report: Report): Promise<SolarCurves | null> {
  const index = await once("solar-index", () => loadJson("data/solar/index.json"));
  const site: SolarSite = index && index.asset === asset.address ? index.site : defaultSite;
  const day = dayOf(report.start);
  const evidence = await once(`ev-${day}`, () => loadJson(`data/solar/${day}.evidence.json`));
  let irradiance: HourlyIrradiance[] | null = evidence?.hourly ?? null;
  let source = evidence?.source ?? "";
  if (!irradiance) {
    try {
      irradiance = await once(`ir-${site.latitude}-${site.longitude}-${day}`, () => fetchIrradiance(site, day));
      source = "Open-Meteo";
    } catch {
      return null;
    }
  }
  if (!irradiance || irradiance.length === 0) return null;
  let meter: { time: string; meterWh: number }[] | null = null;
  if (report.dataUri.startsWith("data/")) {
    const m = await once(report.dataUri, () => loadJson(report.dataUri));
    meter = m?.hourly ?? null;
  } else if (report.dataUri.startsWith("sim:solar:")) {
    const factor = Number(report.dataUri.split(":")[3] ?? 1);
    meter = simulateMeter(site, irradiance, factor).hourly;
  }
  if (!meter) return null;
  const byTime = new Map(meter.map((m) => [m.time, m.meterWh]));
  const hours = irradiance.map((h) => ({
    label: h.time.slice(11, 13),
    expected: site.capacityKw * h.wattsPerM2 * site.performanceRatio,
    metered: byTime.get(h.time) ?? 0,
  }));
  // Keep daylight, with an hour of margin.
  const lit = hours.map((h, i) => (h.expected > 0 || h.metered > 0 ? i : -1)).filter((i) => i >= 0);
  const from = Math.max(0, (lit[0] ?? 6) - 1);
  const to = Math.min(hours.length - 1, (lit[lit.length - 1] ?? 18) + 1);
  return { hours: hours.slice(from, to + 1), source, real: !!evidence || source === "Open-Meteo" };
}

type ShipFigures = { leg: VoyageLeg; baseline: number; actual: number; expectedSaving: number; profile: ShipProfile };

async function shipFigures(asset: Asset, report: Report): Promise<ShipFigures | null> {
  const index = await once("ship-index", () => loadJson("data/ship/index.json"));
  const profile: ShipProfile = index && index.asset === asset.address ? index.profile : defaultProfile;
  let leg: VoyageLeg | undefined = (index && index.asset === asset.address ? index.legs : [])
    .map((l: any) => l.leg as VoyageLeg)
    .find((l: VoyageLeg) => legBounds(l).start === report.start);
  if (!leg) {
    const rate = report.dataUri.startsWith("sim:ship:") ? Number(report.dataUri.split(":")[3] ?? 0.07) : 0.07;
    leg = simulateLeg(profile, report.index, report.start, rate);
  }
  const baseline = baselineFuelKg(profile, leg);
  const actual = Math.max(0, baseline - report.metric);
  return { leg, baseline, actual, expectedSaving: Math.round(baseline * profile.contractedSavingRate), profile };
}

// ----- drawing -----

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(el);
    setW(Math.floor(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function SolarChart({ curves, over }: { curves: SolarCurves; over: boolean }) {
  const [ref, width] = useWidth();
  const height = 190;
  const pad = { l: 8, r: 8, t: 14, b: 22 };
  const data = curves.hours;
  const max = Math.max(1, ...data.map((d) => Math.max(d.expected, d.metered))) * 1.08;
  const W = Math.max(0, width - pad.l - pad.r);
  const H = height - pad.t - pad.b;
  const x = (i: number) => pad.l + (data.length <= 1 ? 0 : (i / (data.length - 1)) * W);
  const y = (v: number) => pad.t + H - (v / max) * H;
  const line = (key: "expected" | "metered") => data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(" ");
  const gap =
    data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.metered).toFixed(1)}`).join(" ") +
    " " +
    [...data].reverse().map((d, j) => `L${x(data.length - 1 - j).toFixed(1)},${y(d.expected).toFixed(1)}`).join(" ") +
    " Z";
  const [hover, setHover] = useState<number | null>(null);
  const h = hover != null ? data[hover] : null;
  return (
    <div ref={ref} className="vs-chart" onMouseLeave={() => setHover(null)}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          onMouseMove={(e) => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const i = Math.round(((e.clientX - r.left - pad.l) / Math.max(1, W)) * (data.length - 1));
            setHover(Math.max(0, Math.min(data.length - 1, i)));
          }}
        >
          <line x1={pad.l} x2={pad.l + W} y1={pad.t + H} y2={pad.t + H} className="vs-axis" />
          <path d={gap} className={`vs-gap ${over ? "over" : ""}`} />
          <path d={line("expected")} className="vs-expected draw" pathLength={1} />
          <path d={line("metered")} className={`vs-metered draw ${over ? "over" : ""}`} pathLength={1} />
          {data.map((d, i) =>
            i % 2 === 0 ? (
              <text key={i} x={x(i)} y={height - 6} className="vs-tick" textAnchor="middle">
                {Number(d.label)}시
              </text>
            ) : null,
          )}
          {h && hover != null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + H} className="vs-cross" />
              <circle cx={x(hover)} cy={y(h.metered)} r={3.5} className={`vs-dot ${over ? "over" : ""}`} />
              <circle cx={x(hover)} cy={y(h.expected)} r={3.5} className="vs-dot ref" />
            </g>
          )}
        </svg>
      )}
      {h && (
        <div className="vs-tip num" style={{ left: Math.min(Math.max(x(hover!) - 70, 0), Math.max(0, width - 150)) }}>
          <b>{Number(h.label)}시</b>
          <span>계량기 {(h.metered / 1000).toFixed(1)} kWh</span>
          <span>기준 {(h.expected / 1000).toFixed(1)} kWh</span>
        </div>
      )}
    </div>
  );
}

function ShipBars({ f, report, asset, over }: { f: ShipFigures; report: Report; asset: Asset; over: boolean }) {
  const max = f.baseline;
  const pctOf = (v: number) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;
  const expectedActual = f.baseline - f.expectedSaving;
  const tol = asset.toleranceBps / 10_000;
  const bandLo = f.baseline - f.expectedSaving * (1 + tol);
  const bandHi = f.baseline - f.expectedSaving * (1 - tol);
  return (
    <div className="vs-ship">
      <div className="vs-ship-row">
        <span className="vs-ship-label">장치 없이 썼을 연료</span>
        <div className="vs-ship-track">
          <div className="vs-ship-bar ref grow-x" style={{ width: "100%" }} />
        </div>
        <span className="num vs-ship-val">{metric(f.baseline, 1)}</span>
      </div>
      <div className="vs-ship-row">
        <span className="vs-ship-label">실제로 쓴 연료</span>
        <div className="vs-ship-track">
          <div className="vs-ship-band" style={{ left: pctOf(bandLo), width: `calc(${pctOf(bandHi)} - ${pctOf(bandLo)})` }} />
          <div className={`vs-ship-bar grow-x ${over ? "over" : ""}`} style={{ width: pctOf(f.actual) }} />
          <div className="vs-ship-mark" style={{ left: pctOf(expectedActual) }} />
        </div>
        <span className="num vs-ship-val">{metric(f.actual, 1)}</span>
      </div>
      <p className="caption-13 dim">
        {f.leg.from} → {f.leg.to} · {count(f.leg.distanceNm)}해리 · 평균 {f.leg.averageSpeedKnots}노트. 계약 절감률 {Math.round(f.profile.contractedSavingRate * 100)}%면
        실제 연료는 세로선 근처여야 하고, 옅은 띠가 허용 범위예요.
      </p>
      <div className="vs-legend">
        <span>
          <i className={`sw ${over ? "over" : "metered"}`} />
          보고한 절감 {metric(report.metric, 1)}
        </span>
        <span>
          <i className="sw ref" />
          기준 절감 {metric(report.reference || f.expectedSaving, 1)}
        </span>
      </div>
    </div>
  );
}

// ----- stamps -----

type Stamp = { key: string; icon: IconName; title: string; detail?: string; at?: number; tone: "ok" | "warn" | "bad" | "wait" | "brand" };

function stampsOf(asset: Asset, r: Report): Stamp[] {
  const out: Stamp[] = [];
  out.push(
    r.meterSigned
      ? { key: "meter", icon: "key", title: "계량기 서명 확인", detail: "기기 키의 서명과 제출값이 같아요", at: r.submittedAt, tone: "ok" }
      : { key: "meter", icon: "key", title: "서명 기록 없음", at: r.submittedAt, tone: "wait" },
  );
  const att = r.attestations ?? [];
  for (let i = 0; i < Math.max(asset.quorum, att.length); i++) {
    const a = att[i];
    out.push(
      a
        ? {
            key: `att-${i}`,
            icon: "seal",
            title: `${a.verifier} 확인`,
            detail: `기준값 ${metric(a.reference, asset.metricUnit)}`,
            at: i === att.length - 1 && r.verifiedAt ? r.verifiedAt : undefined,
            tone: "ok",
          }
        : { key: `att-${i}`, icon: "seal", title: `검증기관 ${i + 1}곳째 대기`, tone: "wait" },
    );
  }
  const corrected = wasCorrected(asset, r);
  const extra = reportExtras(r);
  if (r.status === Status.flagged) out.push({ key: "end", icon: "warning", title: "정산 보류", detail: `편차 ${bps(r.deviationBps)} > 허용 ${bps(asset.toleranceBps)}`, at: r.verifiedAt, tone: "warn" });
  else if (r.status === Status.rejected) out.push({ key: "end", icon: "xseal", title: "반려", detail: "이 기간은 배당이 나가지 않아요", at: r.verifiedAt, tone: "bad" });
  else if (r.status === Status.verified)
    out.push({ key: "end", icon: corrected ? "stamp" : "checkCircle", title: corrected ? "기준값으로 고쳐 승인" : "통과", detail: "정산을 기다려요", at: r.verifiedAt, tone: "brand" });
  else if (r.status === Status.settled)
    out.push({
      key: "end",
      icon: "won",
      title: corrected ? "고쳐 승인 후 정산" : "정산 완료",
      detail: `투자자 몫 ${won(r.investorAmount)}`,
      at: r.settledAt,
      tone: "ok",
    });
  if (extra.slashed)
    out.push({ key: "slash", icon: "shield", title: "운용사 보증금에서 투자자에게", detail: `과다 보고의 대가로 ${won(extra.slashAmount ?? 0)} 지급`, tone: "bad" });
  return out;
}

/** "1,209.2 kWh" as a figure with a smaller unit, so it fits a narrow tile. */
function Figure({ text, className }: { text: string; className?: string }) {
  const i = text.lastIndexOf(" ");
  if (i < 0) return <strong className={`num ${className ?? ""}`}>{text}</strong>;
  return (
    <strong className={`num ${className ?? ""}`}>
      {text.slice(0, i)}
      <small> {text.slice(i + 1)}</small>
    </strong>
  );
}

export function VerifyScene({ asset, report, compact }: { asset: Asset; report: Report; compact?: boolean }) {
  const [solar, setSolar] = useState<SolarCurves | null | undefined>(undefined);
  const [ship, setShip] = useState<ShipFigures | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    if (asset.assetType === 0) solarCurves(asset, report).then((c) => alive && setSolar(c));
    else if (asset.assetType === 1) shipFigures(asset, report).then((f) => alive && setShip(f));
    return () => {
      alive = false;
    };
  }, [asset.address, report.index, report.dataUri]);
  const checked = report.reference > 0;
  const over = checked && report.deviationBps > asset.toleranceBps;
  const stamps = useMemo(() => stampsOf(asset, report), [asset, report]);
  const totals = asset.assetType === 0 && solar ? solar.hours.reduce((s, h) => ({ e: s.e + h.expected, m: s.m + h.metered }), { e: 0, m: 0 }) : null;
  // A corrected report now carries the reference figure; what the meter sent is in its data.
  const corrected = wasCorrected(asset, report);
  const sent = corrected
    ? asset.assetType === 0 && totals
      ? metric(totals.m, 0)
      : asset.assetType === 1 && ship
        ? metric(Math.round(report.reference * (1 + report.deviationBps / 10_000)), 1)
        : null
    : metric(report.metric, asset.metricUnit);
  const verdict =
    report.status === Status.flagged
      ? "벌어진 만큼 정산 보류"
      : report.status === Status.rejected
        ? "반려되어 배당 없음"
        : corrected
          ? "기준값까지만 인정"
          : null;
  return (
    <div className={`vs ${compact ? "compact" : ""}`}>
      <div className="vs-head">
        <div>
          <span className="caption dim">{corrected ? "계량기 보고" : "보고값"}</span>
          <Figure className={over ? "v-warn" : ""} text={sent ?? "-"} />
        </div>
        <div>
          <span className="caption dim">{corrected ? "인정한 값" : "기준값"}</span>
          <Figure text={checked ? metric(report.reference, asset.metricUnit) : totals ? `${(totals.e / 1000).toFixed(1)} kWh` : "대조 전"} />
        </div>
        <div>
          <span className="caption dim">{wasCorrected(asset, report) ? "정정 전 편차" : "편차"}</span>
          <strong className={`num ${over ? "v-warn" : checked ? "v-good" : ""}`}>{checked ? bps(report.deviationBps) : "-"}</strong>
          <span className="caption dim">허용 {bps(asset.toleranceBps)}</span>
        </div>
      </div>
      {asset.assetType === 0 &&
        (solar === undefined ? (
          <div className="sk" style={{ height: 190, borderRadius: 14 }} />
        ) : solar ? (
          <>
            <SolarChart curves={solar} over={over} />
            <div className="vs-legend">
              <span>
                <i className={`sw ${over ? "over" : "metered"}`} />
                계량기가 서명한 발전량
              </span>
              <span>
                <i className="sw ref" />
                그날 일사량으로 계산한 기준
              </span>
              {over && verdict && <span className="v-warn">{verdict}</span>}
            </div>
            {solar.real && <p className="caption dim vs-source">일사량: Open-Meteo 시간별 관측·예보 자료, 현장 좌표 기준</p>}
          </>
        ) : (
          <p className="label dim">이 기간의 시간별 자료를 불러오지 못했어요.</p>
        ))}
      {asset.assetType === 1 &&
        (ship === undefined ? <div className="sk" style={{ height: 120, borderRadius: 14 }} /> : ship ? <ShipBars f={ship} report={report} asset={asset} over={over} /> : null)}
      <ol className="vs-stamps">
        {stamps.map((s, i) => (
          <li key={s.key} className={`vs-stamp v-${s.tone}`} style={{ animationDelay: `${120 + i * 140}ms` }}>
            <span className="vs-stamp-icon">
              <Icon name={s.icon} size={15} stroke={2.2} />
            </span>
            <div className="grow min0">
              <strong>{s.title}</strong>
              {s.detail && <span className="caption dim">{s.detail}</span>}
            </div>
            {s.at ? <span className="caption dim num">{clock(s.at)}</span> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}

// A big-screen view of what is happening on chain, laid over a map of Busan.
// Meant for a demo-day screen: counters at the top, the assets on the map,
// the ship's voyages on an inset, and the record feed on the right. Pins pulse
// once when a new record about their asset arrives, and only then.
import { LogoMark } from "./Logo";
import { useEffect, useMemo, useRef, useState } from "react";
import { legBounds, simulateLeg, defaultProfile, VoyageLeg } from "../../../adapters/ship";
import { config, explorerUrl } from "../chain";
import { compactWon, count, pct, timeOfDay } from "../format";
import { Icon } from "../icons";
import { Asset, Report, Status, nowSec, shortWallet, stageOf } from "../model";
import { go, useStore } from "../store";
import { ActivityRow, StageChip } from "../ui";
import { trustOf } from "./extras";
import { MoneyFlow } from "./MoneyFlow";

// ----- data -----

type Geo = { type: string; features: { properties: { name: string; busan?: boolean }; geometry: { type: string; coordinates: any } }[] };
const geoCache = new Map<string, Promise<Geo | null>>();
const loadGeo = (path: string) => {
  if (!geoCache.has(path)) geoCache.set(path, fetch(path).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  return geoCache.get(path)!;
};
function useGeo(path: string) {
  const [geo, setGeo] = useState<Geo | null>(null);
  useEffect(() => {
    let alive = true;
    loadGeo(path).then((g) => alive && setGeo(g));
    return () => {
      alive = false;
    };
  }, [path]);
  return geo;
}

type ShipIndex = { asset: string; legs: { leg: VoyageLeg }[] } | null;
function useShipIndex() {
  const [idx, setIdx] = useState<ShipIndex>(null);
  useEffect(() => {
    fetch("data/ship/index.json")
      .then((r) => (r.ok ? r.json() : null))
      .then(setIdx)
      .catch(() => setIdx(null));
  }, []);
  return idx;
}

// Places on the Busan map (longitude, latitude).
const places = {
  mieum: { lon: 128.856, lat: 35.153, name: "미음산업단지" },
  logistics: { lon: 128.888, lat: 35.112, name: "국제산업물류도시" },
  port: { lon: 129.045, lat: 35.103, name: "부산항" },
  newport: { lon: 128.808, lat: 35.074, name: "부산신항" },
};
type PlaceKey = keyof typeof places;

function placeOf(a: Asset): PlaceKey {
  if (a.assetType === 1) return "port";
  if (a.name.includes("국제물류") || a.location.includes("국제산업물류")) return "logistics";
  return "mieum";
}

// Ports on the ship's route and sea lanes between them (longitude, latitude).
const ports: Record<string, [number, number]> = {
  부산: [129.04, 35.1],
  싱가포르: [103.8, 1.27],
  콜롬보: [79.85, 6.93],
  수에즈: [32.55, 29.97],
  로테르담: [4.1, 51.95],
  알헤시라스: [-5.44, 36.13],
};
const lanes: Record<string, [number, number][]> = {
  "부산>싱가포르": [[129.04, 35.1], [127.5, 33], [123, 26], [117.5, 19], [111, 10], [105, 3], [103.8, 1.27]],
  "싱가포르>콜롬보": [[103.8, 1.27], [100.5, 3.5], [97, 6], [92, 6.2], [85, 6], [79.85, 6.93]],
  "콜롬보>수에즈": [[79.85, 6.93], [70, 10], [58, 13], [51, 12.2], [44, 12.6], [42, 15], [38.5, 20.5], [34.6, 27], [32.55, 29.97]],
  "수에즈>로테르담": [[32.55, 29.97], [32.3, 31.4], [25, 34], [15, 37], [10, 37.6], [0, 37], [-5.6, 35.95], [-9.6, 38], [-9.6, 43.2], [-5, 48.3], [1, 50.6], [4.1, 51.95]],
  "로테르담>알헤시라스": [[4.1, 51.95], [1, 50.6], [-5, 48.3], [-9.6, 43.2], [-9.6, 38], [-5.44, 36.13]],
  "알헤시라스>수에즈": [[-5.44, 36.13], [0, 37], [10, 37.6], [15, 37], [25, 34], [32.3, 31.4], [32.55, 29.97]],
  "수에즈>싱가포르": [[32.55, 29.97], [34.6, 27], [38.5, 20.5], [42, 15], [44, 12.6], [51, 12.2], [62, 11], [76, 7], [85, 6], [92, 6.2], [97, 6], [100.5, 3.5], [103.8, 1.27]],
};
function lane(from: string, to: string): [number, number][] | null {
  const direct = lanes[`${from}>${to}`];
  if (direct) return direct;
  const back = lanes[`${to}>${from}`];
  if (back) return [...back].reverse();
  const a = ports[from];
  const b = ports[to];
  return a && b ? [a, b] : null;
}

function legOf(asset: Asset, report: Report, idx: ShipIndex): VoyageLeg {
  const prepared = idx && idx.asset === asset.address ? idx.legs.map((l) => l.leg).find((l) => legBounds(l).start === report.start) : undefined;
  return prepared ?? simulateLeg(defaultProfile, report.index, report.start, 0.07);
}

// ----- small pieces -----

function CountUp({ value, format }: { value: number; format: (v: number) => string }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 800);
      const e = 1 - (1 - k) ** 3;
      setShown(start + (value - start) * e);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{format(shown)}</>;
}

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

const ringsOf = (g: { type: string; coordinates: any }): [number, number][][] =>
  g.type === "Polygon" ? g.coordinates : g.type === "MultiPolygon" ? g.coordinates.flat() : [];

// ----- Busan map -----

const BOX = { lon0: 128.76, lon1: 129.32, lat0: 34.97, lat1: 35.39 };
const COS = Math.cos((35.2 * Math.PI) / 180);

function BusanMap({
  assets,
  pulses,
  latestLeg,
}: {
  assets: Asset[];
  pulses: Record<string, number>;
  latestLeg: VoyageLeg | null;
}) {
  const geo = useGeo("geo/busan.json");
  const [ref, size] = useSize<HTMLDivElement>();
  const { w, h } = size;
  const spanX = (BOX.lon1 - BOX.lon0) * COS;
  const spanY = BOX.lat1 - BOX.lat0;
  const k = w && h ? Math.min(w / spanX, h / spanY) : 0;
  const ox = (w - spanX * k) / 2;
  const oy = (h - spanY * k) / 2;
  const px = (lon: number) => ox + (lon - BOX.lon0) * COS * k;
  const py = (lat: number) => oy + (BOX.lat1 - lat) * k;
  const paths = useMemo(() => {
    if (!geo || !k) return [];
    return geo.features.map((f) => {
      const d = ringsOf(f.geometry)
        .map((ring) => ring.map(([lon, lat], i) => `${i ? "L" : "M"}${px(lon).toFixed(1)},${py(lat).toFixed(1)}`).join("") + "Z")
        .join("");
      const outer = ringsOf(f.geometry)[0] ?? [];
      const cx = outer.reduce((s, p) => s + p[0], 0) / Math.max(1, outer.length);
      const cy = outer.reduce((s, p) => s + p[1], 0) / Math.max(1, outer.length);
      return { d, busan: !!f.properties.busan, name: f.properties.name, cx: px(cx), cy: py(cy) };
    });
  }, [geo, k, w, h]);

  const byPlace = new Map<PlaceKey, Asset[]>();
  for (const a of assets) {
    const p = placeOf(a);
    byPlace.set(p, [...(byPlace.get(p) ?? []), a]);
  }
  // The outbound lane leaves the port southwest, through the Korea Strait.
  const port = places.port;
  const out: [number, number][] = [
    [port.lon, port.lat],
    [129.03, 35.06],
    [128.97, 35.0],
    [128.88, 34.97],
  ];
  const outPath = out.map(([lon, lat], i) => `${i ? "L" : "M"}${px(lon).toFixed(1)},${py(lat).toFixed(1)}`).join("");
  const now = Date.now();

  return (
    <div ref={ref} className="lb-map">
      {k > 0 && (
        <svg width={w} height={h}>
          {paths
            .filter((p) => !p.busan)
            .map((p, i) => (
              <path key={`n${i}`} d={p.d} className="lb-land other" />
            ))}
          {paths
            .filter((p) => p.busan)
            .map((p, i) => (
              <path key={`b${i}`} d={p.d} className="lb-land busan" />
            ))}
          {paths
            .filter((p) => p.busan)
            .map((p, i) => (
              <text key={`t${i}`} x={p.cx} y={p.cy} className="lb-district" textAnchor="middle">
                {p.name}
              </text>
            ))}
          <path d={outPath} className={`lb-lane ${latestLeg ? "on" : ""}`} />
          <text x={px(128.9)} y={py(34.985)} className="lb-lane-label" textAnchor="middle">
            {latestLeg ? `${latestLeg.from} → ${latestLeg.to} · ${count(latestLeg.distanceNm)}해리` : "항로"}
          </text>
          {(Object.keys(places) as PlaceKey[]).map((key) => {
            const pl = places[key];
            const list = byPlace.get(key) ?? [];
            const x = px(pl.lon);
            const y = py(pl.lat);
            const pulse = pulses[key];
            const active = list.length > 0;
            return (
              <g key={key} className={`lb-pin ${active ? "active" : ""}`}>
                {pulse && now - pulse < 1400 && <circle key={pulse} cx={x} cy={y} r={10} className="lb-pulse" />}
                <circle cx={x} cy={y} r={active ? 7 : 4} className="lb-dot" />
                <text x={x + 12} y={y - 4} className="lb-pin-name">
                  {pl.name}
                </text>
                {list.slice(0, 2).map((a, i) => (
                  <text key={a.id} x={x + 12} y={y + 12 + i * 15} className="lb-pin-sub">
                    {a.name.length > 16 ? `${a.name.slice(0, 16)}…` : a.name}
                  </text>
                ))}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

// ----- world inset for the ship -----

const WBOX = { lon0: -14, lon1: 136, lat0: -6, lat1: 58 };

function VoyageInset({ legs, latest, pulse }: { legs: VoyageLeg[]; latest: VoyageLeg | null; pulse: number | undefined }) {
  const geo = useGeo("geo/world.json");
  const [ref, size] = useSize<HTMLDivElement>();
  const { w } = size;
  const h = Math.round(w * 0.42);
  const k = w ? Math.min(w / (WBOX.lon1 - WBOX.lon0), h / (WBOX.lat1 - WBOX.lat0)) : 0;
  const px = (lon: number) => (lon - WBOX.lon0) * k;
  const py = (lat: number) => (WBOX.lat1 - lat) * k;
  const land = useMemo(() => {
    if (!geo || !k) return "";
    return geo.features
      .flatMap((f) => ringsOf(f.geometry))
      .map((ring) => ring.map(([lon, lat], i) => `${i ? "L" : "M"}${px(lon).toFixed(1)},${py(lat).toFixed(1)}`).join("") + "Z")
      .join("");
  }, [geo, k]);
  const line = (pts: [number, number][]) => pts.map(([lon, lat], i) => `${i ? "L" : "M"}${px(lon).toFixed(1)},${py(lat).toFixed(1)}`).join("");
  const seen = new Set<string>();
  const uniq = legs.filter((l) => {
    const key = [l.from, l.to].sort().join(">");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const latestLane = latest ? lane(latest.from, latest.to) : null;
  return (
    <div ref={ref} className="lb-inset">
      {k > 0 && (
        <svg width={w} height={h}>
          <path d={land} className="lb-world" />
          {uniq.map((l, i) => {
            const pts = lane(l.from, l.to);
            return pts ? <path key={i} d={line(pts)} className="lb-route" /> : null;
          })}
          {latestLane && <path key={pulse ?? 0} d={line(latestLane)} className="lb-route on" pathLength={1} />}
          {Object.entries(ports).map(([name, [lon, lat]]) => (
            <g key={name}>
              <circle cx={px(lon)} cy={py(lat)} r={name === "부산" ? 4 : 2.6} className={`lb-port ${name === "부산" ? "home" : ""}`} />
              <text x={px(lon) + (lon > 120 ? -6 : 6)} y={py(lat) - 6} className="lb-port-name" textAnchor={lon > 120 ? "end" : "start"}>
                {name}
              </text>
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

// ----- the board -----

export function LiveBoard() {
  const { state, updatedAt, loading } = useStore();
  const shipIdx = useShipIndex();
  const [pulses, setPulses] = useState<Record<string, number>>({});
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const seen = useRef<Set<string> | null>(null);
  const [, setClock] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setClock((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const assets = state?.assets ?? [];
  const live = assets.filter((a) => a.status !== 3);

  // New records: pulse their place once and mark their row.
  useEffect(() => {
    if (!state) return;
    const sigs = state.activity.map((a) => a.signature);
    if (!seen.current) {
      seen.current = new Set(sigs);
      return;
    }
    const added = state.activity.filter((a) => !seen.current!.has(a.signature));
    if (added.length === 0) return;
    added.forEach((a) => seen.current!.add(a.signature));
    const at = Date.now();
    const next: Record<string, number> = {};
    for (const item of added) {
      const asset = state.assets.find((x) => x.address === item.assetAddress);
      if (asset) next[placeOf(asset)] = at;
      if (asset?.assetType === 1) next.ship = at;
    }
    setPulses((p) => ({ ...p, ...next }));
    setFresh(new Set(added.map((a) => a.signature)));
    const t = setTimeout(() => setFresh(new Set()), 2400);
    return () => clearTimeout(t);
  }, [state?.activity]);

  const totals = useMemo(() => {
    let revenue = 0;
    let investors = 0;
    let co2 = 0;
    let checked = 0;
    let passed = 0;
    for (const a of assets) {
      revenue += a.totalRevenueSettled;
      investors += a.totalToInvestors;
      co2 += a.totalCo2Kg;
      for (const r of a.reports) {
        if (r.reference > 0) {
          checked += 1;
          if (r.deviationBps <= a.toleranceBps) passed += 1;
        }
      }
    }
    return { revenue, investors, co2, passRate: checked ? passed / checked : 0, checked, held: checked - passed };
  }, [assets]);

  const ship = assets.find((a) => a.assetType === 1 && a.status === 2);
  const shipLegs = ship ? ship.reports.map((r) => legOf(ship, r, shipIdx)) : [];
  const latestLeg = shipLegs.length ? shipLegs[shipLegs.length - 1] : null;

  const lastSettled = useMemo(() => {
    let best: { asset: Asset; report: Report } | null = null;
    for (const a of assets)
      for (const r of a.reports)
        if (r.status === Status.settled && (!best || r.settledAt > best.report.settledAt)) best = { asset: a, report: r };
    return best;
  }, [assets]);
  const holdersOf = (assetId: number) => state?.holders.find((h) => h.assetId === assetId)?.holders ?? [];

  return (
    <div className="lb">
      <header className="lb-top">
        <div className="lb-brand">
          <LogoMark size={30} scale={false} />
          <div>
            <h1>Pier 부산</h1>
            <p>
              <span className={`live-dot ${state ? "on" : ""}`} />
              {state?.network ?? "연결하는 중"} · {loading ? "읽는 중" : updatedAt ? `${timeOfDay(updatedAt)} 기준` : ""}
            </p>
          </div>
        </div>
        <div className="lb-counters">
          <div>
            <span>누적 정산액</span>
            <strong className="num">
              <CountUp value={totals.revenue} format={(v) => compactWon(Math.round(v))} />
            </strong>
          </div>
          <div>
            <span>투자자 배당</span>
            <strong className="num">
              <CountUp value={totals.investors} format={(v) => compactWon(Math.round(v))} />
            </strong>
          </div>
          <div>
            <span>검증 통과율</span>
            <strong className="num">
              <CountUp value={totals.passRate} format={(v) => pct(v, 1)} />
            </strong>
            <em>
              대조 {count(totals.checked)}건 · 보류 {count(totals.held)}건
            </em>
          </div>
          <div>
            <span>검증된 탄소감축</span>
            <strong className="num v-good">
              <CountUp value={totals.co2 / 1000} format={(v) => `${v.toLocaleString("ko-KR", { maximumFractionDigits: 1 })} t`} />
            </strong>
          </div>
        </div>
        <div className="lb-actions">
          <a href={explorerUrl("address", state?.programId ?? config.programId)} target="_blank" rel="noreferrer">
            프로그램 {shortWallet(state?.programId ?? config.programId)} <Icon name="arrowUpRight" size={12} stroke={2.4} />
          </a>
          <button className="pill pill-soft" onClick={() => go("/")}>
            앱으로
          </button>
        </div>
      </header>

      <section className="lb-main">
        <div className="lb-map-panel">
          <BusanMap assets={live} pulses={pulses} latestLeg={latestLeg} />
          <div className="lb-inset-panel">
            <div className="lb-inset-head">
              <strong>{ship?.name ?? "선박 항차"}</strong>
              <span>
                {latestLeg ? `최근 항차 ${latestLeg.from} → ${latestLeg.to}` : "항차 기록 없음"} · 정산 {ship ? ship.reports.filter((r) => r.status === Status.settled).length : 0}건
              </span>
            </div>
            <VoyageInset legs={shipLegs} latest={latestLeg} pulse={pulses.ship} />
          </div>
          <p className="lb-map-note">지도: 통계청 2013 행정구역 경계, Natural Earth. 위치는 지역 단위의 표시입니다.</p>
        </div>

        <aside className="lb-feed">
          <div className="lb-feed-head">
            <h2>체인 기록</h2>
            <span>새 기록이 생기면 지도 위치가 한 번 깜빡여요</span>
          </div>
          <div className="lb-feed-list">
            {(state?.activity ?? []).slice(0, 14).map((item) => (
              <div key={item.signature} className={`lb-feed-row ${fresh.has(item.signature) ? "fresh" : ""}`}>
                <ActivityRow item={item} />
              </div>
            ))}
            {state && state.activity.length === 0 && <p className="label dim">기록을 읽는 중이에요.</p>}
          </div>
        </aside>
      </section>

      <section className="lb-bottom">
        <div className="lb-assets">
          {live.map((a) => {
            const t = trustOf(a);
            const stage = stageOf(a, nowSec());
            return (
              <button key={a.id} className={`lb-asset ${pulses[placeOf(a)] && Date.now() - pulses[placeOf(a)] < 2400 ? "fresh" : ""}`} onClick={() => go(`/asset/${a.id}?tab=verification`)}>
                <div className="lb-asset-top">
                  <strong>{a.name}</strong>
                  <StageChip asset={a} />
                </div>
                {stage === "issued" || stage === "redeemed" ? (
                  <div className="lb-asset-stats num">
                    <span>
                      통과율 <b>{t.passRate == null ? "-" : pct(t.passRate, 0)}</b>
                    </span>
                    <span>
                      정산 <b>{count(t.settled)}</b>
                    </span>
                    <span>
                      보류 <b className={t.flagged ? "v-warn" : ""}>{count(a.waiting.flagged)}</b>
                    </span>
                    <span>
                      감축 <b className="v-good">{(a.totalCo2Kg / 1000).toLocaleString("ko-KR", { maximumFractionDigits: 1 })} t</b>
                    </span>
                  </div>
                ) : (
                  <div className="lb-asset-stats num">
                    <span>
                      청약 <b>{count(a.unitsRequested)}</b> / {count(a.totalUnits)}좌
                    </span>
                    <span>
                      청약자 <b>{count(a.subscriberCount)}</b>
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
        {lastSettled && (
          <div className="lb-flow">
            <div className="lb-flow-head">
              <strong>최근 정산의 돈 흐름</strong>
              <span>
                {lastSettled.asset.name} · {timeOfDay(lastSettled.report.settledAt * 1000)}
              </span>
            </div>
            <MoneyFlow
              key={`${lastSettled.asset.id}-${lastSettled.report.index}`}
              asset={lastSettled.asset}
              report={lastSettled.report}
              holders={holdersOf(lastSettled.asset.id)}
              height={176}
            />
          </div>
        )}
      </section>
    </div>
  );
}

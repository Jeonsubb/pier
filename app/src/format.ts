export const num = (value: any): number => Number(value?.toString?.() ?? value ?? 0);

export const won = (value: any): string => `${num(value).toLocaleString("ko-KR")}원`;

export const count = (value: any): string => num(value).toLocaleString("ko-KR");

export function percentOfBps(bps: number, digits = 1): string {
  return `${(bps / 100).toFixed(digits).replace(/\.0+$/, "")}%`;
}

/** Metric with its unit. Unit 0 is Wh (shown as kWh), unit 1 is kg of fuel (shown as tonnes). */
export function metric(value: any, unit: number): string {
  const v = num(value);
  if (unit === 0) return `${(v / 1000).toLocaleString("ko-KR", { maximumFractionDigits: 1 })} kWh`;
  if (unit === 1) return `${(v / 1000).toLocaleString("ko-KR", { maximumFractionDigits: 2 })} t`;
  return v.toLocaleString("ko-KR");
}

export const metricName = (unit: number) => (unit === 0 ? "발전량" : unit === 1 ? "연료 절감량" : "실적");

export function dateTime(unixSeconds: any): string {
  const s = num(unixSeconds);
  if (!s) return "";
  return new Date(s * 1000).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function day(unixSeconds: any): string {
  const s = num(unixSeconds);
  if (!s) return "";
  return new Date(s * 1000).toLocaleDateString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
  });
}

/** Period label: one calendar day shows as a date, anything else as a range. */
export function period(start: any, end: any): string {
  const s = num(start);
  const e = num(end);
  if (e - s === 86_400) return day(s);
  return `${day(s)} ~ ${day(e)}`;
}

export const assetTypeName = (type: number) =>
  type === 0 ? "지붕 태양광" : type === 1 ? "선박 절감 장치" : type === 2 ? "창고 재고" : "기타";

export const splitRoleName = (role: number) =>
  role === 0 ? "운용사" : role === 1 ? "선주" : role === 2 ? "용선자" : "기타";

export const reportStatusName = (status: number) =>
  ["검증 대기", "검증 완료", "확인 필요", "반려", "정산 완료"][status] ?? "알 수 없음";

export const short = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

// ----- helpers for the investor app (same wording as the iPhone app) -----

export const units = (value: any): string => `${count(value)}좌`;

/** Large amounts the way they are spoken: 6억 원, 5.2억 원, 1,234만 원. */
export function compactWon(value: number): string {
  if (value >= 100_000_000) {
    const eok = value / 100_000_000;
    return Number.isInteger(eok) ? `${eok}억 원` : `${eok.toFixed(1)}억 원`;
  }
  if (value >= 10_000_000) return `${Math.floor(value / 10_000).toLocaleString("ko-KR")}만 원`;
  return won(value);
}

/** 0.099 becomes "9.9%". */
export const pct = (ratio: number, digits = 1): string => `${(ratio * 100).toFixed(digits)}%`;

/** Basis points as a percentage without a trailing ".0": 1000 is "10%", 3950 is "39.5%". */
export function bps(value: number): string {
  const v = value / 100;
  return Number.isInteger(v) ? `${v}%` : `${v.toFixed(1)}%`;
}

export const cycle = (assetType: number): string =>
  assetType === 0 ? "매일 정산" : assetType === 1 ? "항차마다 정산" : "기간마다 정산";

export const yieldText = (annualYield: number | null | undefined): string =>
  annualYield == null ? "집계 중" : `연 ${(annualYield * 100).toFixed(1)}%`;

export const statusLabel = (status: number): string =>
  ["검증 대기", "정산 대기", "확인 필요", "반려", "정산 완료"][status] ?? "";

const seoulDay = (unix: number) =>
  new Date(unix * 1000).toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" });

/** "HH:mm" for today, "M. d. HH:mm" otherwise. */
export function clock(unixSeconds: number): string {
  if (!unixSeconds) return "";
  const date = new Date(unixSeconds * 1000);
  const time = date.toLocaleTimeString("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false });
  if (seoulDay(unixSeconds) === seoulDay(Date.now() / 1000)) return time;
  return `${day(unixSeconds)} ${time}`;
}

/** Day heading for a feed: 오늘, 어제, or the date. */
export function dayHeading(unixSeconds: number): string {
  const today = seoulDay(Date.now() / 1000);
  const yesterday = seoulDay(Date.now() / 1000 - 86_400);
  const d = seoulDay(unixSeconds);
  if (d === today) return "오늘";
  if (d === yesterday) return "어제";
  const [, m, dd] = d.split("-");
  return `${Number(m)}월 ${Number(dd)}일`;
}

/** Axis label for a metric value. */
export function metricAxis(value: number, unit: number): string {
  if (unit === 0) return `${Math.round(value / 1000).toLocaleString("ko-KR")} kWh`;
  if (unit === 1) return `${Math.round(value / 1000).toLocaleString("ko-KR")} t`;
  return Math.round(value).toLocaleString("ko-KR");
}

/** Wall-clock time of a JS timestamp, "HH:MM:SS". */
export function timeOfDay(ms: number): string {
  const d = new Date(ms);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");
}

// ----- issuance (offering periods, allocation, documents, CO2) -----

const kstDayIndex = (unix: number) => Math.floor((unix + 9 * 3600) / 86_400);

/** Time left until a deadline: "D-7", "오늘 마감", "12분 남음", "40초 남음", or "마감". */
export function untilText(end: number, now: number): string {
  const left = end - now;
  if (left <= 0) return "마감";
  if (left < 60) return `${left}초 남음`;
  if (left < 3600) return `${Math.ceil(left / 60)}분 남음`;
  const days = kstDayIndex(end) - kstDayIndex(now);
  if (days <= 0) return "오늘 마감";
  return `D-${days}`;
}

/** Subscription demand: "42%" up to the offered amount, "1.4:1" beyond it. */
export function demandText(requested: number, total: number): string {
  if (total <= 0) return "0%";
  const ratio = requested / total;
  if (ratio > 1) return `${ratio.toFixed(ratio >= 10 ? 0 : 1)}:1`;
  return `${Math.floor(ratio * 100)}%`;
}

/** CO2 in kilograms, shown as tonnes from one tonne up. */
export function co2Text(kg: number): string {
  if (kg >= 1000) return `${(kg / 1000).toLocaleString("ko-KR", { maximumFractionDigits: 1 })} t`;
  return `${Math.round(kg).toLocaleString("ko-KR")} kg`;
}

/** Emission factor stored on chain (grams per 1,000 metric units) in words. */
export function co2FactorText(factor: number, unit: number): string {
  if (unit === 0) return `전력 배출계수 ${(factor / 1000).toFixed(3)} kgCO₂/kWh`;
  if (unit === 1) return `중유 배출계수 ${(factor / 1_000_000).toFixed(3)} tCO₂/t`;
  return `배출계수 ${factor.toLocaleString("ko-KR")} g`;
}

export const shortHash = (hex: string): string => (hex.length > 16 ? `${hex.slice(0, 10)}…${hex.slice(-4)}` : hex);

/** A date range of an offering: "12. 7. ~ 12. 14." */
export const rangeText = (start: number, end: number): string =>
  day(start) === day(end) ? `${day(start)} 하루` : `${day(start)} ~ ${day(end)}`;

/** Signed percentage for price changes: "+3.0%", "-2.0%", "0%". */
export function changeText(ratio: number): string {
  const v = Math.round(ratio * 1000) / 10;
  if (v === 0) return "0%";
  return `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
}

/** Time left until a moment, as a countdown for buttons: "10분 후", "D-3". */
export function waitText(at: number, now: number): string {
  const left = at - now;
  if (left <= 0) return "지금";
  if (left < 60) return `${left}초 후`;
  if (left < 3600) return `${Math.ceil(left / 60)}분 후`;
  if (left < 86_400) return `${Math.ceil(left / 3600)}시간 후`;
  return `D-${Math.ceil(left / 86_400)}`;
}

/** Date with the year, for far-off dates such as maturity: "2046. 12. 8." */
export function fullDay(unixSeconds: number): string {
  if (!unixSeconds) return "-";
  return new Date(unixSeconds * 1000).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric", day: "numeric" });
}

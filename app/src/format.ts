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

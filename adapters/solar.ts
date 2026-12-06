// Rooftop solar adapter.
//
// The reporter sends metered generation. The verifier does not trust the meter:
// it computes how much a plant of that size should have produced from an
// independent source, hourly solar irradiance at the site, and attests that value.
// The program then compares the two.

export type SolarSite = {
  latitude: number;
  longitude: number;
  capacityKw: number;
  /** Share of the panel rating that reaches the meter after losses. */
  performanceRatio: number;
  /** Contract price per kWh, in payout token base units. */
  pricePerKwh: number;
};

export type HourlyIrradiance = { time: string; wattsPerM2: number };

/**
 * Hourly global horizontal irradiance for one local day, from Open-Meteo.
 * The API needs no key and allows browser requests, so the verifier's source
 * can be checked by anyone.
 */
export async function fetchIrradiance(site: SolarSite, day: string): Promise<HourlyIrradiance[]> {
  const params = new URLSearchParams({
    latitude: String(site.latitude),
    longitude: String(site.longitude),
    start_date: day,
    end_date: day,
    hourly: "shortwave_radiation",
    timezone: "Asia/Seoul",
  });
  const url = `https://api.open-meteo.com/v1/forecast?${params}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`irradiance request failed: ${res.status}`);
  const body = await res.json();
  const times: string[] = body?.hourly?.time ?? [];
  const values: (number | null)[] = body?.hourly?.shortwave_radiation ?? [];
  return times.map((time, i) => ({ time, wattsPerM2: values[i] ?? 0 }));
}

export function irradianceUrl(site: SolarSite, day: string): string {
  const params = new URLSearchParams({
    latitude: String(site.latitude),
    longitude: String(site.longitude),
    start_date: day,
    end_date: day,
    hourly: "shortwave_radiation",
    timezone: "Asia/Seoul",
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

/**
 * Expected generation in Wh.
 * Panels are rated at 1000 W/m2, so one hour at G W/m2 yields
 * capacity x (G / 1000) x performance ratio.
 */
export function expectedWh(site: SolarSite, hours: HourlyIrradiance[]): number {
  const kwh = hours.reduce(
    (sum, h) => sum + site.capacityKw * (h.wattsPerM2 / 1000) * site.performanceRatio,
    0,
  );
  return Math.round(kwh * 1000);
}

/** Revenue for a metered amount, in payout token base units. */
export function revenueFor(site: SolarSite, meteredWh: number): number {
  return Math.round((meteredWh / 1000) * site.pricePerKwh);
}

/** Local day [start, end) as unix seconds, for Asia/Seoul. */
export function dayBounds(day: string): { start: number; end: number } {
  const start = Math.floor(new Date(`${day}T00:00:00+09:00`).getTime() / 1000);
  return { start, end: start + 86_400 };
}

/** Default site for demo assets that have no dataset of their own. */
export const defaultSite: SolarSite = {
  latitude: 35.1,
  longitude: 128.85,
  capacityKw: 300,
  performanceRatio: 0.8,
  pricePerKwh: 160,
};

/** Calendar day in Asia/Seoul for a unix time. */
export function dayOf(unixSeconds: number): string {
  return new Date((unixSeconds + 9 * 3600) * 1000).toISOString().slice(0, 10);
}

export function nextDay(day: string): string {
  return dayOf(dayBounds(day).start + 86_400 + 60);
}

/**
 * Simulated meter readings for one day: what the plant would have produced
 * from that day's irradiance, times a factor. A factor near 1 is an honest
 * meter; a factor well above 1 is an inflated report.
 */
export function simulateMeter(site: SolarSite, hours: HourlyIrradiance[], factor: number) {
  const hourly = hours.map((h) => ({
    time: h.time,
    meterWh: Math.round(site.capacityKw * h.wattsPerM2 * site.performanceRatio * factor),
  }));
  const totalWh = hourly.reduce((sum, h) => sum + h.meterWh, 0);
  return { hourly, totalWh };
}

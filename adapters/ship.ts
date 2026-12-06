// Ship energy-saving device adapter.
//
// The device is paid for by what it saves. For each voyage leg the reporter
// sends the fuel actually burned. Savings are measured against a baseline:
// what the same ship would have burned on that leg without the device.
// The verifier recomputes the baseline burn from the distance and speed of the
// leg (which can be taken from position records) and attests the expected saving.

export type ShipProfile = {
  /** Baseline fuel burn in kg per nautical mile at the reference speed, before the retrofit. */
  baselineKgPerNm: number;
  referenceSpeedKnots: number;
  /** Savings rate the device was contracted to deliver, used by the verifier. */
  contractedSavingRate: number;
  /** Fuel price per tonne, in payout token base units. */
  fuelPricePerTonne: number;
  /** Carbon cost avoided per tonne of fuel not burned, in payout token base units. */
  carbonCostPerTonneFuel: number;
};

export type VoyageLeg = {
  id: string;
  from: string;
  to: string;
  departure: string;
  arrival: string;
  distanceNm: number;
  averageSpeedKnots: number;
  /** Fuel burned on the leg according to the ship's own report, in kg. */
  reportedFuelKg: number;
};

/**
 * Baseline burn for a leg. Burn per mile rises roughly with the square of speed,
 * so the reference figure is scaled by (speed / reference speed) squared.
 */
export function baselineFuelKg(profile: ShipProfile, leg: VoyageLeg): number {
  const speedFactor = (leg.averageSpeedKnots / profile.referenceSpeedKnots) ** 2;
  return Math.round(profile.baselineKgPerNm * leg.distanceNm * speedFactor);
}

/** Saving claimed by the reporter: baseline minus what was actually burned, in kg. */
export function reportedSavingKg(profile: ShipProfile, leg: VoyageLeg): number {
  return Math.max(0, baselineFuelKg(profile, leg) - leg.reportedFuelKg);
}

/** Saving the verifier expects from the contracted rate, in kg. */
export function expectedSavingKg(profile: ShipProfile, leg: VoyageLeg): number {
  return Math.round(baselineFuelKg(profile, leg) * profile.contractedSavingRate);
}

/** Value of a saving: fuel not bought plus carbon cost not paid. */
export function savingValue(profile: ShipProfile, savingKg: number): number {
  const tonnes = savingKg / 1000;
  return Math.round(tonnes * (profile.fuelPricePerTonne + profile.carbonCostPerTonneFuel));
}

export function legBounds(leg: VoyageLeg): { start: number; end: number } {
  return {
    start: Math.floor(new Date(leg.departure).getTime() / 1000),
    end: Math.floor(new Date(leg.arrival).getTime() / 1000),
  };
}

/** Default profile for demo assets that have no dataset of their own. */
export const defaultProfile: ShipProfile = {
  baselineKgPerNm: 95,
  referenceSpeedKnots: 12,
  contractedSavingRate: 0.08,
  fuelPricePerTonne: 800_000,
  carbonCostPerTonneFuel: 180_000,
};

const demoRoute: [string, string, number][] = [
  ["부산", "싱가포르", 2_500],
  ["싱가포르", "콜롬보", 1_570],
  ["콜롬보", "수에즈", 3_400],
  ["수에즈", "로테르담", 3_300],
  ["로테르담", "알헤시라스", 1_350],
  ["알헤시라스", "수에즈", 1_950],
  ["수에즈", "싱가포르", 5_000],
  ["싱가포르", "부산", 2_500],
];

/**
 * Simulated voyage leg number `index`, starting at `departure`. The distance
 * and speed depend only on the index, so the verifier can rebuild them.
 * `savingRate` is what the ship claims to have saved against the baseline.
 */
export function simulateLeg(
  profile: ShipProfile,
  index: number,
  departure: number,
  savingRate: number,
): VoyageLeg {
  const [from, to, distanceNm] = demoRoute[index % demoRoute.length];
  const speed = 11.4 + ((index * 37) % 12) / 10;
  const hours = distanceNm / speed;
  const leg: VoyageLeg = {
    id: `sim-${index}`,
    from,
    to,
    departure: new Date(departure * 1000).toISOString(),
    arrival: new Date((departure + Math.round(hours * 3600)) * 1000).toISOString(),
    distanceNm,
    averageSpeedKnots: Number(speed.toFixed(2)),
    reportedFuelKg: 0,
  };
  leg.reportedFuelKg = Math.round(baselineFuelKg(profile, leg) * (1 - savingRate));
  return leg;
}

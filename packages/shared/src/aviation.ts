// Aviation: fictional in-game fares and schedules (not real airline prices or live flight data). Port
// Harcourt's airport is part of the playable city; other airports are compact arrival-hall scenes.

/** The fictional in-game airline (no real airline, no booking partnership). */
export const AIRLINE = { name: "PH Live Air", code: "PL" } as const;

export const AIRPORTS = [
  { code: "PHC", city: "Port Harcourt", name: "Port Harcourt International Airport (in-game)", inCity: true },
  { code: "ABV", city: "Abuja", name: "Abuja — arrivals hall (destination scene)", inCity: false },
  { code: "LOS", city: "Lagos", name: "Lagos — arrivals hall (destination scene)", inCity: false },
] as const;
/** What each destination is today (shown before booking so nobody expects a full city). */
export const DESTINATION_NOTE: Record<string, string> = {
  PHC: "Full city: you land at the airport and walk out into Port Harcourt.",
  ABV: "Arrival scene only: Abuja's arrivals hall. The city itself isn't built yet; fly back from there.",
  LOS: "Arrival scene only: Lagos' arrivals hall. The city itself isn't built yet; fly back from there.",
};
export type AirportCode = (typeof AIRPORTS)[number]["code"];

export interface FlightRoute {
  id: string;
  from: AirportCode;
  to: AirportCode;
  /** Economy base fare, game naira. */
  fare: number;
  /** Real-world minutes shown on the ticket; the in-game journey is compressed. */
  minutes: number;
  /** In-game journey length in milliseconds. */
  journeyMs: number;
}

export const ROUTES: readonly FlightRoute[] = [
  { id: "PHC-ABV", from: "PHC", to: "ABV", fare: 18_000, minutes: 70, journeyMs: 66_000 },
  { id: "ABV-PHC", from: "ABV", to: "PHC", fare: 18_000, minutes: 70, journeyMs: 66_000 },
  { id: "PHC-LOS", from: "PHC", to: "LOS", fare: 16_000, minutes: 60, journeyMs: 60_000 },
  { id: "LOS-PHC", from: "LOS", to: "PHC", fare: 16_000, minutes: 60, journeyMs: 60_000 },
];

export const CABINS = [
  { id: "economy", name: "Economy", multiplier: 1, perks: "Seat and a drink." },
  { id: "premium", name: "Premium Economy", multiplier: 1.6, perks: "Extra legroom, priority boarding." },
  { id: "business", name: "Business", multiplier: 2.8, perks: "Lounge access, flat seat." },
  { id: "first", name: "First Class", multiplier: 4.5, perks: "Private suite, chauffeur at arrival." },
] as const;
export type CabinId = (typeof CABINS)[number]["id"];
export const CABIN_IDS = CABINS.map((c) => c.id) as unknown as readonly [CabinId, ...CabinId[]];

/** Baggage insurance: 8% of the fare. If your bag is delayed (a seeded 1-in-5 chance) you get 3× back. */
export const INSURANCE_RATE = 0.08;
export const INSURANCE_PAYOUT = 3;
export const DELAY_CHANCE = 0.2;

export function flightPrice(route: FlightRoute, cabin: CabinId, insurance: boolean) {
  const fare = Math.round((route.fare * CABINS.find((c) => c.id === cabin)!.multiplier) / 100) * 100;
  const insuranceFee = insurance ? Math.round((fare * INSURANCE_RATE) / 50) * 50 : 0;
  return { fare, insuranceFee, total: fare + insuranceFee };
}

/** Departures every 15 minutes; the next four are bookable. Boarding closes 20 minutes after. */
export const SLOT_MS = 15 * 60_000;
export const BOARDING_GRACE_MS = 20 * 60_000;
export function nextDepartures(now: number, count = 4): number[] {
  const first = Math.ceil(now / SLOT_MS) * SLOT_MS;
  return Array.from({ length: count }, (_, i) => first + i * SLOT_MS);
}

/** Deterministic delay roll from the booking id (so retries and reloads agree). */
export function bagDelayed(bookingId: string): boolean {
  let h = 2166136261;
  for (let i = 0; i < bookingId.length; i++) h = Math.imul(h ^ bookingId.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000 < DELAY_CHANCE;
}

export const JET_MODELS = [
  { id: "kestrel", name: "Kestrel L4", class: "Light jet", price: 2_500_000, seats: 6, color: "#f8fafc" },
  { id: "heron", name: "Heron M7", class: "Midsize jet", price: 6_000_000, seats: 9, color: "#e2e8f0" },
  { id: "albatross", name: "Albatross H9", class: "Heavy jet", price: 15_000_000, seats: 14, color: "#cbd5e1" },
] as const;
export type JetModelId = (typeof JET_MODELS)[number]["id"];
export const JET_MODEL_IDS = JET_MODELS.map((j) => j.id) as unknown as readonly [JetModelId, ...JetModelId[]];

/** Handling and fuel per private trip. */
export const JET_TRIP_FEE = 25_000;

/** VIP helicopter: base + per city-km between helipads; journey compressed. */
export const CHOPPER = { base: 20_000, perKm: 4_000, speed: 30 };

const FLIGHT_BASE: Record<string, number> = { "PHC-ABV": 200, "ABV-PHC": 201, "PHC-LOS": 300, "LOS-PHC": 301 };
/** Fictional flight number for a route's departure slot, e.g. "PL 312" (same for everyone, every time). */
export function flightNumber(routeId: string, departsAt: number): string {
  const slot = Math.floor(departsAt / SLOT_MS) % 48;
  return `${AIRLINE.code} ${(FLIGHT_BASE[routeId] ?? 900) + slot * 2}`;
}
/** Short booking reference from the booking id (not guessable from anything else). */
export const bookingReference = (bookingId: string) => `PL-${bookingId.replace(/-/g, "").slice(0, 6).toUpperCase()}`;

/** A readable fare breakdown: base (economy) fare, cabin multiplier, insurance, total. No hidden modifiers. */
export function fareBreakdown(route: FlightRoute, cabin: CabinId, insurance: boolean) {
  const c = CABINS.find((x) => x.id === cabin)!;
  const p = flightPrice(route, cabin, insurance);
  return { base: route.fare, cabin: c.name, multiplier: c.multiplier, cabinFare: p.fare, insurance: p.insuranceFee, total: p.total };
}

/**
 * The flight timeline as a pure function of the trip fraction (server time): what the cinematic shows and
 * where. "city" stages play over Port Harcourt's real runway; "sky" stages in the cruise scene (which also
 * shows a generic runway for Lagos/Abuja ends). Skipping or reloading just jumps to the same fraction.
 */
export type FlightStage = "boarding" | "taxi" | "takeoff" | "climb" | "cruise" | "descent" | "approach" | "touchdown" | "rollout" | "taxiIn";
export function flightStage(f: number, from: string, to: string): { stage: FlightStage; f: number; where: "city" | "sky" } {
  const seg = (stage: FlightStage, a: number, b: number, where: "city" | "sky") => (f >= a && f < b ? { stage, f: (f - a) / (b - a), where } : null);
  const fromCity = from === "PHC";
  const toCity = to === "PHC";
  return (
    seg("boarding", 0, 0.06, fromCity ? "city" : "sky") ??
    seg("taxi", 0.06, 0.16, fromCity ? "city" : "sky") ??
    seg("takeoff", 0.16, 0.26, fromCity ? "city" : "sky") ??
    seg("climb", 0.26, 0.36, "sky") ??
    seg("cruise", 0.36, 0.64, "sky") ??
    seg("descent", 0.64, 0.74, "sky") ??
    seg("approach", 0.74, 0.86, toCity ? "city" : "sky") ??
    seg("touchdown", 0.86, 0.9, toCity ? "city" : "sky") ??
    seg("rollout", 0.9, 0.95, toCity ? "city" : "sky") ?? { stage: "taxiIn", f: Math.min(1, (f - 0.95) / 0.05), where: toCity ? "city" : "sky" }
  );
}

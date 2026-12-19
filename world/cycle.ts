import { hash } from "./land";
import { day } from "./species";

// Pure functions of the clock. The server, the viewer and the docs all read these same rules,
// so what the world says and what the sky shows cannot disagree.

export const parts = [
  { name: "Dawn", start: 5 * 3600 },
  { name: "Morning", start: 7 * 3600 },
  { name: "Midday", start: 11 * 3600 },
  { name: "Afternoon", start: 14 * 3600 },
  { name: "Dusk", start: 17 * 3600 },
  { name: "Night", start: 19.5 * 3600 },
] as const;
export type Part = (typeof parts)[number]["name"];

/** Day part for a clock in seconds (origin + world time). */
export function part(t: number): Part {
  const s = ((t % day) + day) % day;
  let name: Part = "Night";
  for (const p of parts) if (s >= p.start) name = p.name;
  return name;
}

// The sun's own hours, kept all year: when the forest stirs, when the light goes, when stars show.
export const sun = {
  stir: 5.25,
  sunrise: 5.6,
  lamps: 18.4,
  stars: 20,
  settle: 20,
  sunset: 20.2,
} as const;

// The moon keeps the real moon's month, counted from a recorded new moon (2000-01-06T18:14Z).
const newMoon = 947182440;
export const synodic = 29.530588853 * day;
export const moonNames = [
  "New moon",
  "Waxing crescent",
  "First quarter",
  "Waxing gibbous",
  "Full moon",
  "Waning gibbous",
  "Last quarter",
  "Waning crescent",
] as const;
export function moon(t: number) {
  const phase = ((((t - newMoon) % synodic) + synodic) % synodic) / synodic;
  const illumination = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  const index = Math.floor((((phase + 0.0625) % 1) * 8) % 8);
  return { phase, illumination, index, name: moonNames[index] };
}

// High water every 12 h 25 min. Each world has its own offset from its seed, and the range
// follows the moon: biggest at new and full, six tenths as big at the half moons.
export const tidePeriod = 12 * 3600 + 25 * 60;
export type TideDirection = "high" | "low" | "coming in" | "going out";
export function tide(t: number, seed: string) {
  const offset = hash(seed, "tide") * tidePeriod;
  const phase = ((((t + offset) % tidePeriod) + tidePeriod) % tidePeriod) / tidePeriod;
  const m = moon(t);
  const factor = 0.6 + 0.4 * Math.abs(Math.cos(2 * Math.PI * m.phase));
  const c = Math.cos(2 * Math.PI * phase),
    s = Math.sin(2 * Math.PI * phase);
  const height = 0.4 * factor * c; // metres above mean water
  const direction: TideDirection =
    c > 0.82 ? "high" : c < -0.82 ? "low" : s < 0 ? "coming in" : "going out";
  return { phase, height, factor, direction, pools: height < -0.24 };
}

// Four short sleeps a day for the fox: half an hour each, the same hours every day.
export const sleeps = [
  [5.5, 6],
  [11.5, 12],
  [17.5, 18],
  [23.5, 24],
] as const;
export type SleepWindow = { index: number; end: number; left: number };
/** If the clock is inside one of the four sleep windows, when it ends (world clock seconds). */
export function sleepTime(t: number): SleepWindow | null {
  const s = ((t % day) + day) % day;
  for (let i = 0; i < sleeps.length; i++) {
    const [a, b] = sleeps[i];
    if (s >= a * 3600 && s < b * 3600)
      return { index: i, end: t + (b * 3600 - s), left: b * 3600 - s };
  }
  return null;
}

import { hash } from "./land";
import { day, seasonDays, seasonDuration, seasons, year } from "./species";

// Pure functions of the clock. The server, the viewer and the docs all read these same rules,
// so what the world says and what the sky shows cannot disagree.
// 1 ECOVARA day = 600 real seconds (10 real min: 5 min day 06:00-18:00, 5 min night 18:00-06:00).
// 1 ECOVARA season = 24 days = 4 real hours; 1 year = 4 seasons = 96 days.

export const HOUR = day / 24;
export const DAY_SECONDS = 86400;

/** Current hour on the island clock [0, 24) where 06:00..18:00 is daytime (5 real min). */
export function worldHour(t: number): number {
  return ((((t % day) + day) % day) / day) * 24;
}

/** Standard 24h clock seconds [0, 86400) mapped from the 10-minute ECOVARA day. */
export function worldClockSeconds(t: number): number {
  return Math.floor(((((t % day) + day) % day) / day) * DAY_SECONDS) % DAY_SECONDS;
}

/** Seasonal calendar summary: daily date 1..24 resets cleanly each 4-hour season. */
export function calendarDate(origin: number, time: number, dayBase = origin) {
  const clock = origin + time;
  const hour = worldHour(clock);
  const season = (((Math.floor(clock / seasonDuration) % 4) + 4) % 4);
  const seasonElapsed = ((clock % seasonDuration) + seasonDuration) % seasonDuration;
  const seasonDay = Math.floor(seasonElapsed / day) + 1;
  const totalDay = Math.max(1, Math.floor(clock / day) - Math.floor(dayBase / day) + 1);
  const yearNum = Math.floor(Math.max(0, totalDay - 1) / (4 * seasonDays)) + 1;
  const seasonNextIn = seasonDuration - seasonElapsed;
  return {
    clock,
    hour,
    season,
    seasonName: seasons[season] ?? seasons[0],
    seasonDay,
    seasonDays,
    totalDay,
    yearNum,
    seasonNextIn,
    isDaylight: hour >= 6 && hour < 18,
  };
}

export const parts = [
  { name: "Dawn", start: 5 * HOUR },
  { name: "Morning", start: 7 * HOUR },
  { name: "Midday", start: 11 * HOUR },
  { name: "Afternoon", start: 14 * HOUR },
  { name: "Dusk", start: 17 * HOUR },
  { name: "Night", start: 19.5 * HOUR },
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

// The moon keeps its month across ~29.5 ECOVARA days (~1.2 seasons).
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

// High water every 12.42 ECOVARA hours (~5m10s real time, two tides per 10-min day).
export const tidePeriod = Math.round((12 + 25 / 60) * HOUR);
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

// Four sleeps a day for the fox: Dawn, Midday, Dusk, and Midnight windows scaled cleanly to 10-min days.
export const sleeps = [
  [5.0, 6.0],
  [11.25, 12.0],
  [17.25, 18.0],
  [23.0, 24.0],
] as const;
export type SleepWindow = { index: number; end: number; left: number };
/** If the clock is inside one of the four sleep windows, when it ends (real seconds left). */
export function sleepTime(t: number): SleepWindow | null {
  const s = ((t % day) + day) % day;
  for (let i = 0; i < sleeps.length; i++) {
    const [a, b] = sleeps[i];
    if (s >= a * HOUR && s < b * HOUR) {
      const left = Math.max(1, Math.round(b * HOUR - s));
      return { index: i, end: t + left, left };
    }
  }
  return null;
}

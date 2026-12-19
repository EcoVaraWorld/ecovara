import { clamp } from "./land";
import { part } from "./cycle";

// Five needs per animal, mood and energy words. Nothing here is stored: all of it is worked
// out from the animal's live values so the server, the viewer and the diary agree.

export const needNames = [
  "Belly",
  "Rest",
  "Social",
  "Curiosity",
  "Comfort",
] as const;
export type Need = (typeof needNames)[number];
export type Needful = {
  food: number;
  energy: number;
  social: number;
  wonder: number;
  comfort: number;
};
export function needValue(a: Needful, n: Need) {
  switch (n) {
    case "Belly":
      return a.food;
    case "Rest":
      return a.energy;
    case "Social":
      return a.social;
    case "Curiosity":
      return a.wonder;
    case "Comfort":
      return a.comfort;
  }
}
// How hard a shortfall pulls mood down. Empty belly and empty social weigh the most.
export const moodWeights: Record<Need, number> = {
  Belly: 0.42,
  Rest: 0.28,
  Social: 0.4,
  Curiosity: 0.24,
  Comfort: 0.26,
};
/** Mood on a −1..1 scale; all needs met sits high at 0.6. */
export function moodValue(a: Needful) {
  let m = 0.6;
  for (const n of needNames) {
    const v = clamp(needValue(a, n), 0, 100);
    if (v < 50) {
      const d = (50 - v) / 50;
      m -= moodWeights[n] * d * (0.5 + 0.5 * d);
    }
  }
  return clamp(m, -1, 1);
}
export function moodWord(v: number) {
  return v >= 0.55
    ? "Delighted"
    : v >= 0.3
      ? "Cheerful"
      : v >= 0.08
        ? "Content"
        : v >= -0.12
          ? "A bit flat"
          : v >= -0.32
            ? "Glum"
            : "Miserable";
}
export function energyWord(v: number, t: number) {
  const p = part(t),
    nudge = p === "Dusk" || p === "Night" || p === "Dawn" ? 6 : p === "Midday" ? -5 : 0,
    e = v + nudge;
  return e >= 85
    ? "Full of beans"
    : e >= 65
      ? "Lively"
      : e >= 45
        ? "Steady"
        : e >= 25
          ? "Tired"
          : "Worn out";
}

import type { Mode } from "./land";
/** 1 ECOVARA day = 10 real minutes (5m daylight + 5m night). */
export const day = 600,
  seasonDays = 24,
  seasonDuration = seasonDays * day,
  /** 1 ECOVARA year = 4 seasons = 96 ECOVARA days (16 real hours). */
  year = 4 * seasonDuration;
export type Diet = "hunter" | "grazer" | "forager" | "insects" | "fisher";
/** Ground food a species eats; live prey is handled by canHunt. */
export type FoodType = "fruit" | "grass" | "bamboo" | "insects" | "carrion";
function species(
  count: number,
  size: number,
  color: string,
  diet: Diet,
  eats: FoodType[],
  mode: Mode,
  awake: "dawn" | "day" | "night",
  life: number,
  social = false,
) {
  return { count, size, color, diet, eats, mode, awake, life, social };
}
export const kinds = {
  Fox: species(5, 1, "#da6524", "forager", ["fruit", "insects", "carrion"], "land", "dawn", 6),
  Tiger: species(2, 2.1, "#ef9034", "hunter", ["carrion"], "land", "night", 14),
  Leopard: species(2, 1.68, "#eba848", "hunter", ["carrion"], "land", "night", 13),
  Elephant: species(7, 3.6, "#7c8787", "grazer", ["grass", "bamboo", "fruit"], "land", "day", 62, true),
  Deer: species(19, 1.52, "#c08349", "grazer", ["grass", "bamboo", "fruit"], "land", "dawn", 12, true),
  Buffalo: species(7, 2, "#504846", "grazer", ["grass"], "land", "day", 19, true),
  Boar: species(6, 1.26, "#624336", "forager", ["fruit", "insects", "carrion", "bamboo"], "land", "night", 10, true),
  Squirrel: species(13, 0.39, "#a56a3a", "forager", ["fruit", "insects"], "land", "day", 5),
  Hare: species(14, 0.55, "#ae8662", "grazer", ["grass"], "land", "dawn", 5),
  Mongoose: species(5, 0.57, "#907459", "forager", ["insects", "fruit", "carrion"], "land", "day", 7),
  Porcupine: species(4, 0.7, "#52493b", "forager", ["fruit", "grass", "bamboo"], "land", "night", 7),
  Civet: species(4, 0.7, "#877965", "forager", ["fruit", "insects"], "land", "night", 8),
  Macaque: species(8, 0.87, "#99654a", "forager", ["fruit", "insects", "bamboo"], "land", "day", 21, true),
  Langur: species(7, 1.05, "#a29c89", "forager", ["bamboo", "fruit"], "land", "day", 19, true),
  Snake: species(6, 0.64, "#799843", "hunter", ["carrion"], "land", "night", 10),
  Crocodile: species(3, 1.94, "#566538", "hunter", ["carrion"], "both", "day", 50),
  Otter: species(5, 0.72, "#6a4930", "fisher", ["insects"], "both", "day", 11, true),
  Turtle: species(6, 0.51, "#628049", "grazer", ["grass"], "both", "day", 46),
  Frog: species(13, 0.27, "#79b743", "insects", ["insects"], "both", "night", 4),
  Fish: species(24, 0.42, "#ee9753", "insects", ["insects"], "water", "day", 3, true),
  Peafowl: species(5, 1, "#127b8a", "forager", ["fruit", "insects", "grass"], "air", "day", 14),
  Hornbill: species(6, 0.83, "#242b37", "forager", ["fruit", "insects"], "air", "day", 24),
  Kingfisher: species(5, 0.41, "#1689bb", "fisher", ["insects"], "air", "day", 6),
  Owl: species(4, 0.59, "#987554", "hunter", ["carrion"], "air", "night", 10),
  Eagle: species(3, 0.93, "#6f432b", "hunter", ["carrion"], "air", "day", 19),
  Egret: species(6, 0.84, "#faf8df", "fisher", ["insects"], "air", "day", 11),
};
export type Kind = keyof typeof kinds;
export const names = Object.keys(kinds) as Kind[];
export const arboreal = (k: Kind) =>
  ["Squirrel", "Macaque", "Langur"].includes(k);
export const canHunt = (k: Kind, b: Kind) => {
  if (k === b) return false;
  if (k === "Fox" || k === "Civet")
    return ["Squirrel", "Frog", "Hare"].includes(b);
  if (k === "Mongoose") return b === "Snake" || b === "Frog";
  if (kinds[k].diet === "fisher") return b === "Fish" || b === "Frog";
  return (
    kinds[k].diet === "hunter" &&
    kinds[b].size < kinds[k].size * 0.87 &&
    kinds[b].size > kinds[k].size * 0.19 &&
    b !== "Turtle"
  );
};
export const seasons = [
  "Summer",
  "Rainy",
  "Autumn",
  "Winter",
];
export const weatherNames = [
  "Clear",
  "Breezy",
  "Mist",
  "Rain",
  "Storm",
  "Heat",
];
export type Action =
  | "Watching"
  | "Exploring"
  | "Grazing"
  | "Foraging"
  | "Drinking"
  | "Sleeping"
  | "Resting"
  | "Hunting"
  | "Fleeing"
  | "Sheltering"
  | "Following"
  | "Caching"
  | "Retrieving"
  | "Calling"
  | "Patrolling"
  | "Bathing"
  | "Swimming"
  | "Climbing"
  | "Grooming"
  | "Nursing"
  | "Singing"
  | "Flying"
  | "Basking"
  | "Fishing"
  | "Eating";
export const lines: Record<Action, string[]> = {
  Watching: [
    "A little rustle beyond the leaves.",
    "The air is full of small sounds.",
    "Something moved in the shade.",
  ],
  Exploring: [
    "I wonder what lies beyond that bend.",
    "A little farther, then I’ll turn back.",
  ],
  Grazing: ["These young shoots are sweet.", "There’s more grass here."],
  Foraging: ["I can smell something ripe.", "There must be food close by."],
  Drinking: ["The water feels cool.", "Just a few sips."],
  Sleeping: [],
  Resting: ["I could stay here a while.", "My eyes feel heavy."],
  Hunting: ["Softly. Just a little closer.", "I can hear it moving."],
  Fleeing: ["Too close!", "I need cover."],
  Sheltering: ["It feels safer here.", "I’ll wait for the wind to pass."],
  Following: ["I’ll keep close.", "There you are."],
  Caching: ["I’ll remember this spot."],
  Retrieving: ["I left something here."],
  Calling: ["Everyone needs to hear this."],
  Patrolling: ["I know this path."],
  Bathing: ["The mud is cool today."],
  Swimming: ["The current is gentle here."],
  Climbing: ["I can see farther from up here."],
  Grooming: ["Hold still, just a moment."],
  Nursing: ["Stay close to me."],
  Singing: ["The morning is here."],
  Flying: ["Up above the trees!"],
  Basking: ["A warm patch of sunlight."],
  Fishing: ["A flash beneath the water."],
  Eating: ["Still warm.", "Fresh meat after the chase."],
};

export type ThoughtContext = {
  action: Action;
  kind: string;
  place: string;
  weather: string;
  part: string;
  food: number;
  water: number;
  energy: number;
  neighbor?: string;
  roll: number;
};

const ACTION_SENSES: Partial<Record<Action, string[]>> = {
  Foraging: [
    "Fresh shoots near",
    "Turning damp leaves around",
    "Hunting sweet roots beside",
    "Checking fallen fruit under",
  ],
  Drinking: [
    "Cool water lapping near",
    "Ripples clearing along",
    "Drinking deep beside",
  ],
  Resting: [
    "Moss softens the ground at",
    "Catching a quiet breath by",
    "Warming stiff paws at",
  ],
  Sleeping: [
    "Curled tight in the hush of",
    "Eyes heavy beneath",
  ],
  Patrolling: [
    "Following a fresh scent toward",
    "Picking a soft path by",
    "Stepping lightly past",
  ],
  Grazing: [
    "Cropping tender blades around",
    "Nibbling dew-wet shoots at",
  ],
  Swimming: [
    "Cutting quiet ripples across",
    "Gliding with the current near",
  ],
  Flying: [
    "Banking above the canopy at",
    "Skimming the treetops near",
  ],
  Exploring: [
    "New tracks cutting across",
    "Listening closely along",
    "Reading the ground around",
    "Following old bark marks near",
  ],
  Following: [
    "Chasing drifting leaves through",
    "Keeping close behind family near",
  ],
  Watching: [
    "Branches stirring above",
    "Watching the canopy shift over",
    "Counting wingbeats past",
  ],
  Hunting: [
    "Low to the ferns around",
    "Ears pinned for rustling near",
    "Tracking warm prints past",
  ],
  Calling: [
    "Sending a clear note across",
    "Listening for an answer past",
  ],
  Retrieving: [
    "Digging up a saved bite near",
    "Remembering the mossy cache at",
  ],
  Fleeing: [
    "Dashing out from",
    "Putting thorny cover beyond",
  ],
  Nursing: [
    "Keeping the young warm at",
    "Close watch over the den at",
  ],
  Grooming: [
    "Combing burrs out near",
    "Smoothing salt and dust off by",
  ],
  Caching: [
    "Tucking away a bite under",
    "Pressing moss over the stash at",
  ],
  Basking: [
    "Soaking up warmth across",
    "Stretched out flat beside",
  ],
  Sheltering: [
    "Keeping dry beneath",
    "Listening to the drip past",
  ],
  Bathing: [
    "Splashing cool shallows around",
    "Shaking bright droplets off at",
  ],
  Climbing: [
    "Clinging high on rough bark at",
    "Gazing out from high limbs at",
  ],
  Singing: [
    "Letting a bright song carry at",
    "Greeting the canopy choir around",
  ],
  Fishing: [
    "Still as a reed beside",
    "Waiting for silver fins at",
  ],
  Eating: [
    "Feeding over the fresh catch near",
    "Tearing a warm meal beside",
    "Quiet after the chase at",
  ],
};

function pickSub(list: readonly string[], seed: number): string {
  if (!list.length) return "";
  return list[Math.floor(Math.abs(seed) * list.length) % list.length];
}

export function composeThought(ctx: ThoughtContext): string {
  const pool = lines[ctx.action];
  const r1 = ctx.roll;
  const r2 = (ctx.roll * 7.13) % 1;
  const r3 = (ctx.roll * 13.37) % 1;

  if (ctx.food < 22 && (ctx.action === "Foraging" || ctx.action === "Hunting" || ctx.action === "Grazing")) {
    const hungerLines = [
      `Stomach growling in ${ctx.place}.`,
      `Need a real meal near ${ctx.place}.`,
      `Slim pickings around ${ctx.place} today.`,
    ];
    if (r1 < 0.45) return pickSub(hungerLines, r2);
  }

  if (ctx.water < 24 && ctx.action !== "Drinking") {
    const thirstLines = [
      `Throat dry under the ${ctx.part.toLowerCase()} air.`,
      `Time to find cool water soon.`,
    ];
    if (r1 < 0.3) return pickSub(thirstLines, r2);
  }

  if (ctx.neighbor && r1 < 0.24) {
    const neighborLines = [
      `${ctx.neighbor} is close by at ${ctx.place}.`,
      `Sharing ${ctx.place} with ${ctx.neighbor}.`,
      `Keeping an eye on ${ctx.neighbor} here.`,
    ];
    return pickSub(neighborLines, r2);
  }

  const senses =
    ctx.kind === "Fish" && ctx.action === "Following"
      ? ["Gliding alongside the school near", "Cutting quiet ripples past"]
      : ACTION_SENSES[ctx.action];
  if (senses && senses.length && r1 > 0.28) {
    const stem = pickSub(senses, r2);
    const w = ctx.weather.toLowerCase();
    const wx = w === "breezy" ? "breeze" : w;
    const p = ctx.part.toLowerCase();
    if (r3 < 0.42 && wx !== "clear") {
      return `${stem} ${ctx.place} in the ${wx}.`;
    }
    if (r3 < 0.72) {
      return `${stem} ${ctx.place} this ${p}.`;
    }
    return `${stem} ${ctx.place}.`;
  }

  if (pool && pool.length) return pickSub(pool, r2);
  return `Quiet moment at ${ctx.place}.`;
}


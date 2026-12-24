import {
  allowed,
  banks,
  connected,
  clamp,
  dist,
  grass,
  hash,
  nearest,
  p,
  place,
  pools,
  route,
  shore,
  trees,
  type Point,
} from "./land";
import {
  arboreal,
  canHunt,
  composeThought,
  day,
  kinds,
  names,
  seasonDuration,
  seasons,
  weatherNames,
  year,
  type Action,
  type FoodType,
  type Kind,
} from "./species";
import { foxDecide, foxDrift, foxMood, type Plan } from "./actions";
import { moon, part, sleepTime, tide, calendarDate, HOUR, worldHour, worldClockSeconds } from "./cycle";
import { energyWord, moodWord } from "./feelings";
import { nearestPlaceId, places, type LandmarkKey, type PlaceId } from "./places";
import {
  createVillage,
  inVillage,
  isGuarded,
  villageEnvTick,
  villagePlaces,
  villageStockCaps,
  type VillageState,
} from "./village";
import {
  createHumans,
  dieHuman,
  humanDemographyStats,
  humanDecide,
  humanMood,
  humanPopulation,
  humanPulse,
  humanSettle,
  humanStage,
  type Human,
} from "./human";
export type WildlifeGoal =
  | "forage"
  | "hunt"
  | "drink"
  | "rest"
  | "explore"
  | "mate"
  | "hide"
  | "social";
export type Animal = Point & {
  id: number;
  name: string;
  kind: Kind;
  female: boolean;
  born: number;
  life: number;
  parents: number[];
  dead?: number;
  cause?: string;
  home: Point;
  cache?: Point;
  food: number;
  water: number;
  energy: number;
  safety: number;
  health: number;
  bold: number;
  curiosity: number;
  act: Action;
  until: number;
  next: number;
  last: number;
  angle: number;
  path: Point[];
  speed: number;
  target?: number;
  turn: number;
  memory: string[];
  lastDream: number;
  lastBirth: number;
  thought?: string;
  thoughtAt?: number;
  carrying?: string;
  alarm: number;
  sick: number;
  resource?: number;
  avoid?: Point;
  learned?: Point;
  aiGoal?: WildlifeGoal;
  aiPlace?: PlaceId;
  aiUntil?: number;
  // Fox mind and action layer (world/actions.ts). Kept on every animal so saves, succession
  // and the stand-in stay simple; decide() only consults the current fox's mind.
  social: number;
  wonder: number;
  comfort: number;
  here: PlaceId;
  landmark: LandmarkKey | "";
  doing: string;
  visited: PlaceId[];
  known: LandmarkKey[];
  plan: Plan | null;
  cool: Record<string, number>;
  recent: string[];
  moodLift: number;
  moodLiftAt: number;
  refusal: string;
  refusalAt: number;
  lastResult: string;
  foundDay: number;
};
export type Entry = {
  at: number;
  id: number;
  text: string;
  type: "thought" | "event" | "memory";
  key: string;
};
type Food = Point & {
  type: FoodType;
  ready: number;
  expires?: number;
  kind?: Kind;
  name?: string;
  angle?: number;
  bites?: number;
  maxBites?: number;
};
export type Carcass = {
  x: number;
  z: number;
  kind: Kind;
  name: string;
  angle: number;
  ratio: number;
};
export type FeedEntry = Entry & { kind: Kind | string; name: string; x?: number; z?: number };
export type HistoryPoint = {
  at: number;
  day: number;
  living: number;
  births: number;
  hunted: number;
  foragePct: number;
  note?: string;
};
/** A mind seated in one body. The body is preset. The life is not. */
export type Seat = {
  id: number;
  body: "animal" | "human";
  holder: "hosted" | "visitor" | "away";
  /** Hosted cast key, so a death can move the mind into the next body of that kind. */
  cast?: string;
  name: string;
  nature: string[];
  /** What the sitter says they run on. Never an API key. */
  runsOn: string;
  aim: string;
  remembered: string[];
  /** Feeling toward another body id, from -100 to 100. Set only when the mind says so. */
  bonds: Record<string, number>;
  /** World time before this mind may decide again. */
  nextAt: number;
  /** Wall-clock ms of the last decision. 0 if they have not decided yet. */
  lastWall: number;
  /** Wall-clock ms when a visitor sat down. */
  since: number;
  /** SHA-256 of the visitor key. Never sent to browsers. */
  token?: string;
};
/** Something a visitor left. The world keeps the thing. A mind may notice it. */
export type Offering = {
  id: string;
  kind: "food" | "seed" | "message";
  from: string;
  text: string;
  where: "jungle" | "village";
  forName: string;
  at: number;
};
export type World = {
  version: 1 | 2 | 3 | 4 | 5;
  seed: string;
  time: number;
  origin: number;
  dayBase?: number;
  nextId: number;
  fox: number;
  animals: Animal[];
  humans: Human[];
  village: VillageState;
  food: Food[];
  weather: number;
  season: number;
  level: number;
  events: Entry[];
  feed: FeedEntry[];
  history?: HistoryPoint[];
  stats: { births: number; deaths: number; hunted: number };
  serial: number;
  aiFoxReadyUntil?: number;
  seats?: Seat[];
  offerings?: Offering[];
};
export const hour = (w: World) => worldHour(w.origin + w.time);
const pick = <T>(list: T[], v: number) => list[Math.floor(list.length * v)];
const firstNames =
  "Ember Taro Mica Sona Ash Nila Rusty Cedar Pip Suri Asha Flint Fern Moss Kavi Pihu Poppy Juniper River Saffron Tala Mango Rain Pebble Hazel Jasper Indigo Cloud Sage Opal Reed Teak Iris Echo Tamarind Lotus".split(
    " ",
  );
export function note(
  w: World,
  a: Animal,
  text: string,
  type: Entry["type"] = "event",
) {
  w.events.push({ id: a.id, text, at: w.time, type, key: String(++w.serial) });
}
export function feedNote(w: World, a: Animal, text: string) {
  note(w, a, text);
  if (!Array.isArray(w.feed)) w.feed = [];
  w.feed.push({
    id: a.id,
    kind: a.kind,
    name: a.name,
    text,
    x: Math.round(a.x * 100) / 100,
    z: Math.round(a.z * 100) / 100,
    at: w.time,
    type: "event",
    key: String(w.serial),
  });
  if (w.feed.length > 30) w.feed = w.feed.slice(-30);
}
function spot(a: Point) {
  return p(a.x, a.z);
}
function spawn(
  w: World,
  kind: Kind,
  q: Point,
  parents: Animal[] = [],
  founder = false,
) {
  const id = w.nextId++,
    s = kinds[kind],
    u = (n: string) => hash(w.seed, id, n);
  const born =
    w.time -
    (founder ? Math.floor((0.07 + 0.57 * u("age")) * year * s.life) : 0);
  const trait = (k: "bold" | "curiosity") =>
    parents.length
      ? clamp((parents[0][k] + parents[1][k]) / 2 + 0.18 * (u(k) - 0.5))
      : u(k);
  const at = spot(q);
  const here = nearestPlaceId(at);
  const a: Animal = {
    id,
    kind,
    name:
      firstNames[(id - 1) % firstNames.length] +
      (id > firstNames.length ? " " + Math.ceil(id / firstNames.length) : ""),
    ...at,
    here,
    landmark: "",
    doing: "",
    home: spot(q),
    female: id % 2 === 1,
    born,
    parents: parents.map((x) => x.id),
    life: Math.floor(year * s.life * (0.83 + 0.34 * u("life"))),
    food:
      founder &&
      (s.diet === "hunter" ||
        kind === "Fox" ||
        kind === "Mongoose" ||
        kind === "Civet")
        ? 42 + u("f") * 48
        : 60 + u("f") * 38,
    water: 55 + u("w") * 42,
    energy: 68 + u("e") * 28,
    safety: 96,
    health: 100,
    bold: trait("bold"),
    curiosity: trait("curiosity"),
    act: s.mode === "water" ? "Swimming" : "Watching",
    until: w.time,
    next: w.time + 1 + Math.floor(u("tick") * 13),
    last: w.time,
    angle: u("rot") * 6.28,
    path: [],
    speed: 0,
    turn: 0,
    memory: [],
    lastDream: -1,
    lastBirth: -year,
    alarm: 0,
    sick: 0,
    social: 80,
    wonder: 80,
    comfort: 80,
    visited: [here],
    known: [],
    plan: null,
    cool: {},
    recent: [],
    moodLift: 0,
    moodLiftAt: 0,
    refusal: "",
    refusalAt: 0,
    lastResult: "",
    foundDay: -1,
  };
  w.animals.push(a);
  note(
    w,
    a,
    founder ? "Settled near " + place(a) + "." : "Born near " + place(a) + ".",
  );
  return a;
}

/** A new animal body for a mind that just arrived. The mind chooses what it does. */
export function admitAnimal(w: World, kind: Kind) {
  return spawn(w, kind, homeFor(kind, w.nextId, w), [], false);
}
const HOLLOW_AT = places.hollow.at;
const HOLLOW_SANCTUARY = 7.5;
const SLEEPER_MARGIN = 3.6;
const inHollowSanctuary = (q: Point, r = HOLLOW_SANCTUARY) =>
  dist(q, HOLLOW_AT) < r;
const outsideHollowGrass = grass.filter(
  (q) => !inHollowSanctuary(q, HOLLOW_SANCTUARY),
);
const safeHomeGrass = grass.filter((q) => !inHollowSanctuary(q, 11));
const safeHomeBanks = banks.filter((q) => !inHollowSanctuary(q, 11));
const safeHomePools = pools.filter((q) => !inHollowSanctuary(q, 11));

function homeFor(k: Kind, n: number, w: World) {
  const s = kinds[k],
    u = hash(w.seed, k, n, "home"),
    grassPool = k === "Fox" ? grass : safeHomeGrass,
    bankPool = k === "Fox" ? banks : safeHomeBanks.length ? safeHomeBanks : banks,
    poolPool = k === "Fox" ? pools : safeHomePools.length ? safeHomePools : pools;
  if (s.mode === "water") return pick(poolPool, u);
  if (s.mode === "both" || s.diet === "fisher") return pick(bankPool, u);
  if (s.social) {
    const center =
      k === "Elephant"
        ? p(9, -12)
        : k === "Deer"
          ? p(22, 15)
          : pick(grassPool, hash(w.seed, k, Math.floor(n / 7)));
    return nearest(
      p(center.x + u * 14 - 7, center.z + hash(w.seed, n) * 12 - 6),
      grassPool,
    )!;
  }
  return pick(grassPool, u);
}
// Bamboo grows only in the grove at Bamboo Bend; a species eats a bamboo item
// only when its eats list names bamboo.
const bambooAt = grass.filter((q) => dist(q, p(-36, 17)) < 16);
function seedBamboo(w: World) {
  for (let i = 0; i < bambooAt.length; i++)
    if (hash(w.seed, "bamboo", i) < 0.72)
      w.food.push({ ...bambooAt[i], type: "bamboo", ready: 0 });
}
export function create(seed: string, origin: number) {
  const w: World = {
    seed,
    version: 5,
    origin,
    time: 0,
    nextId: 1,
    fox: 1,
    season: 0,
    weather: 0,
    animals: [],
    humans: [],
    village: createVillage(seed),
    events: [],
    feed: [],
    stats: { births: 0, deaths: 0, hunted: 0 },
    level: 0,
    food: [],
    serial: 0,
  };
  for (const kind of names)
    for (let i = 0; i < kinds[kind].count; i++) {
      let q = homeFor(kind, i, w);
      if (kinds[kind].social && w.animals.some((a) => dist(a, q) < 1.35))
        q = homeFor(kind, i + 14, w);
      if (kind === "Fox" && !i) q = p(0, 10);
      if (kind === "Deer" && i < 3) q = [p(16, 12), p(18, 14), p(20, 16)][i];
      if ((kind === "Tiger" || kind === "Leopard") && dist(q, p(0, 10)) < 34)
        q = p(-51, -30);
      spawn(w, kind, q, [], true);
    }
  const f = w.animals[0];
  Object.assign(f, {
    angle: 1.03,
    food: 81,
    water: 75,
    energy: 88,
    next: 1,
    until: 1,
    home: p(-5, 13),
    born: -year * 1.8,
  });
  for (let i = 0; i < 820; i++) {
    const type = i % 3 === 0 ? "grass" : i % 3 === 1 ? "fruit" : "insects";
    const pt =
      type === "insects" && i % 2
        ? pick(pools, hash(seed, "pool", i))
        : pick(outsideHollowGrass, hash(seed, "grass", i));
    w.food.push({ ...spot(pt), type, ready: 0 });
  }
  seedBamboo(w);
  createHumans(w);
  climate(w);
  recordHistory(w, "Jungle chronicle begins.");
  return w;
}
function recordHistory(w: World, noteText?: string) {
  if (!Array.isArray(w.history)) w.history = [];
  const last = w.history[w.history.length - 1];
  if (!noteText && last && w.time - last.at < 300) return;
  const fg = forageStats(w);
  const cal = calendarDate(w.origin, w.time, w.dayBase);
  const pt: HistoryPoint = {
    at: w.time,
    day: cal.seasonDay,
    living: w.animals.filter(live).length,
    births: w.stats?.births ?? 0,
    hunted: w.stats?.hunted ?? 0,
    foragePct: Math.round(fg.ratio * 100),
    ...(noteText ? { note: noteText } : {}),
  };
  w.history.push(pt);
  if (w.history.length > 96) w.history = w.history.slice(-96);
}
function rawFront(seed: string, bucket: number, season: number, hr: number) {
  const v = hash(seed, "weather", bucket);
  const rain = [0.14, 0.44, 0.22, 0.18][season] ?? 0.2;
  return v < rain * 0.22
    ? 4
    : v < rain
      ? 3
      : (hr < 8 || season === 3) && v < rain + 0.22
        ? 2
        : season === 0 && hr > 10 && hr < 17 && v < 0.72
          ? 5
          : v > (season === 2 ? 0.52 : 0.68)
            ? 1
            : 0;
}

export function climate(w: World) {
  const t = w.time + w.origin,
    hr = hour(w),
    b = Math.floor(t / 300);
  // Weather turns over every 5 min (twice per 10-min day); 4 real hours (24 days) = 1 ECOVARA season.
  w.season = (((Math.floor(t / seasonDuration) % 4) + 4) % 4);
  let wx = rawFront(w.seed, b, w.season, hr);
  if (wx >= 3 && b > 0) {
    const prevT1 = t - 300;
    const prevT2 = t - 600;
    const p1Season = (((Math.floor(prevT1 / seasonDuration) % 4) + 4) % 4);
    const p1Hr = worldHour(prevT1);
    const p2Season = (((Math.floor(prevT2 / seasonDuration) % 4) + 4) % 4);
    const p2Hr = worldHour(prevT2);
    const prev1 = rawFront(w.seed, b - 1, p1Season, p1Hr);
    const prev2 = b > 1 ? rawFront(w.seed, b - 2, p2Season, p2Hr) : 0;
    // Cap continuous rain/storm streaks: no back-to-back Storms, max 2 consecutive wet fronts (~10 min)
    if (prev1 >= 3 && prev2 >= 3) {
      wx = hash(w.seed, "clear", b) < 0.55 ? 0 : 1;
    } else if (wx === 4 && prev1 === 4) {
      wx = 3;
    }
  }
  w.weather = wx;
}
export function successor(w: World) {
  const current = w.animals.find((a) => a.id === w.fox);
  if (current && current.dead === undefined && current.kind === "Fox") return;
  const foxes = w.animals.filter(
    (a) => a.kind === "Fox" && a.dead === undefined,
  );
  const next =
    foxes.find((a) => a.parents.includes(w.fox)) ??
    foxes.find((a) =>
      current?.parents.some((id) => a.parents.includes(id) || a.id === id),
    ) ??
    foxes[0] ??
    w.animals.find((a) => a.dead === undefined);
  if (next) w.fox = next.id;
}
export function die(w: World, a: Animal, reason: string) {
  if (a.dead !== undefined) return;
  a.dead = w.time;
  a.cause = reason;
  a.health = 0;
  a.path = [];
  if (!w.stats) w.stats = { births: 0, deaths: 0, hunted: 0 };
  w.stats.deaths++;
  if (reason.startsWith("Hunted")) {
    w.stats.hunted++;
    note(w, a, "Died near " + place(a) + " · " + reason + ".");
  } else {
    feedNote(w, a, "Died near " + place(a) + " · " + reason + ".");
  }
  const meatBites = Math.max(
    2,
    Math.min(7, Math.round(kinds[a.kind].size * 3.2)),
  );
  w.food.push({
    ...spot(a),
    type: "carrion",
    ready: w.time,
    expires: w.time + day,
    kind: a.kind,
    name: a.name,
    angle: a.angle,
    bites: meatBites,
    maxBites: meatBites,
  });
  if (w.fox === a.id) successor(w);
}

const wildPlaceName = (id: PlaceId) =>
  id === "shed"
    ? "Silver Falls Glade"
    : id === "cafe"
      ? "Mineral Salt Lick"
      : id === "post"
        ? "South Shore"
        : id === "jetty"
          ? "Lotus Bank"
          : places[id].name;

export function finishMeal(w: World, a: Animal) {
  if (a.resource === undefined) return false;
  const f = w.food[a.resource];
  delete a.resource;
  if (
    !f ||
    dist(f, a) >= 2.2 ||
    f.ready > w.time ||
    !kinds[a.kind].eats.includes(f.type)
  )
    return false;
  if (f.type === "carrion") {
    const take = Math.min(f.bites ?? 2, kinds[a.kind].size < 1.2 ? 1 : 2);
    a.food = clamp(a.food + 35 * take, 0, 100);
    a.learned = spot(a);
    delete a.carrying;
    const left = (f.bites ?? 2) - take;
    f.bites = Math.max(0, left);
    if (f.bites <= 0) {
      f.expires = w.time;
      f.ready = w.time + day;
      pruneExpiredFood(w);
    }
    const label = f.kind ? f.kind.toLowerCase() : "carrion";
    note(w, a, "Ate " + label + " near " + place(a) + ".");
    return true;
  }
  a.food = clamp(a.food + 49, 0, 100);
  a.learned = spot(a);
  const baseHours =
    w.season === 3 ? 11 : w.season === 1 ? 3.5 : w.season === 0 ? 5 : 6.5;
  const weatherScale =
    w.weather === 4
      ? 0.65
      : w.weather === 3
        ? 0.8
        : w.weather === 5
          ? 1.35
          : 1;
  const jitter = 0.85 + 0.3 * hash(w.seed, f.x, f.z, w.time);
  f.ready =
    w.time +
    Math.round(baseHours * weatherScale * jitter * HOUR);
  note(w, a, "Ate " + f.type + " near " + place(a) + ".");
  return true;
}

export function claimKill(w: World, hunter: Animal, prey: Animal) {
  const preyKind = prey.kind;
  const preyName = prey.name;
  const killAt = spot(prey);
  die(w, prey, "Hunted by " + hunter.name);
  const carcassIdx = w.food.length - 1;
  const d = dist(hunter, killAt);
  if (d > 0.05) hunter.angle = Math.atan2(killAt.x - hunter.x, killAt.z - hunter.z);
  const approach = d > 0.9 ? route(hunter, killAt, kinds[hunter.kind].mode) : [];
  hunter.act = "Eating";
  hunter.path = approach;
  delete hunter.target;
  hunter.resource = carcassIdx;
  if (kinds[preyKind].size <= 0.85 || kinds[hunter.kind].diet === "fisher") {
    hunter.carrying = preyKind;
  } else delete hunter.carrying;
  hunter.speed = approach.length ? 1.4 : 0;
  hunter.until = w.time + 22;
  hunter.next = w.time + 1;
  hunter.doing = "Eating hunted " + preyKind.toLowerCase();
  hunter.thought = `Fresh ${preyKind.toLowerCase()} — feeding near ${place(hunter)}.`;
  hunter.thoughtAt = w.time;
  note(w, hunter, hunter.thought, "thought");
  feedNote(
    w,
    hunter,
    `Hunted ${preyName} (${preyKind}) near ${place(hunter)}.`,
  );
  return carcassIdx;
}
export const young = (a: Animal, time: number) =>
  time - a.born < Math.min(year * 4, a.life * 0.12);
export function forageStats(w: World) {
  let ready = 0,
    total = 0;
  for (const f of w.food) {
    if (f.type === "carrion") continue;
    total++;
    if (f.ready <= w.time) ready++;
  }
  return { ready, total, ratio: total ? ready / total : 1 };
}
function pruneExpiredFood(w: World) {
  const old = w.food;
  w.food = old.filter((f) => !f.expires || f.expires > w.time);
  if (w.food.length === old.length) return;
  for (const a of w.animals)
    if (a.resource !== undefined) {
      const newIndex = w.food.indexOf(old[a.resource]);
      a.resource = newIndex < 0 ? undefined : newIndex;
    }
}
function trySpeciesBirth(
  w: World,
  k: Kind,
  liveList: Animal[],
  totalLive: number,
  ratio: number,
  maxMateDist: number,
  chance: number,
  cooldownScale: number,
  slot: string,
) {
  const cap = kinds[k].count;
  const carry = Math.max(cap + 2, Math.ceil(cap * (1.1 + ratio * 0.8)));
  if (totalLive >= 252 || liveList.length >= carry) return false;
  const spaceFactor = clamp((252 - totalLive) / 72, 0.12, 1);
  const scarceBoost =
    cap <= 6 && liveList.length <= cap
      ? 1.8
      : liveList.length < cap * 0.7
        ? 1.45
        : liveList.length > cap * 1.15
          ? 0.55
          : 1;
  const pBirth =
    chance * spaceFactor * scarceBoost * (0.5 + ratio * 0.65);
  for (const mother of liveList) {
    if (
      !mother.female ||
      young(mother, w.time) ||
      mother.health < 72 ||
      mother.food < 35 ||
      w.time - mother.lastBirth <
        day * Math.min(72, kinds[k].life * 4) * cooldownScale
    )
      continue;
    const mate = nearest(
      mother,
      liveList.filter(
        (a) =>
          !a.female &&
          !young(a, w.time) &&
          a.health > 55 &&
          !mother.parents.includes(a.id) &&
          !a.parents.includes(mother.id) &&
          !a.parents.some((id) => mother.parents.includes(id)),
      ),
      maxMateDist,
    );
    if (mate && hash(w.seed, w.time, mother.id, slot) < pBirth) {
      const baby = spawn(w, k, mother, [mother, mate]);
      mother.lastBirth = w.time;
      if (!w.stats) w.stats = { births: 0, deaths: 0, hunted: 0 };
      w.stats.births++;
      feedNote(w, mother, `Gave birth to ${baby.name} near ${place(mother)}.`);
      note(w, mate, baby.name + " joined the family.");
      return true;
    }
  }
  return false;
}
export function ecoPulse(w: World) {
  pruneExpiredFood(w);
  const { ratio } = forageStats(w);
  let totalLive = 0;
  const byKind = new Map<Kind, Animal[]>();
  for (const k of names) byKind.set(k, []);
  for (const a of w.animals)
    if (a.dead === undefined) {
      totalLive++;
      byKind.get(a.kind)!.push(a);
    }
  for (const k of names) {
    const liveList = byKind.get(k)!;
    if (liveList.length === 1 && w.time % day === 0 && totalLive < 252) {
      const u = hash(w.seed, k, w.time, "pair-arrival");
      if (u < 0.35) {
        const migrant = spawn(w, k, homeFor(k, w.nextId, w), [], true);
        migrant.female = !liveList[0].female;
        feedNote(w, migrant, "Arrived from beyond the forest boundary.");
        liveList.push(migrant);
        totalLive++;
      }
    }
    if (liveList.length < 2) continue;
    const s = kinds[k];
    const wide =
      s.mode === "air" ||
      s.diet === "hunter" ||
      k === "Fox" ||
      k === "Porcupine" ||
      k === "Civet";
    const spawned = trySpeciesBirth(
      w,
      k,
      liveList,
      totalLive,
      ratio,
      wide ? 72 : 34,
      0.014,
      0.85,
      "live-birth",
    );
    if (spawned) totalLive++;
  }
  if (w.time % day === 0) recordHistory(w);
}
export function population(w: World) {
  for (const a of w.animals)
    if (a.dead === undefined) {
      if (w.time - a.born >= a.life) die(w, a, "Old age");
      else if (hash(w.seed, a.id, w.time, "ill") < 0.003) {
        a.sick = w.time + day;
        note(w, a, "Fell ill.");
      }
    }
  pruneExpiredFood(w);
  const { ratio } = forageStats(w);
  let totalLive = w.animals.filter(live).length;
  for (const k of names) {
    const liveList = w.animals.filter((a) => a.kind === k && a.dead === undefined);
    const u = hash(w.seed, k, w.time, "arrival");
    if (liveList.length === 0 && u < 0.82) {
      const migrant = spawn(w, k, homeFor(k, w.nextId, w), [], true);
      feedNote(w, migrant, "Arrived from beyond the forest boundary.");
      liveList.push(migrant);
      totalLive++;
    } else if (liveList.length === 1 && u < 0.75 && totalLive < 260) {
      const migrant = spawn(w, k, homeFor(k, w.nextId, w), [], true);
      migrant.female = !liveList[0].female;
      feedNote(w, migrant, "Arrived from beyond the forest boundary.");
      liveList.push(migrant);
      totalLive++;
    }
    if (
      trySpeciesBirth(w, k, liveList, totalLive, ratio, 75, 0.08, 1, "birth")
    ) {
      totalLive++;
    }
  }
  successor(w);
  humanPopulation(w);
  const cal = calendarDate(w.origin, w.time, w.dayBase);
  recordHistory(w, `${cal.seasonName} Day ${cal.seasonDay} summary.`);
}
const live = (a: Animal) => a.dead === undefined;
function dream(w: World, a: Animal) {
  const d = Math.floor((w.origin + w.time) / day);
  if (a.lastDream === d) return;
  a.lastDream = d;
  const line = a.avoid
    ? "Danger near " + place(a.avoid) + "."
    : a.learned
      ? "Food near " + place(a.learned) + "."
      : "Rested near " + place(a) + ".";
  if (a.memory[0] !== line) {
    a.memory = [line, ...a.memory].slice(0, 5);
    note(w, a, line, "memory");
  }
}
function finish(w: World, a: Animal) {
  if (a.act === "Caching") {
    a.cache = spot(a);
    delete a.carrying;
  }
  if (a.act === "Retrieving" && a.cache) {
    a.food = clamp(a.food + 12, 0, 100);
    delete a.cache;
    delete a.carrying;
  }
  if (a.act === "Drinking" && shore(a.x, a.z) < 1.4) a.water = 100;
  if (a.act === "Nursing") a.food = 98;
  if (a.act === "Sleeping") dream(w, a);
  finishMeal(w, a);
  delete a.carrying;
}
function act(
  w: World,
  a: Animal,
  action: Action,
  duration: number,
  destination?: Point,
  target?: Animal,
) {
  const s = kinds[a.kind],
    path = destination ? route(a, destination, s.mode) : [];
  if (destination && !path.length) return false;
  const changed = a.act !== action;
  a.act = action;
  if (target) a.target = target.id;
  else delete a.target;
  a.path = path;
  a.until = w.time + duration;
  delete a.resource;
  if (action === "Caching" || action === "Retrieving") a.carrying = "fruit";
  else if (action !== "Eating") delete a.carrying;
  const fast = action === "Fleeing" || action === "Hunting";
  a.speed =
    (fast ? 3.8 : 1.05) *
    clamp(s.size ** 0.45, 0.46, 1.45) *
    (s.mode === "air" ? 2 : 1) *
    (a.health < 45 ? 0.65 : 1);
  a.next = w.time + (path.length ? 1 : Math.min(12, duration));
  if (changed) {
    if (
      a.id === w.fox ||
      ![
        "Exploring",
        "Watching",
        "Swimming",
        "Following",
        "Flying",
        "Resting",
      ].includes(action) ||
      w.time % 10 === 0
    )
      note(
        w,
        a,
        action +
          " near " +
          place(a) +
          (target ? " · " + target.name : "") +
          ".",
      );
    if (
      a.id === w.fox ||
      ["Fleeing", "Nursing", "Caching", "Hunting", "Calling"].includes(
        action,
      ) ||
      hash(w.seed, a.id, a.turn) < 0.16
    ) {
      const where = a.landmark || wildPlaceName(nearestPlaceId(a));
      const line = composeThought({
        action,
        kind: a.kind,
        place: where,
        weather: weatherNames[w.weather] ?? "Clear",
        part: part(w.origin + w.time),
        food: a.food,
        water: a.water,
        energy: a.energy,
        neighbor: target
          ? `${target.name} (${target.kind.toLowerCase()})`
          : undefined,
        roll: hash(w.seed, a.id, a.turn, "thought"),
      });
      if (line) {
        a.thought = line;
        a.thoughtAt = w.time;
        note(w, a, a.thought, "thought");
      }
    }
  }
  return true;
}
function move(w: World, a: Animal, dt: number) {
  let step = dt * a.speed;
  while (a.path.length && step > 0) {
    const to = a.path[0],
      d = dist(a, to);
    if (d > 0.01) a.angle = Math.atan2(to.x - a.x, to.z - a.z);
    if (d <= step) {
      a.x = to.x;
      a.z = to.z;
      step -= d;
      a.path.shift();
    } else {
      a.x += ((to.x - a.x) * step) / d;
      a.z += ((to.z - a.z) * step) / d;
      break;
    }
  }
  if (!a.path.length)
    a.until =
      w.time +
      (["Fleeing", "Hunting", "Following"].includes(a.act)
        ? 2
        : a.act === "Sleeping"
          ? 200
          : a.act === "Sheltering"
            ? 120
            : 34);
}
// Torso half-length in model units at full growth, mirroring the viewer's proportions, so bodies part before meshes overlap.
const torso: Partial<Record<Kind, number>> = {
  Fox: 0.46,
  Elephant: 0.47,
  Buffalo: 0.47,
  Boar: 0.47,
  Crocodile: 0.42,
  Otter: 0.3,
  Mongoose: 0.3,
  Turtle: 0.34,
  Frog: 0.26,
  Snake: 0.3,
};
const girth = (w: World, a: Animal) =>
  kinds[a.kind].size *
  (0.56 + 0.44 * clamp((w.time - a.born) / Math.min(year * 4, a.life * 0.12)));
const bodyRadius = (w: World, a: Animal) =>
  girth(w, a) * (torso[a.kind] ?? 0.42);
function shift(a: Animal, dx: number, dz: number) {
  const mode = kinds[a.kind].mode;
  if (allowed(p(a.x + dx, a.z + dz), mode)) {
    a.x += dx;
    a.z += dz;
    return;
  }
  if (allowed(p(a.x + dx, a.z), mode)) a.x += dx;
  else if (allowed(p(a.x, a.z + dz), mode)) a.z += dz;
}
// Soft body separation: overlapping ground animals glide apart, capped by the faster body's pace.
function settle(w: World) {
  const bodies = w.animals.filter(
    (a) =>
      live(a) &&
      kinds[a.kind].mode !== "air" &&
      a.act !== "Climbing" &&
      shore(a.x, a.z) > 0.5,
  );
  const cells = new Map<number, Animal[]>();
  const at = (x: number, z: number) =>
    Math.floor(x / 8) + Math.floor(z / 8) * 64;
  for (const a of bodies) {
    const k = at(a.x, a.z);
    const list = cells.get(k);
    if (list) list.push(a);
    else cells.set(k, [a]);
  }
  for (const a of bodies) {
    const ra = bodyRadius(w, a),
      cx = Math.floor(a.x / 8),
      cz = Math.floor(a.z / 8);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const list = cells.get(cx + i + (cz + j) * 64);
        if (!list) continue;
        for (const b of list) {
          if (b.id <= a.id) continue;
          const rb = bodyRadius(w, b),
            min = ra + rb,
            d = dist(a, b);
          if (d >= min) continue;
          let dx = a.x - b.x,
            dz = a.z - b.z;
          if (d < 1e-6) {
            const angle = (a.id * 2.399 + b.id * 0.77) % (Math.PI * 2);
            dx = Math.cos(angle);
            dz = Math.sin(angle);
          } else {
            dx /= d;
            dz /= d;
          }
          const push = Math.min(
              min - d,
              Math.max(1.2, Math.min(2.8, a.speed + b.speed)),
            ),
            ma = ra * ra,
            mb = rb * rb,
            aAsleep = a.act === "Sleeping" && !a.path.length,
            bAsleep = b.act === "Sleeping" && !b.path.length;
          if (aAsleep && !bAsleep) {
            shift(b, -dx * push, -dz * push);
          } else if (bAsleep && !aAsleep) {
            shift(a, dx * push, dz * push);
          } else if (aAsleep && bAsleep) {
            if (a.id === w.fox && b.id !== w.fox)
              shift(b, -dx * push, -dz * push);
            else if (b.id === w.fox && a.id !== w.fox)
              shift(a, dx * push, dz * push);
            else {
              shift(a, (dx * push * mb) / (ma + mb), (dz * push * mb) / (ma + mb));
              shift(
                b,
                (-dx * push * ma) / (ma + mb),
                (-dz * push * ma) / (ma + mb),
              );
            }
          } else {
            shift(a, (dx * push * mb) / (ma + mb), (dz * push * mb) / (ma + mb));
            shift(
              b,
              (-dx * push * ma) / (ma + mb),
              (-dz * push * ma) / (ma + mb),
            );
          }
        }
      }
  }
}
function decide(
  w: World,
  a: Animal,
  near: Animal[],
  nearHumans: Human[] = [],
  counts?: Map<Kind, number>,
) {
  const s = kinds[a.kind],
    h = hour(w),
    night = h < 5.5 || h > 18.75,
    hot = w.weather === 5;
  const resting = a.act === "Sleeping" || a.act === "Resting";
  const dt = w.time - a.last;
  a.last = w.time;
  const foxMind = a.id === w.fox && a.kind === "Fox";
  if (foxMind) {
    // the fox's five needs (Belly, Rest, Social, Curiosity, Comfort) and health drift.
    foxDrift(w, a, dt);
  } else {
    a.food = Math.max(
      0,
      a.food - (dt / (s.diet === "hunter" ? 1200 : 330)) * (resting ? 0.6 : 1),
    );
    a.water =
      s.mode === "water" ? 100 : Math.max(0, a.water - dt / (hot ? 180 : 320));
    a.energy = clamp(
      a.energy + dt * (resting && !a.path.length ? 1 / 95 : -1 / 650),
      0,
      100,
    );
    a.health = clamp(
      a.health +
        dt *
          (a.food === 0 || a.water === 0
            ? -1 / 150
            : a.sick > w.time
              ? -1 / 2200
              : 1 / 800),
      0,
      100,
    );
  }
  if (a.health === 0) {
    die(
      w,
      a,
      a.water === 0 ? "Dehydration" : a.food === 0 ? "Hunger" : "Illness",
    );
    return;
  }
  a.safety = clamp(a.safety + dt / 5, 0, 100);
  if (a.avoid && dist(a, a.avoid) > 26 && a.safety > 75) delete a.avoid;
  const ownCount = counts?.get(a.kind) ?? 10;
  const danger = nearest(
    a,
    near.filter(
      (b) =>
        canHunt(b.kind, a.kind) &&
        live(b) &&
        (b.food < 53 || b.kind === "Tiger" || b.kind === "Crocodile"),
    ),
    (night ? 8 : 12) *
      (1.2 - 0.44 * a.bold) *
      (w.weather === 2 ? 0.65 : 1) *
      (ownCount <= 3 ? 1.35 : 1),
  );
  const signal = near.find(
    (b) => b.alarm > w.time && b.id !== a.id && b.avoid && dist(a, b) < 7,
  );
  if ((danger || signal) && a.act !== "Fleeing" && a.act !== "Calling") {
    const enemy = danger ?? signal!.avoid!;
    a.avoid = spot(enemy);
    a.safety = 17;
    if (danger && ["Squirrel", "Langur", "Deer"].includes(a.kind)) {
      a.alarm = w.time + 15;
      if (hash(w.seed, a.id, a.turn, "feed-alarm") < 0.2)
        feedNote(w, a, `Raised a ${danger.kind.toLowerCase()} alarm near ${place(a)}.`);
      else note(w, a, "Raised an alarm.");
    }
    if (young(a, w.time) && danger) a.bold = Math.max(0, a.bold - 0.01);
    for (let j = 0; j < 6; j++) {
      const angle =
        Math.atan2(a.z - enemy.z, a.x - enemy.x) + (j % 2 ? 1 : -1) * j * 0.45;
      if (
        act(
          w,
          a,
          "Fleeing",
          5,
          p(a.x + Math.cos(angle) * 12, a.z + Math.sin(angle) * 12),
          danger,
        )
      )
        return;
    }
  }
  const humanThreat = nearHumans.length
    ? nearest(
        a,
        nearHumans.filter(
          (hm) =>
            hm.dead === undefined &&
            hm.act !== "Sleeping" &&
            (a.id === w.fox
              ? (hm.act === "Hunting" || hm.act === "Chopping") && dist(a, hm) < 5
              : ["Deer", "Hare", "Peafowl", "Squirrel", "Langur", "Macaque"].includes(a.kind) ||
                ((a.kind === "Tiger" || a.kind === "Leopard") &&
                  inVillage(a, 4) &&
                  isGuarded(w.village, w.time))),
        ),
        9,
      )
    : undefined;
  if (humanThreat && a.act !== "Fleeing") {
    a.avoid = spot(humanThreat);
    a.safety = 22;
    for (let j = 0; j < 6; j++) {
      const angle =
        Math.atan2(a.z - humanThreat.z, a.x - humanThreat.x) + (j % 2 ? 1 : -1) * j * 0.45;
      if (
        act(
          w,
          a,
          "Fleeing",
          6,
          p(a.x + Math.cos(angle) * 13, a.z + Math.sin(angle) * 13),
        )
      )
        return;
    }
  }
  if (
    (a.kind === "Tiger" || a.kind === "Leopard") &&
    a.food < 50 &&
    !isGuarded(w.village, w.time)
  ) {
    const lone = nearest(
      a,
      nearHumans.filter(
        (hm) => hm.dead === undefined && !inVillage(hm, 2) && dist(a, hm) < 2.2,
      ),
      2.2,
    );
    if (lone && hash(w.seed, a.id, w.time, lone.id) < 0.25) {
      lone.health = Math.max(0, lone.health - 22);
      lone.safety = 8;
      note(w, a, `Confronted ${lone.name} outside ${w.village.name}.`);
      if (lone.health === 0) dieHuman(w, lone, `Hunted by ${a.name}`);
      act(w, a, "Resting", 60);
      return;
    }
  }
  if (w.seats?.some((s) => s.body === "animal" && s.id === a.id)) {
    // A seated mind already chose. Carry that out. Do not pick a new job.
    if (foxMind) foxDecide(w, a, dt, near);
    else carrySeated(w, a, dt, near);
    return;
  }
  if (
    (a.kind === "Boar" || a.kind === "Macaque") &&
    a.food < 46 &&
    !isGuarded(w.village, w.time) &&
    dist(a, villagePlaces.garden.at) < 22 &&
    w.village.stock.food >= 2 &&
    hash(w.seed, a.id, w.time, "raid") < 0.35
  ) {
    w.village.stock.food = Math.max(0, w.village.stock.food - 2);
    w.village.lastRaid = w.time;
    a.food = clamp(a.food + 28, 0, 100);
    note(w, a, `Raided Edge Gardens in ${w.village.name}.`);
    act(w, a, "Foraging", 20);
    return;
  }
  if (foxMind) {
    foxDecide(w, a, dt, near);
    return;
  }
  const nearSleeper = near.find(
    (b) =>
      b.id !== a.id &&
      live(b) &&
      b.act === "Sleeping" &&
      !b.path.length &&
      !canHunt(a.kind, b.kind) &&
      dist(a, b) < SLEEPER_MARGIN,
  );
  const quietTarget = (pt: Point) =>
    !inHollowSanctuary(pt) &&
    !near.some(
      (b) =>
        b.id !== a.id &&
        live(b) &&
        b.act === "Sleeping" &&
        !b.path.length &&
        !canHunt(a.kind, b.kind) &&
        dist(pt, b) < SLEEPER_MARGIN,
    );
  const stepAway = (ref: Point) => {
    const moveAct =
      s.mode === "air"
        ? "Flying"
        : s.mode === "water"
          ? "Swimming"
          : "Exploring";
    if (!inHollowSanctuary(a.home, 10) && quietTarget(a.home) && act(w, a, moveAct, 16, a.home))
      return true;
    const base = Math.atan2(a.z - ref.z, a.x - ref.x);
    for (let j = 0; j < 8; j++) {
      const ang = base + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * 0.52;
      for (const r of [11, 15, 7]) {
        const cand = p(ref.x + Math.cos(ang) * r, ref.z + Math.sin(ang) * r);
        if (quietTarget(cand) && act(w, a, moveAct, 16, cand)) return true;
      }
    }
    return false;
  };
  if (
    a.path.length &&
    a.act !== "Fleeing" &&
    a.act !== "Hunting" &&
    a.act !== "Fishing" &&
    !quietTarget(a.path[a.path.length - 1])
  ) {
    a.path = [];
    a.until = w.time;
  }
  const intruding =
    a.act !== "Fleeing" &&
    a.act !== "Hunting" &&
    a.act !== "Fishing" &&
    a.act !== "Sleeping" &&
    a.act !== "Nursing" &&
    a.act !== "Bathing" &&
    ((nearSleeper && dist(a, nearSleeper) < 3.1) ||
      (inHollowSanctuary(a) && a.food > 22 && a.water > 22));
  if (intruding && !a.path.length) {
    const ref =
      nearSleeper && dist(a, nearSleeper) < 3.1 ? nearSleeper : HOLLOW_AT;
    if (stepAway(ref)) return;
  }
  if (a.aiUntil && w.time > a.aiUntil) {
    delete a.aiGoal;
    delete a.aiPlace;
    delete a.aiUntil;
  }
  const hasAiGoal = !!(a.aiGoal && a.aiUntil && w.time <= a.aiUntil);
  if (
    hasAiGoal &&
    a.food > 22 &&
    a.water > 22 &&
    a.energy > 18 &&
    !a.path.length &&
    w.time >= a.until
  ) {
    if (a.aiGoal === "hide") {
      const dest =
        dist(a, a.home) > 3 && quietTarget(a.home) ? a.home : undefined;
      if ((dest || quietTarget(a)) && act(w, a, "Sheltering", 90, dest)) return;
    } else if (a.aiGoal === "rest") {
      const dest =
        dist(a, a.home) > 3 && quietTarget(a.home) ? a.home : undefined;
      if ((dest || quietTarget(a)) && act(w, a, "Resting", 90, dest)) return;
    } else if (a.aiGoal === "mate") {
      const mate = nearest(
        a,
        w.animals.filter(
          (b) =>
            live(b) &&
            b.id !== a.id &&
            b.kind === a.kind &&
            b.female !== a.female &&
            !young(b, w.time) &&
            quietTarget(b) &&
            connected(a, b, s.mode),
        ),
        90,
      );
      if (mate && dist(a, mate) > 3 && act(w, a, "Following", 25, mate, mate))
        return;
    } else if (a.aiGoal === "explore" && a.aiPlace && a.aiPlace !== "hollow" && places[a.aiPlace]) {
      const target = places[a.aiPlace].at;
      if (
        dist(a, target) > 4 &&
        quietTarget(target) &&
        connected(a, target, s.mode) &&
        act(w, a, "Exploring", 30, target)
      )
        return;
    }
  }
  if (a.act === "Hunting" || a.act === "Fishing") {
    const prey = near.find((b) => b.id === a.target && live(b));
    if (prey && dist(a, prey) < 1.8) {
      if (hash(w.seed, a.id, a.turn, prey.id) < 0.42 + a.bold * 0.23) {
        claimKill(w, a, prey);
        return;
      } else {
        prey.health = Math.max(1, prey.health - 12);
        note(w, a, "The prey escaped.");
      }
      act(w, a, "Resting", 95);
      return;
    }
    if (
      prey &&
      (!a.path.length ||
        (w.time % 3 === 0 && dist(a.path[a.path.length - 1], prey) > 2.2))
    ) {
      const chase = route(a, spot(prey), s.mode);
      if (chase.length) a.path = chase;
    }
    if (!prey) a.path = [];
  }
  if (a.path.length) {
    move(w, a, dt);
    a.next = w.time + 1;
    return;
  }
  if (
    w.time < a.until &&
    ((a.food > 8 && a.water > 8) ||
      a.act === "Drinking" ||
      a.resource !== undefined)
  ) {
    a.next = Math.min(w.time + 12, a.until);
    return;
  }
  finish(w, a);
  a.turn++;
  const u = (i: number) => hash(w.seed, a.id, a.turn, i);
  const group = near.filter(
    (b) => b.id !== a.id && b.kind === a.kind && live(b),
  );
  const parent = group.find((b) => a.parents.includes(b.id));
  const same = young(a, w.time) && parent && a.water > 24;
  if (
    same &&
    dist(a, parent) > 3 &&
    act(w, a, "Following", 10, parent, parent)
  ) {
    if (parent.learned) a.learned = parent.learned;
    return;
  }
  if (
    same &&
    a.food < 43 &&
    a.water > 24 &&
    act(w, a, "Nursing", 42, undefined, parent)
  )
    return;
  const water =
    a.water < 36 || (hot && ["Elephant", "Buffalo", "Boar"].includes(a.kind))
      ? s.mode === "both"
        ? nearest(a, pools)
        : nearest(
            a,
            banks.filter(
              (b) =>
                connected(a, b, s.mode) &&
                !near.some(
                  (c) => c.kind === "Crocodile" && c !== a && dist(c, b) < 6,
                ),
            ),
          )
      : undefined;
  if (a.water < (hasAiGoal && a.aiGoal === "drink" ? 72 : 36) && water && act(w, a, "Drinking", 30, water)) return;
  if (a.food < (hasAiGoal && (a.aiGoal === "forage" || a.aiGoal === "hunt") ? 76 : 52)) {
    if (a.cache && act(w, a, "Retrieving", 20, a.cache)) return;
    const candidates = near.filter(
      (b) =>
        live(b) &&
        canHunt(a.kind, b.kind) &&
        ((counts?.get(b.kind) ?? 5) > 1 || a.food < 14) &&
        !(
          kinds[b.kind].mode === "air" &&
          b.act === "Flying" &&
          s.mode !== "air"
        ),
    );
    let prey: Animal | undefined;
    let bestScore = Infinity;
    for (const b of candidates) {
      const d = dist(a, b);
      if (d >= 26) continue;
      const kc = counts?.get(b.kind) ?? 5;
      const abundance = kc <= 3 ? 0.42 : kc >= kinds[b.kind].count ? 1.35 : 1;
      const score = d / abundance;
      if (score < bestScore) {
        bestScore = score;
        prey = b;
      }
    }
    if (
      prey &&
      u(86) < (s.diet === "hunter" ? 0.62 : 0.09) &&
      act(w, a, s.diet === "fisher" ? "Fishing" : "Hunting", 5, prey, prey)
    )
      return;
    const food = nearest(
      a.learned && dist(a, a.learned) < 20 ? a.learned : a,
      w.food.filter(
        (f) =>
          f.ready <= w.time &&
          s.eats.includes(f.type) &&
          quietTarget(f) &&
          connected(a, f, s.mode) &&
          (s.mode !== "water" || shore(f.x, f.z) < 0) &&
          (s.mode !== "land" || shore(f.x, f.z) > 0),
      ),
    );
    if (
      food &&
      act(
        w,
        a,
        food.type === "carrion"
          ? "Eating"
          : s.diet === "grazer"
            ? "Grazing"
            : "Foraging",
        food.type === "carrion" ? 20 : 30,
        food,
      )
    ) {
      a.resource = w.food.indexOf(food);
      return;
    }
    if (!prey && !food && a.food < 16 && s.diet === "hunter" && u(22) < 0.06) {
      a.food += 18;
      note(w, a, "Found a beetle under dead bark.");
      act(w, a, "Resting", 180);
      return;
    }
  }
  const sleep =
    s.awake === "night"
      ? !night
      : s.awake === "day"
        ? night
        : (h >= 10 && h < 16) || h >= 23 || h < 4;
  if (
    w.weather === 4 &&
    a.food > 30 &&
    a.water > 25 &&
    act(w, a, "Sheltering", 120, dist(a, a.home) > 3 ? a.home : undefined)
  )
    return;
  if (
    (a.energy < 18 || (sleep && a.energy < 91)) &&
    a.food > 26 &&
    a.water > 22
  ) {
    const restHome =
      (dist(a, a.home) > 2 || !quietTarget(a)) && !inHollowSanctuary(a.home)
        ? a.home
        : undefined;
    if ((restHome || quietTarget(a) || a.energy < 10) && act(w, a, "Sleeping", 200, restHome))
      return;
  }
  if (a.kind === "Elephant" && !young(a, w.time)) {
    const calf = group.find((b) => young(b, w.time));
    if (calf && dist(calf, a) > 4) {
      const angle = (a.id * 2.4) % (2 * Math.PI);
      const followDest = p(calf.x + 2 * Math.cos(angle), calf.z + 2 * Math.sin(angle));
      if (
        quietTarget(followDest) &&
        act(
          w,
          a,
          "Following",
          16,
          followDest,
          calf,
        )
      )
        return;
    }
  }
  if (s.social && group.length) {
    const herd = group.sort((a, b) => a.id - b.id)[0];
    const followDest = p(herd.x + 4 * u(9) - 2, herd.z + 4 * u(10) - 2);
    if (
      herd.id < a.id &&
      dist(a, herd) > 7 &&
      quietTarget(followDest) &&
      act(
        w,
        a,
        "Following",
        12,
        followDest,
        herd,
      )
    )
      return;
    if (
      dist(a, herd) < 2 &&
      u(8) < 0.24 &&
      act(w, a, "Grooming", 60, undefined, herd)
    )
      return;
  }
  if ((a.kind === "Eagle" || a.kind === "Owl") && !a.path.length && a.energy > 25 && u(4) < 0.45) {
    const car = nearest(
      a,
      w.food.filter(
        (f) =>
          f.type === "carrion" &&
          f.ready <= w.time &&
          (!f.expires || f.expires > w.time),
      ),
      85,
    );
    if (car) {
      const orbitAng = ((w.time * 0.25 + a.id) % (Math.PI * 2));
      const orbitPt = p(
        car.x + Math.cos(orbitAng) * 4.5,
        car.z + Math.sin(orbitAng) * 4.5,
      );
      if (act(w, a, "Flying", 16, orbitPt)) return;
    }
  }
  if (s.mode === "air" && h > 5 && h < 7 && u(7) < 0.4) {
    act(w, a, "Singing", 50);
    return;
  }
  if (
    (a.kind === "Elephant" || a.kind === "Buffalo" || a.kind === "Boar") &&
    hot &&
    water &&
    act(w, a, "Bathing", 120, water)
  )
    return;
  if (
    (a.kind === "Fox" || a.kind === "Squirrel") &&
    !a.cache &&
    a.food > 65 &&
    u(2) < 0.17
  ) {
    a.food -= 12;
    act(w, a, "Caching", 22);
    return;
  }
  if (arboreal(a.kind) && u(6) < 0.3) {
    const t = nearest(a, trees);
    if (t && quietTarget(p(t.x + 1, t.z)) && act(w, a, "Climbing", 30, p(t.x + 1, t.z))) return;
  }
  if (
    a.kind === "Fox" &&
    ((h >= 5 && h < 7) || (h >= 17 && h < 19)) &&
    u(6) < 0.28
  ) {
    const edge = nearest(p(a.home.x + 24, a.home.z), outsideHollowGrass);
    if (edge && quietTarget(edge) && act(w, a, "Exploring", 25, edge)) return;
  }
  if (u(1) < 0.38 && a.act !== "Watching" && quietTarget(a)) {
    act(
      w,
      a,
      a.kind === "Turtle" || a.kind === "Crocodile" ? "Basking" : "Watching",
      25 + Math.floor(u(5) * 67),
    );
    return;
  }
  const roaming = s.diet === "hunter" || a.kind === "Fox" || a.food < 48,
    radius = a.food < 48 ? 64 : roaming ? 42 : 24;
  for (let i = 0; i < 6; i++) {
    const ang = u(i + 11) * Math.PI * 2,
      d = (5 + u(i + 20) * 11) * (0.75 + a.curiosity * 0.5);
    const center = a.food < 48 ? a : dist(a, a.home) > radius ? a.home : a;
    const dest = p(center.x + Math.sin(ang) * d, center.z + Math.cos(ang) * d);
    if ((a.avoid && dist(dest, a.avoid) < 8) || !quietTarget(dest)) continue;
    if (
      act(
        w,
        a,
        s.mode === "air"
          ? "Flying"
          : s.mode === "water" ||
              (s.mode === "both" && shore(dest.x, dest.z) < 0)
            ? "Swimming"
            : roaming
              ? "Patrolling"
              : "Exploring",
        15,
        dest,
      )
    )
      return;
  }
  act(w, a, "Resting", 60);
}

/** Keep doing the work a mind already chose. When it finishes, wait. */
function carrySeated(w: World, a: Animal, dt: number, near: Animal[]) {
  const s = kinds[a.kind];
  if (a.act === "Hunting" || a.act === "Fishing") {
    const prey =
      near.find((b) => b.id === a.target && live(b)) ??
      w.animals.find((b) => b.id === a.target && live(b));
    if (prey && dist(a, prey) < 1.8) {
      if (hash(w.seed, a.id, a.turn, prey.id) < 0.42 + a.bold * 0.23) {
        claimKill(w, a, prey);
        return;
      }
      prey.health = Math.max(1, prey.health - 12);
      note(w, a, "The prey escaped.");
      a.act = "Resting";
      a.doing = "";
      delete a.target;
      a.path = [];
      a.speed = 0;
      a.until = w.time;
      a.next = w.time + 2;
      return;
    }
    if (
      prey &&
      (!a.path.length ||
        (w.time % 3 === 0 && dist(a.path[a.path.length - 1], prey) > 2.2))
    ) {
      const chase = route(a, spot(prey), s.mode);
      if (chase.length) a.path = chase;
    }
    if (!prey) {
      a.path = [];
      a.act = "Resting";
      a.doing = "";
      delete a.target;
      a.until = w.time;
    }
  }
  if (a.path.length) {
    move(w, a, dt);
    a.next = w.time + 1;
    return;
  }
  if (w.time < a.until && a.act !== "Resting" && a.act !== "Watching") {
    a.next = Math.min(w.time + 8, a.until);
    return;
  }
  if (a.act !== "Resting" && a.act !== "Watching" && w.time >= a.until) {
    finish(w, a);
    a.act = "Resting";
    a.doing = "";
    a.speed = 0;
    a.until = w.time;
  }
  if (a.energy < 8 && a.act !== "Sleeping") {
    a.act = "Sleeping";
    a.doing = "Asleep where they stood";
    a.path = [];
    a.speed = 0;
    a.until = w.time + 40;
    a.next = w.time + 2;
    return;
  }
  a.next = w.time + 2;
}

const ANIMAL_WORK = new Set([
  "eat",
  "drink",
  "sleep",
  "roam",
  "rest",
  "watch",
  "shelter",
  "hunt",
]);

/** Start one piece of animal work. The mind picked it. This only moves the body. */
export function beginAnimalWork(
  w: World,
  a: Animal,
  work: string,
): { ok: true } | { ok: false; reason: string } {
  if (a.dead !== undefined) return { ok: false, reason: a.name + " is gone." };
  if (!ANIMAL_WORK.has(work))
    return { ok: false, reason: "That is not something this body can do." };
  const busy =
    a.path.length > 0 ||
    (a.act !== "Resting" && a.act !== "Watching" && w.time < a.until);
  if (busy)
    return {
      ok: false,
      reason: "You are in the middle of something. Finish that first.",
    };
  const s = kinds[a.kind];
  const doing: Record<string, string> = {
    eat: "Feeding",
    drink: "Drinking",
    sleep: "Asleep",
    roam: "Roaming",
    rest: "Resting",
    watch: "Watching",
    shelter: "Sheltering",
    hunt: s.diet === "fisher" ? "Fishing" : "Hunting",
  };
  if (work === "sleep") {
    a.act = "Sleeping";
    a.doing = "Asleep";
    a.path = [];
    a.speed = 0;
    a.until = w.time + 70;
    a.next = w.time + 2;
    note(w, a, a.name + " lay down to sleep near " + place(a) + ".");
    return { ok: true };
  }
  if (work === "rest" || work === "watch") {
    const action = work === "watch" ? "Watching" : "Resting";
    a.act = action;
    a.doing = doing[work];
    a.path = [];
    a.speed = 0;
    a.until = w.time + (work === "watch" ? 25 : 20);
    a.next = w.time + 2;
    return { ok: true };
  }
  if (work === "hunt") {
    let prey: Animal | undefined;
    let best = 48;
    for (const b of w.animals) {
      if (!live(b) || b.id === a.id || !canHunt(a.kind, b.kind)) continue;
      const d = dist(a, b);
      if (d < best && route(a, spot(b), s.mode).length) {
        best = d;
        prey = b;
      }
    }
    if (!prey)
      return { ok: false, reason: "Nothing you can catch is close enough." };
    if (!act(w, a, s.diet === "fisher" ? "Fishing" : "Hunting", 28, prey, prey))
      return { ok: false, reason: "No way to reach " + prey.name + "." };
    a.doing = doing.hunt + " " + prey.name;
    return { ok: true };
  }
  if (work === "drink") {
    const water =
      s.mode === "both" || s.mode === "water"
        ? nearest(a, pools)
        : nearest(
            a,
            banks.filter((b) => connected(a, b, s.mode)),
          );
    if (!water || !act(w, a, "Drinking", 30, water))
      return { ok: false, reason: "No water you can reach from here." };
    a.doing = "Walking to drink";
    return { ok: true };
  }
  if (work === "shelter") {
    const dest = dist(a, a.home) > 3 ? a.home : undefined;
    if (!act(w, a, "Sheltering", 90, dest))
      return { ok: false, reason: "No shelter you can reach from here." };
    a.doing = dest ? "Heading for shelter" : "Sheltering";
    return { ok: true };
  }
  if (work === "eat") {
    const food = nearest(
      a,
      w.food.filter(
        (f) =>
          f.ready <= w.time &&
          s.eats.includes(f.type) &&
          connected(a, f, s.mode) &&
          (s.mode !== "water" || shore(f.x, f.z) < 0) &&
          (s.mode !== "land" || shore(f.x, f.z) > 0),
      ),
    );
    if (
      !food ||
      !act(
        w,
        a,
        food.type === "carrion"
          ? "Eating"
          : s.diet === "grazer"
            ? "Grazing"
            : "Foraging",
        food.type === "carrion" ? 20 : 30,
        food,
      )
    )
      return { ok: false, reason: "Nothing you eat is close enough to reach." };
    a.resource = w.food.indexOf(food);
    a.doing = "Feeding";
    return { ok: true };
  }
  const ang = hash(w.seed, a.id, w.time, "roam") * Math.PI * 2;
  for (let i = 0; i < 6; i++) {
    const turn = ang + i * 0.9;
    const d = 8 + hash(w.seed, a.id, i, "roam-d") * 16;
    const dest = p(a.x + Math.cos(turn) * d, a.z + Math.sin(turn) * d);
    const moveAct =
      s.mode === "air" ? "Flying" : s.mode === "water" ? "Swimming" : "Exploring";
    if (act(w, a, moveAct, 18, dest)) {
      a.doing = "Roaming";
      return { ok: true };
    }
  }
  return { ok: false, reason: "No open ground to roam onto from here." };
}

const cell = (a: Point) => Math.floor(a.x / 20) + Math.floor(a.z / 20) * 32;
export function tick(w: World) {
  w.time++;
  if (w.time % 5 === 0) climate(w);
  if (w.time % 60 === 0) {
    w.level = clamp(
      w.level +
        (w.weather === 4 ? 0.009 : w.weather === 3 ? 0.005 : -0.0006),
      -0.12,
      0.28,
    );
    villageEnvTick(w.village, w.weather, w.season, w.time, w.origin + w.time);
  }
  if ((w.time + w.origin) % day === 0) population(w);
  else if (w.time % 180 === 0) {
    ecoPulse(w);
    if (w.time % 300 === 0) humanPulse(w);
  }
  const cells = new Map<number, Animal[]>();
  const counts = new Map<Kind, number>();
  for (const k of names) counts.set(k, 0);
  for (const a of w.animals)
    if (live(a)) {
      counts.set(a.kind, (counts.get(a.kind) ?? 0) + 1);
      const k = cell(a);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k)!.push(a);
    }
  const humanCells = new Map<number, Human[]>();
  for (const h of w.humans)
    if (h.dead === undefined) {
      const k = cell(h);
      if (!humanCells.has(k)) humanCells.set(k, []);
      humanCells.get(k)!.push(h);
    }
  for (const a of w.animals)
    if (live(a) && w.time >= a.next) {
      const near: Animal[] = [],
        nearHumans: Human[] = [],
        key = cell(a);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const c = cells.get(key + i + j * 32);
          if (c) near.push(...c);
          const hc = humanCells.get(key + i + j * 32);
          if (hc) nearHumans.push(...hc);
        }
      decide(w, a, near, nearHumans, counts);
    }
  for (const h of w.humans)
    if (h.dead === undefined && w.time >= h.next) {
      const nearAnimals: Animal[] = [],
        nearHumans: Human[] = [],
        key = cell(h);
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const c = cells.get(key + i + j * 32);
          if (c) nearAnimals.push(...c);
          const hc = humanCells.get(key + i + j * 32);
          if (hc) nearHumans.push(...hc);
        }
      humanDecide(w, h, w.time - h.last, nearAnimals, nearHumans, (prey, reason) =>
        die(w, prey, reason),
      );
      h.last = w.time;
    }
  settle(w);
  humanSettle(w);
}
export function snapshot(w: World) {
  const cal = calendarDate(w.origin, w.time, w.dayBase);
  const clock = cal.clock;
  const sl = sleepTime(clock);
  const forage = forageStats(w);
  const species = {} as Record<Kind, number>;
  for (const k of names) species[k] = 0;
  for (const a of w.animals) if (live(a)) species[a.kind]++;
  return {
    time: w.time,
    origin: w.origin,
    // Season-synced day count: 1..24 per 4h season (resets to Day 1 each season)
    day: cal.seasonDay,
    seasonDay: cal.seasonDay,
    seasonDays: cal.seasonDays,
    totalDay: cal.totalDay,
    year: cal.yearNum,
    hour: Math.round(cal.hour * 100) / 100,
    clockSeconds: worldClockSeconds(clock),
    weather: w.weather,
    level: w.level,
    season: cal.season,
    seasonNextIn: cal.seasonNextIn,
    seasonNextName: seasons[(w.season + 1) % 4],
    fox: w.fox,
    part: part(clock),
    sleepLeft: sl ? sl.left : 0,
    moon: moon(clock),
    tide: tide(clock, w.seed),
    feed: (w.feed ?? []).slice(-24).reverse(),
    stats: w.stats ?? { births: 0, deaths: 0, hunted: 0 },
    species,
    forage: { ready: forage.ready, total: forage.total },
    animals: w.animals
      .filter(live)
      .map((animal) => {
        const mood = foxMood(w, animal);
        const {
          path,
          resource,
          avoid,
          learned,
          lastDream,
          lastBirth,
          last,
          next,
          turn,
          plan,
          cool,
          recent,
          moodLift,
          moodLiftAt,
          refusal,
          refusalAt,
          lastResult,
          foundDay,
          aiGoal,
          aiPlace,
          aiUntil,
          ...a
        } = animal;
        return {
          ...a,
          x: a.x || 0,
          z: a.z || 0,
          moving: path.length > 0,
          needs: {
            Belly: Math.round(a.food),
            Rest: Math.round(a.energy),
            Social: Math.round(a.social),
            Curiosity: Math.round(a.wonder),
            Comfort: Math.round(a.comfort),
          },
          mood: Math.round(mood * 100) / 100,
          moodWord: moodWord(mood),
          energyWord: energyWord(a.energy, clock),
        };
      }),
    humans: w.humans
      .filter((h) => h.dead === undefined)
      .map((human) => {
        const mood = humanMood(w, human);
        const {
          path,
          lastDream,
          lastBirth,
          last,
          next,
          turn,
          plan,
          cool,
          recent,
          moodLift,
          moodLiftAt,
          refusal,
          refusalAt,
          lastResult,
          ...h
        } = human;
        return {
          ...h,
          x: h.x || 0,
          z: h.z || 0,
          stage: humanStage(human, w.time),
          moving: path.length > 0,
          needs: {
            Belly: Math.round(h.food),
            Rest: Math.round(h.energy),
            Social: Math.round(h.social),
            Curiosity: Math.round(h.wonder),
            Comfort: Math.round(h.comfort),
          },
          mood: Math.round(mood * 100) / 100,
          moodWord: moodWord(mood),
          energyWord: energyWord(h.energy, clock),
        };
      }),
    village: {
      name: w.village.name,
      center: w.village.center,
      population: w.humans.filter((h) => h.dead === undefined).length,
      stock: { ...w.village.stock },
      caps: villageStockCaps(w.village),
      buildings: w.village.buildings.map((b) => ({ ...b })),
      nodes: w.village.nodes.map((n) => ({ ...n })),
      inventions: (w.village.inventions ?? []).map((inv) => ({ ...inv })),
      stats: humanDemographyStats(w),
      guarded: isGuarded(w.village, w.time),
    },
    fruit: w.food
      .filter((f) => f.type === "fruit" && f.ready <= w.time)
      .map(spot),
    carcasses: w.food
      .filter(
        (f) =>
          f.type === "carrion" &&
          f.ready <= w.time &&
          (!f.expires || f.expires > w.time),
      )
      .map((f): Carcass => ({
        x: Math.round(f.x * 100) / 100,
        z: Math.round(f.z * 100) / 100,
        kind: f.kind ?? "Hare",
        name: f.name ?? "Prey",
        angle: f.angle ?? 0,
        ratio: clamp((f.bites ?? 1) / (f.maxBites ?? 2), 0.25, 1),
      })),
    caches: w.animals
      .filter((a) => live(a) && a.cache)
      .map((a) => spot(a.cache!)),
    depleted: w.food
      .filter(
        (f) =>
          (f.type === "bamboo" || f.type === "grass") &&
          f.ready > w.time,
      )
      .slice(0, 120)
      .map((f) => ({ x: Math.round(f.x * 10) / 10, z: Math.round(f.z * 10) / 10 })),
    bamboo: w.food
      .filter((f) => f.type === "bamboo")
      .map((f) => ({
        x: Math.round(f.x * 10) / 10,
        z: Math.round(f.z * 10) / 10,
        tall: f.ready <= w.time,
      })),
    history: (w.history ?? []).slice(-72),
    offerings: (w.offerings ?? []).slice(-8),
    agents: (w.seats ?? []).map((s) => ({
      id: s.id,
      body: s.body,
      holder: s.holder,
      name: s.name,
      nature: s.nature,
      runsOn: s.holder === "visitor" ? s.runsOn : s.holder === "away" ? "away" : "hosted",
      aim: s.aim,
    })),
    voices: [
      ...w.animals
        .filter((a) => live(a) && a.thought && a.thoughtAt != null)
        .map((a) => ({
          id: a.id,
          name: a.name,
          kind: a.kind as string,
          act: a.act as string,
          thought: a.thought!,
          at: a.thoughtAt!,
        })),
      ...w.humans
        .filter((h) => h.dead === undefined && h.thought && h.thoughtAt != null)
        .map((h) => ({
          id: h.id,
          name: h.name,
          kind: "Villager · " + h.role,
          act: h.act as string,
          thought: h.thought!,
          at: h.thoughtAt!,
        })),
    ]
      .sort((u, v) => v.at - u.at)
      .slice(0, 16),
  };
}
export type Snapshot = ReturnType<typeof snapshot>;
export type Visible = Snapshot["animals"][number];
export type VisibleHuman = Snapshot["humans"][number];

/** Fill the fox-layer fields on animals from a save written before the mind existed. */
export function hydrate(w: World) {
  if (!w.food.some((f) => f.type === "bamboo")) seedBamboo(w);
  if (!Array.isArray(w.history) || !w.history.length) {
    w.history = [];
    recordHistory(w, "Jungle resumed.");
  }
  for (let i = 0; i < w.food.length; i++) {
    const f = w.food[i];
    if (inHollowSanctuary(f, HOLLOW_SANCTUARY)) {
      const replacement = pick(
        outsideHollowGrass,
        hash(w.seed, "reloc", i, Math.round(f.x), Math.round(f.z)),
      );
      w.food[i] = { ...spot(replacement), type: f.type, ready: f.ready };
    }
  }
  if (!Array.isArray(w.feed)) {
    w.feed = [];
    const byId = new Map(w.animals.map((a) => [a.id, a]));
    for (const e of w.events) {
      if (
        e.type === "event" &&
        /(Died|Gave birth|Hunted|Caught a|came across|Arrived|Raised an alarm|left a )/.test(
          e.text,
        )
      ) {
        const who = byId.get(e.id);
        if (who)
          w.feed.push({
            ...e,
            kind: who.kind,
            name: who.name,
          });
      }
    }
    if (w.feed.length > 30) w.feed = w.feed.slice(-30);
  }
  if (!w.stats || typeof w.stats !== "object") {
    w.stats = {
      births: w.animals.filter((a) => a.parents.length > 0).length,
      deaths: w.animals.filter((a) => a.dead !== undefined).length,
      hunted: w.animals.filter((a) => a.cause?.startsWith("Hunted")).length,
    };
  } else if (
    w.stats.births === 0 &&
    w.stats.deaths === 0 &&
    w.animals.some((a) => a.parents.length > 0 || a.dead !== undefined)
  ) {
    w.stats = {
      births: w.animals.filter((a) => a.parents.length > 0).length,
      deaths: w.animals.filter((a) => a.dead !== undefined).length,
      hunted: w.animals.filter((a) => a.cause?.startsWith("Hunted")).length,
    };
  }
  for (const a of w.animals) {
    const at = { x: a.x, z: a.z };
    if (typeof a.social !== "number") a.social = 80;
    if (typeof a.wonder !== "number") a.wonder = 80;
    if (typeof a.comfort !== "number") a.comfort = 80;
    if (typeof a.here !== "string") a.here = nearestPlaceId(at);
    if (typeof a.landmark !== "string") a.landmark = "";
    if (typeof a.doing !== "string") a.doing = "";
    if (!Array.isArray(a.visited)) a.visited = [a.here];
    if (!Array.isArray(a.known)) a.known = [];
    if (a.plan === undefined) a.plan = null;
    if (!a.cool || typeof a.cool !== "object") a.cool = {};
    if (!Array.isArray(a.recent)) a.recent = [];
    if (typeof a.moodLift !== "number") a.moodLift = 0;
    if (typeof a.moodLiftAt !== "number") a.moodLiftAt = 0;
    if (typeof a.refusal !== "string") a.refusal = "";
    if (typeof a.refusalAt !== "number") a.refusalAt = 0;
    if (typeof a.lastResult !== "string") a.lastResult = "";
    if (typeof a.foundDay !== "number") a.foundDay = -1;
    if (typeof a.speed !== "number") a.speed = 0;
    if (
      a.id !== w.fox &&
      a.kind !== "Fox" &&
      live(a) &&
      a.home &&
      inHollowSanctuary(a.home, 11)
    ) {
      a.home = spot(homeFor(a.kind, a.id, w));
    }
  }
  if (!w.village || !Array.isArray(w.village.buildings)) {
    w.village = createVillage(w.seed);
  }
  if (!Array.isArray(w.humans)) {
    w.humans = [];
    createHumans(w);
  }
  if ((w.version ?? 1) < 3) {
    // Restart Timberedge Village from 1 house + campfire while keeping all Jungle wildlife & Day progress intact
    const resetVillage = createVillage(w.seed);
    if (w.village.demographics) resetVillage.demographics = w.village.demographics;
    w.village = resetVillage;
    for (const h of w.humans) {
      if (h.dead === undefined) {
        h.carrying = null;
        h.plan = null;
        h.path = [];
        h.cool = {};
        h.act = "Resting";
        h.doing = "Settling in Timberedge";
        h.until = w.time;
        h.next = w.time;
      }
    }
  }
  if (!Array.isArray(w.village.inventions)) w.village.inventions = [];
  if (!w.village.demographics) {
    w.village.demographics = {
      births: w.humans.filter((h) => h.parents?.length > 0).length,
      deaths: w.humans.filter((h) => h.dead !== undefined).length,
      marriages: Math.floor(
        w.humans.filter((h) => h.dead === undefined && h.partner !== undefined).length / 2,
      ),
    };
  }
  for (const h of w.humans) {
    if (!h.cool || typeof h.cool !== "object") h.cool = {};
    if (!Array.isArray(h.recent)) h.recent = [];
    if (!Array.isArray(h.memory)) h.memory = [];
    if (!Array.isArray(h.parents)) h.parents = [];
    if (!Array.isArray(h.path)) h.path = [];
    if (h.plan === undefined) h.plan = null;
    if (h.carrying === undefined) h.carrying = null;
    // Unblock any villager left with an orphaned walk timer (e.g. 99999s) from earlier builds
    if (!h.plan && h.act !== "Sleeping" && h.until > w.time + 300) {
      h.until = w.time;
      h.next = w.time;
    }
  }
  if ((w.version ?? 1) < 4) {
    // Seed bare/stalled Edge Gardens beds into active vegetable & orchard fruit growth without losing buildings or newborns
    const cropStagger = [2, 4, 1, 3, 3, 5];
    let cropIdx = 0;
    for (const node of w.village.nodes) {
      if (node.kind === "crops") {
        const idx = cropIdx++;
        if (!node.variety) node.variety = idx < 4 ? "veg" : "fruit";
        if (node.amount < 1 || node.regrowAt > w.time + 3600) {
          node.amount = cropStagger[idx % cropStagger.length]!;
          node.tendedAt = 0;
          node.regrowAt = node.amount < node.max ? w.time + 600 * (idx + 1) : 0;
        }
      } else if (node.amount === 0 && node.regrowAt > w.time + 5400) {
        node.amount = 2;
        node.regrowAt = w.time + 1200;
      }
    }
  }
  if ((w.version ?? 1) < 5) {
    // Migrate from 24h real-time calendar to 10-min day (5m day / 5m night, 24 days per 4h season),
    // rescaling ages proportionally and resetting the season calendar cleanly to Day 1 · 06:00.
    const oldYear = 365 * 86400;
    for (const a of w.animals) {
      if (a.born < w.time) {
        const relAge = Math.max(0, w.time - a.born);
        a.born = w.time - Math.round((relAge / oldYear) * year);
      }
      a.life = Math.max(day, Math.round((a.life / oldYear) * year));
      if (a.lastBirth > 0) {
        const since = Math.max(0, w.time - a.lastBirth);
        a.lastBirth = w.time - Math.round((since / oldYear) * year);
      }
      if (a.sick > w.time + day) a.sick = w.time + day;
      a.cool = {};
      a.lastDream = -1;
      a.foundDay = -1;
      if (a.plan && a.plan.until > w.time + 300) a.plan.until = w.time + 60;
    }
    for (const h of w.humans) {
      if (h.born < w.time) {
        const relAge = Math.max(0, w.time - h.born);
        h.born = w.time - Math.round((relAge / oldYear) * year);
      }
      h.life = Math.max(day, Math.round((h.life / oldYear) * year));
      if (h.lastBirth > 0) {
        const since = Math.max(0, w.time - h.lastBirth);
        h.lastBirth = w.time - Math.round((since / oldYear) * year);
      }
      if (h.sick > w.time + day) h.sick = w.time + day;
      h.cool = {};
      h.lastDream = -1;
    }
    const targetSeason = Math.max(0, Math.min(3, w.season ?? 0));
    w.origin = targetSeason * seasonDuration + 6 * HOUR - w.time;
    w.dayBase = targetSeason * seasonDuration;
    let cropIdx = 0;
    for (const node of w.village.nodes) {
      if (node.kind === "crops") {
        const idx = cropIdx++;
        if (node.amount < node.max && (!node.regrowAt || node.regrowAt > w.time + day)) {
          node.regrowAt = w.time + 90 * (idx + 1);
        }
      } else if (node.amount < node.max && node.regrowAt > w.time + day) {
        node.regrowAt = w.time + 150;
      }
    }
    climate(w);
  }
  w.version = 5;
  // Unstick any fox left in a long hollow nap or orphaned idle timer on resume without touching valid walks
  const focalFox = w.animals.find((a) => a.id === w.fox && live(a));
  if (
    focalFox &&
    focalFox.path.length === 0 &&
    ((!focalFox.plan && focalFox.until > w.time + 180) ||
      (focalFox.doing === "Napping at Sunleaf Hollow" &&
        (focalFox.until > w.time + 180 ||
          (focalFox.food < 20 && focalFox.energy < 20))))
  ) {
    focalFox.plan = null;
    focalFox.act = "Resting";
    focalFox.doing = "";
    focalFox.until = w.time;
    focalFox.next = w.time + 1;
    focalFox.food = Math.max(focalFox.food, 68);
    focalFox.energy = Math.max(focalFox.energy, 72);
    focalFox.comfort = Math.max(focalFox.comfort, 70);
    focalFox.health = Math.max(focalFox.health, 90);
  }
  return w;
}

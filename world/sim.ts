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
  day,
  kinds,
  lines,
  names,
  year,
  type Action,
  type FoodType,
  type Kind,
} from "./species";
import { foxDecide, foxDrift, foxMood, type Plan } from "./actions";
import { moon, part, sleepTime, tide } from "./cycle";
import { energyWord, moodWord } from "./feelings";
import { nearestPlaceId, type LandmarkKey, type PlaceId } from "./places";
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
  humanDecide,
  humanMood,
  humanPopulation,
  humanSettle,
  type Human,
} from "./human";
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
  alarm: number;
  sick: number;
  resource?: number;
  avoid?: Point;
  learned?: Point;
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
};
export type World = {
  version: 1 | 2;
  seed: string;
  time: number;
  origin: number;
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
  serial: number;
};
export const hour = (w: World) => ((w.origin + w.time) % day) / 3600;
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
    food: 60 + u("f") * 38,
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
function homeFor(k: Kind, n: number, w: World) {
  const s = kinds[k],
    u = hash(w.seed, k, n, "home");
  if (s.mode === "water") return pick(pools, u);
  if (s.mode === "both" || s.diet === "fisher") return pick(banks, u);
  if (s.social) {
    const center =
      k === "Elephant"
        ? p(9, -12)
        : k === "Deer"
          ? p(12, 11)
          : pick(grass, hash(w.seed, k, Math.floor(n / 7)));
    return nearest(
      p(center.x + u * 14 - 7, center.z + hash(w.seed, n) * 12 - 6),
      grass,
    )!;
  }
  return pick(grass, u);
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
    version: 2,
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
      if (kind === "Deer" && i < 3) q = [p(6, 7), p(8, 8), p(10, 10)][i];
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
        : pick(grass, hash(seed, "grass", i));
    w.food.push({ ...spot(pt), type, ready: 0 });
  }
  seedBamboo(w);
  createHumans(w);
  climate(w);
  return w;
}
export function climate(w: World) {
  const t = w.time + w.origin,
    d = Math.floor(t / day) % 365,
    h = hour(w),
    // Weather turns over every eight minutes so a sitting can watch fronts pass.
    v = hash(w.seed, "weather", Math.floor(t / 480));
  w.season = d < 75 ? 0 : d < 155 ? 1 : d < 275 ? 2 : 3;
  const rain = [0.26, 0.12, 0.58, 0.36][w.season];
  w.weather = v < rain * 0.2
      ? 4
      : v < rain
        ? 3
        : h < 8 && v < rain + 0.2
          ? 2
          : w.season === 1 && h > 11 && h < 16
            ? 5
            : v > 0.66
              ? 1
              : 0;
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
  note(w, a, "Died near " + place(a) + " · " + reason + ".");
  if (!reason.startsWith("Hunted"))
    w.food.push({
      ...spot(a),
      type: "carrion",
      ready: w.time,
      expires: w.time + day,
    });
  if (w.fox === a.id) successor(w);
}
export const young = (a: Animal, time: number) =>
  time - a.born < Math.min(year * 4, a.life * 0.12);
export function population(w: World) {
  for (const a of w.animals)
    if (a.dead === undefined) {
      if (w.time - a.born >= a.life) die(w, a, "Old age");
      else if (hash(w.seed, a.id, w.time, "ill") < 0.003) {
        a.sick = w.time + day * 2;
        note(w, a, "Fell ill.");
      }
    }
  const old = w.food;
  w.food = old.filter((f) => !f.expires || f.expires > w.time);
  for (const a of w.animals)
    if (a.resource !== undefined) {
      const newIndex = w.food.indexOf(old[a.resource]);
      a.resource = newIndex < 0 ? undefined : newIndex;
    }
  for (const k of names) {
    const live = w.animals.filter((a) => a.kind === k && a.dead === undefined),
      cap = kinds[k].count;
    const u = hash(w.seed, k, w.time, "arrival");
    if (live.length < Math.max(2, cap * 0.9) && u < 0.75) {
      const migrant = spawn(w, k, homeFor(k, w.nextId, w), [], true);
      migrant.female = live.length === 1 ? !live[0].female : migrant.female;
      note(w, migrant, "Arrived from beyond the forest boundary.");
      live.push(migrant);
    }
    if (live.length >= Math.ceil(cap * 1.25)) continue;
    if (
      ["Fish", "Frog", "Hare"].includes(k) &&
      live.length < cap * 0.7 &&
      u < 0.75
    ) {
      for (let i = 0; i < Math.min(4, cap - live.length); i++)
        spawn(w, k, homeFor(k, w.nextId, w), [], true);
    }
    for (const mother of live) {
      if (
        !mother.female ||
        young(mother, w.time) ||
        mother.health < 75 ||
        mother.food < 35 ||
        w.time - mother.lastBirth < day * Math.min(360, kinds[k].life * 12)
      )
        continue;
      const mate = nearest(
        mother,
        live.filter(
          (a) =>
            !a.female &&
            !young(a, w.time) &&
            a.health > 60 &&
            !mother.parents.includes(a.id) &&
            !a.parents.includes(mother.id) &&
            !a.parents.some((id) => mother.parents.includes(id)),
        ),
        60,
      );
      if (mate && hash(w.seed, w.time, mother.id, "birth") < 0.06) {
        const baby = spawn(w, k, mother, [mother, mate]);
        mother.lastBirth = w.time;
        note(w, mother, "Gave birth to " + baby.name + ".");
        note(w, mate, baby.name + " joined the family.");
        break;
      }
    }
  }
  successor(w);
  humanPopulation(w);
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
  if (a.act === "Caching") a.cache = spot(a);
  if (a.act === "Retrieving" && a.cache) {
    a.food = clamp(a.food + 12, 0, 100);
    delete a.cache;
  }
  if (a.act === "Drinking" && shore(a.x, a.z) < 1.4) a.water = 100;
  if (a.act === "Nursing") a.food = 98;
  if (a.act === "Sleeping") dream(w, a);
  if (a.resource !== undefined) {
    const f = w.food[a.resource];
    delete a.resource;
    if (
      f &&
      dist(f, a) < 2 &&
      f.ready <= w.time &&
      kinds[a.kind].eats.includes(f.type)
    ) {
      a.food = clamp(a.food + 49, 0, 100);
      a.learned = spot(a);
      f.ready =
        w.time + (f.type === "carrion" ? day : (w.season === 1 ? 9 : 4) * 3600);
      note(w, a, "Ate " + f.type + " near " + place(a) + ".");
    }
  }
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
    const pool = lines[action];
    if (
      pool.length &&
      (a.id === w.fox ||
        ["Fleeing", "Nursing", "Caching", "Hunting", "Calling"].includes(
          action,
        ) ||
        hash(w.seed, a.id, a.turn) < 0.13)
    ) {
      a.thought = pick(pool, hash(a.kind, a.turn, w.seed));
      a.thoughtAt = w.time;
      note(w, a, a.thought, "thought");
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
          ? 1200
          : a.act === "Sheltering"
            ? 320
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
            mb = rb * rb;
          shift(a, (dx * push * mb) / (ma + mb), (dz * push * mb) / (ma + mb));
          shift(b, (-dx * push * ma) / (ma + mb), (-dz * push * ma) / (ma + mb));
        }
      }
  }
}
function decide(w: World, a: Animal, near: Animal[], nearHumans: Human[] = []) {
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
      a.energy + dt * (resting && !a.path.length ? 1 / 148 : -1 / 650),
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
  const danger = nearest(
    a,
    near.filter(
      (b) =>
        canHunt(b.kind, a.kind) &&
        live(b) &&
        (b.food < 53 || b.kind === "Tiger" || b.kind === "Crocodile"),
    ),
    (night ? 8 : 12) * (1.2 - 0.44 * a.bold) * (w.weather === 2 ? 0.65 : 1),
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
      note(w, a, "Raised an alarm.");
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
    foxDecide(w, a, dt);
    return;
  }
  if (a.act === "Hunting" || a.act === "Fishing") {
    const prey = near.find((b) => b.id === a.target && live(b));
    if (prey && dist(a, prey) < 1.8) {
      if (hash(w.seed, a.id, a.turn, prey.id) < 0.42 + a.bold * 0.23) {
        die(w, prey, "Hunted by " + a.name);
        a.food = 100;
        note(w, a, "Caught a " + prey.kind.toLowerCase() + ".");
      } else {
        prey.health = Math.max(1, prey.health - 12);
        note(w, a, "The prey escaped.");
      }
      act(w, a, "Resting", 95);
      return;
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
  if (a.water < 36 && water && act(w, a, "Drinking", 30, water)) return;
  if (a.food < 52) {
    if (a.cache && act(w, a, "Retrieving", 20, a.cache)) return;
    const prey = nearest(
      a,
      near.filter(
        (b) =>
          live(b) &&
          canHunt(a.kind, b.kind) &&
          !(
            kinds[b.kind].mode === "air" &&
            b.act === "Flying" &&
            s.mode !== "air"
          ),
      ),
      18,
    );
    if (
      prey &&
      u(86) < (s.diet === "hunter" ? 0.52 : 0.08) &&
      act(w, a, s.diet === "fisher" ? "Fishing" : "Hunting", 5, prey, prey)
    )
      return;
    const food = nearest(
      a.learned && dist(a, a.learned) < 20 ? a.learned : a,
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
      food &&
      act(w, a, s.diet === "grazer" ? "Grazing" : "Foraging", 30, food)
    ) {
      a.resource = w.food.indexOf(food);
      return;
    }
    if (a.food < 48 && s.diet === "hunter" && u(22) < 0.13) {
      // Small prey live in the leaf litter outside the individually tracked population.
      a.food += 34;
      note(w, a, "Caught a small rodent in the undergrowth.");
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
    act(w, a, "Sheltering", 320, dist(a, a.home) > 3 ? a.home : undefined)
  )
    return;
  if (
    (a.energy < 18 || (sleep && a.energy < 91)) &&
    a.food > 26 &&
    a.water > 22 &&
    act(w, a, "Sleeping", 1200, dist(a, a.home) > 2 ? a.home : undefined)
  )
    return;
  if (a.kind === "Elephant" && !young(a, w.time)) {
    const calf = group.find((b) => young(b, w.time));
    if (calf && dist(calf, a) > 4) {
      const angle = (a.id * 2.4) % (2 * Math.PI);
      if (
        act(
          w,
          a,
          "Following",
          16,
          p(calf.x + 2 * Math.cos(angle), calf.z + 2 * Math.sin(angle)),
          calf,
        )
      )
        return;
    }
  }
  if (s.social && group.length) {
    const herd = group.sort((a, b) => a.id - b.id)[0];
    if (
      herd.id < a.id &&
      dist(a, herd) > 7 &&
      act(
        w,
        a,
        "Following",
        12,
        p(herd.x + 4 * u(9) - 2, herd.z + 4 * u(10) - 2),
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
    if (t && act(w, a, "Climbing", 30, p(t.x + 1, t.z))) return;
  }
  if (
    a.kind === "Fox" &&
    ((h >= 5 && h < 7) || (h >= 17 && h < 19)) &&
    u(6) < 0.28
  ) {
    const edge = nearest(p(a.home.x + 24, a.home.z), grass);
    if (edge && act(w, a, "Exploring", 25, edge)) return;
  }
  if (u(1) < 0.38 && a.act !== "Watching") {
    act(
      w,
      a,
      a.kind === "Turtle" || a.kind === "Crocodile" ? "Basking" : "Watching",
      25 + Math.floor(u(5) * 67),
    );
    return;
  }
  const roaming = s.diet === "hunter" || a.kind === "Fox",
    radius = roaming ? 40 : 22;
  for (let i = 0; i < 6; i++) {
    const ang = u(i + 11) * Math.PI * 2,
      d = (5 + u(i + 20) * 11) * (0.75 + a.curiosity * 0.5);
    const center = dist(a, a.home) > radius ? a.home : a;
    const dest = p(center.x + Math.sin(ang) * d, center.z + Math.cos(ang) * d);
    if (a.avoid && dist(dest, a.avoid) < 8) continue;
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
    villageEnvTick(w.village, w.weather, w.season, w.time);
  }
  if ((w.time + w.origin) % day === 0) population(w);
  const cells = new Map<number, Animal[]>();
  for (const a of w.animals)
    if (live(a)) {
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
      decide(w, a, near, nearHumans);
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
  const clock = w.origin + w.time;
  const sl = sleepTime(clock);
  return {
    time: w.time,
    origin: w.origin,
    // the island's own day count: 1 on the calendar day it was made, +1 each midnight since
    day: Math.floor(clock / day) - Math.floor(w.origin / day) + 1,
    weather: w.weather,
    level: w.level,
    season: w.season,
    fox: w.fox,
    part: part(clock),
    sleepLeft: sl ? sl.left : 0,
    moon: moon(clock),
    tide: tide(clock, w.seed),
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
      guarded: isGuarded(w.village, w.time),
    },
    fruit: w.food
      .filter((f) => f.type === "fruit" && f.ready <= w.time)
      .map(spot),
  };
}
export type Snapshot = ReturnType<typeof snapshot>;
export type Visible = Snapshot["animals"][number];
export type VisibleHuman = Snapshot["humans"][number];

/** Fill the fox-layer fields on animals from a save written before the mind existed. */
export function hydrate(w: World) {
  if (!w.food.some((f) => f.type === "bamboo")) seedBamboo(w);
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
  }
  if (!w.village || !Array.isArray(w.village.buildings)) {
    w.village = createVillage(w.seed);
  }
  if (!Array.isArray(w.humans)) {
    w.humans = [];
    createHumans(w);
  }
  for (const h of w.humans) {
    if (!h.cool || typeof h.cool !== "object") h.cool = {};
    if (!Array.isArray(h.recent)) h.recent = [];
    if (!Array.isArray(h.memory)) h.memory = [];
    if (!Array.isArray(h.parents)) h.parents = [];
    if (!Array.isArray(h.path)) h.path = [];
    if (h.plan === undefined) h.plan = null;
    if (h.carrying === undefined) h.carrying = null;
  }
  w.version = 2;
  return w;
}

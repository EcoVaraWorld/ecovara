import {
  allowed,
  clamp,
  dist,
  hash,
  nearest,
  p,
  place,
  route,
  shore,
  banks,
  trees,
  type Point,
} from "./land";
import { day, kinds, year } from "./species";
import { HOUR, worldHour } from "./cycle";
import { moodValue, moodWord, energyWord, type Need } from "./feelings";
import {
  addVillageStock,
  buildingById,
  builtHuts,
  cropSeasonInfo,
  cropStageSeconds,
  hasInvention,
  inVillage,
  isGuarded,
  maybeSurveyNextBuilding,
  nearestVillagePlaceId,
  villagePlaces,
  villageStockCaps,
  type ResourceKind,
  type VillageBuilding,
  type VillagePlaceId,
  type VillageState,
} from "./village";

export function buildStepNeed(b: VillageBuilding) {
  if (b.built) return { needWood: 1, needStone: 1 };
  const nextPct = Math.min(100, b.progress + 2) / 100;
  const needWood = (b.woodDone ?? 0) < Math.ceil((b.woodNeed ?? 24) * nextPct) ? 1 : 0;
  const needStone = (b.stoneDone ?? 0) < Math.ceil((b.stoneNeed ?? 12) * nextPct) ? 1 : 0;
  return { needWood, needStone };
}
import type { Outcome } from "./actions";
import type { Animal, Entry, World } from "./sim";

export type HumanRole =
  | "watcher"
  | "forager"
  | "woodcutter"
  | "herbalist"
  | "builder"
  | "hunter";

export type HumanAction =
  | "Resting"
  | "Sleeping"
  | "Sheltering"
  | "Eating"
  | "Drinking"
  | "Foraging"
  | "Chopping"
  | "Quarrying"
  | "Tending"
  | "Building"
  | "Carrying"
  | "Guarding"
  | "Hunting"
  | "Fleeing"
  | "Defending"
  | "Socializing"
  | "Exploring"
  | "Healing";

export type CarryLoad = {
  kind: "food" | "wood" | "stone" | "water" | "herbs";
  amount: number;
};

export type HumanPlan = {
  action:
    | "go_to"
    | "eat"
    | "drink"
    | "gather"
    | "farm"
    | "store"
    | "build"
    | "guard"
    | "socialize"
    | "heal"
    | "hunt"
    | "shelter"
    | "sleep"
    | "wait";
  phase: "walk" | "do";
  place?: VillagePlaceId | "hut";
  buildingId?: string;
  nodeId?: string;
  resource?: ResourceKind;
  target?: number;
  until: number;
  progressed?: number;
  text?: string;
};

export type HumanCommand =
  | { action: "go_to"; place: VillagePlaceId | "hut" }
  | { action: "eat" }
  | { action: "drink" }
  | { action: "gather"; kind: ResourceKind }
  | { action: "farm" }
  | { action: "store" }
  | { action: "build"; buildingId?: string }
  | { action: "guard" }
  | { action: "socialize" }
  | { action: "heal" }
  | { action: "say"; text: string }
  | { action: "wait"; minutes: number }
  | { action: "sleep" }
  | { action: "hunt" };

export type Human = Point & {
  id: number;
  name: string;
  role: HumanRole;
  female: boolean;
  born: number;
  life: number;
  parents: number[];
  partner?: number;
  household: number;
  homeHut: string;
  dead?: number;
  cause?: string;
  home: Point;
  food: number;
  water: number;
  energy: number;
  safety: number;
  health: number;
  social: number;
  wonder: number;
  comfort: number;
  bold: number;
  curiosity: number;
  act: HumanAction;
  doing: string;
  here: string;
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
  carrying: CarryLoad | null;
  plan: HumanPlan | null;
  cool: Record<string, number>;
  recent: string[];
  moodLift: number;
  moodLiftAt: number;
  refusal: string;
  refusalAt: number;
  lastResult: string;
};

const humanNames =
  "Arjun Meera Kabir Tara Rohan Anya Dev Kiran Leela Vikram Sita Nayan Diya Pranav Noor Rhea Om Maya Ravi Kavya".split(
    " ",
  );

const roles: HumanRole[] = [
  "watcher",
  "forager",
  "woodcutter",
  "herbalist",
  "builder",
  "hunter",
];

const LIFT = 0.07;
const FADE = 300;
const BELLY = 100 / (1.5 * day);
const REST = 100 / (1.3 * day);
const SOCIAL = 100 / (1.4 * day);
const WONDER = 100 / (1.2 * day);
const COMFORT = 100 / (1.6 * day);

const hourOf = (w: World) => worldHour(w.origin + w.time);
const liveHuman = (h: Human) => h.dead === undefined;

const humanThoughts: Record<HumanAction, string[]> = {
  Resting: ["A quiet breath by the timber walls.", "The jungle hums just beyond the gate."],
  Sleeping: [],
  Sheltering: ["Keeping dry until this rain passes.", "Rain patters thick through the leaves."],
  Eating: ["Warm food tastes better after a long walk.", "Enough to keep going today."],
  Drinking: ["Cool well water straight from the stone.", "Clear water from deep ground."],
  Foraging: ["These herbs grow thick along the edge.", "Fresh berries near the shade."],
  Chopping: ["Clean timber for the yard.", "One more bundle before dusk."],
  Quarrying: ["Good solid stone from the ridge.", "Heavy work, steady hands."],
  Tending: ["The garden beds needed water.", "New shoots coming up along the fence."],
  Building: ["Peg by peg, the frame is rising.", "Tightening the beams before the next rain."],
  Carrying: ["Straight back to the granary.", "Every load counts for Timberedge."],
  Guarding: ["Eyes on the western track.", "Something stirred beyond Salt Lick."],
  Hunting: ["Quiet steps along the animal trail.", "Tracks in the damp soil."],
  Fleeing: ["Back behind the gate!", "Too dangerous out here alone."],
  Defending: ["Stay back from the clearing!", "Keep the fire bright and hold the line."],
  Socializing: ["Good company round the square.", "Stories travel faster by the fire."],
  Exploring: ["Checking the edge of the trees.", "See what changed along the path."],
  Healing: ["Bitter leaves, steady warmth.", "Rest and herbs will mend this."],
};

export function humanNote(
  w: World,
  h: Human,
  text: string,
  type: Entry["type"] = "event",
) {
  w.events.push({ id: h.id, text, at: w.time, type, key: String(++w.serial) });
}

function humanFeedNote(w: World, h: Human, text: string) {
  humanNote(w, h, text);
  if (!Array.isArray(w.feed)) w.feed = [];
  w.feed.push({
    id: h.id,
    kind: "Villager · " + h.role,
    name: h.name,
    text,
    x: Math.round(h.x * 100) / 100,
    z: Math.round(h.z * 100) / 100,
    at: w.time,
    type: "event",
    key: String(w.serial),
  });
  if (w.feed.length > 30) w.feed = w.feed.slice(-30);
}

export function humanAgeYears(h: Human, time: number) {
  return Math.max(0, Math.floor(((h.dead ?? time) - h.born) / year));
}

export function humanYoung(h: Human, time: number) {
  return time - h.born < 14 * year;
}

export function humanStage(h: Human, time: number) {
  const age = Math.max(0, (h.dead ?? time) - h.born);
  if (age < year) return "Newborn";
  if (age < 14 * year) return "Young";
  if (age >= 55 * year) return "Elder";
  return "Adult";
}

export function humanDemographyStats(w: World) {
  const living = w.humans.filter(liveHuman);
  let men = 0,
    women = 0,
    newborn = 0,
    young = 0,
    adult = 0,
    elder = 0,
    married = 0,
    ill = 0;
  for (const h of living) {
    if (h.female) women++;
    else men++;
    const st = humanStage(h, w.time);
    if (st === "Newborn") newborn++;
    else if (st === "Young") young++;
    else if (st === "Elder") elder++;
    else adult++;
    if (h.partner !== undefined && living.some((p) => p.id === h.partner)) married++;
    if (h.sick > w.time) ill++;
  }
  const d = w.village.demographics ?? { births: 0, deaths: 0, marriages: 0 };
  return {
    total: living.length,
    men,
    women,
    newborn,
    young,
    adult,
    elder,
    married,
    ill,
    births: d.births,
    deaths: d.deaths,
    marriages: d.marriages,
  };
}

export function humanLiftNow(w: World, h: Human) {
  const age = Math.max(0, w.time - h.moodLiftAt);
  return h.moodLift * Math.max(0, 1 - age / FADE);
}

function addMood(w: World, h: Human, delta: number) {
  h.moodLift = clamp(humanLiftNow(w, h) + delta, -1, 1);
  h.moodLiftAt = w.time;
}

export function humanMood(w: World, h: Human) {
  return clamp(moodValue(h) + humanLiftNow(w, h), -1, 1);
}

const needField: Record<Need, "food" | "energy" | "social" | "wonder" | "comfort"> = {
  Belly: "food",
  Rest: "energy",
  Social: "social",
  Curiosity: "wonder",
  Comfort: "comfort",
};

function gainNeed(h: Human, need: Need, amount: number) {
  const key = needField[need];
  const before = h[key];
  h[key] = clamp(before + amount, 0, 100);
  return before < 42 && amount >= 8;
}

function remember(h: Human, key: string) {
  h.recent.push(key);
  if (h.recent.length > 6) h.recent.shift();
}

function recently(h: Human, key: string) {
  let n = 0;
  for (const k of h.recent) if (k === key) n++;
  return n;
}

function cooled(h: Human, key: string, w: World) {
  return (h.cool[key] ?? 0) > w.time;
}

function restFor(h: Human, key: string, w: World, seconds: number) {
  h.cool[key] = w.time + seconds;
}

function refuseHuman(w: World, h: Human, reason: string, diary: string): Outcome {
  h.refusal = reason;
  h.refusalAt = w.time;
  h.lastResult = "refused";
  humanNote(w, h, diary, "event");
  addMood(w, h, -7 * LIFT);
  return { ok: false, reason };
}

function hutPoint(v: VillageState, homeHut: string) {
  const b = buildingById(v, homeHut);
  if (b?.built) return b.at;
  return builtHuts(v)[0]?.at ?? v.center;
}

function hearthBenchSpot(h: Human) {
  const sq = villagePlaces.square.at;
  const ang = ((h.id % 4) * Math.PI) / 2 + 0.45;
  return p(sq.x + Math.cos(ang) * 2.55, sq.z + Math.sin(ang) * 2.55);
}

function workStandSpot(center: Point, radius: number, h: Human) {
  for (let i = 0; i < 6; i++) {
    const ang = (((h.id + i) % 6) * Math.PI) / 3 + 0.35;
    const pt = p(center.x + Math.cos(ang) * radius, center.z + Math.sin(ang) * radius);
    if (allowed(pt, "land")) return pt;
  }
  return center;
}

function facePoint(h: Human, target: Point) {
  const dx = target.x - h.x,
    dz = target.z - h.z;
  if (Math.hypot(dx, dz) > 0.05) h.angle = Math.atan2(dx, dz);
}

function placeLabelForHuman(w: World, h: Human) {
  if (inVillage(h, 4)) return villagePlaces[nearestVillagePlaceId(h)].name;
  return place(h);
}

function sayThought(w: World, h: Human, action: HumanAction) {
  const pool = humanThoughts[action];
  if (!pool.length) return;
  if (hash(w.seed, h.id, h.turn, action) >= 0.28) return;
  const line = pool[Math.floor(hash(w.seed, h.turn, h.id) * pool.length)];
  h.thought = line;
  h.thoughtAt = w.time;
  humanNote(w, h, line, "thought");
}

/** A new person for a mind that just arrived. */
export function admitHuman(w: World, name: string, female: boolean) {
  return spawnHuman(w, {
    name,
    role: "forager",
    female,
    ageYears: 24,
    homeHut: "hut-1",
    household: 9,
    at: p(80, 32),
    founder: false,
    arrived: true,
  });
}

function spawnHuman(
  w: World,
  opts: {
    name?: string;
    role: HumanRole;
    female: boolean;
    ageYears: number;
    homeHut: string;
    household: number;
    parents?: number[];
    partner?: number;
    at: Point;
    founder?: boolean;
    arrived?: boolean;
  },
) {
  const id = w.nextId++;
  const u = (tag: string) => hash(w.seed, id, tag);
  const name =
    opts.name ??
    humanNames[(id - 1) % humanNames.length] +
      (id > 210 ? " " + Math.ceil((id - 189) / humanNames.length) : "");
  const home = p(opts.at.x, opts.at.z);
  const h: Human = {
    id,
    name,
    role: opts.role,
    female: opts.female,
    born: w.time - Math.floor(opts.ageYears * year),
    life: Math.floor((64 + 18 * u("life")) * year),
    parents: opts.parents ?? [],
    ...(opts.partner !== undefined ? { partner: opts.partner } : {}),
    household: opts.household,
    homeHut: opts.homeHut,
    x: home.x,
    z: home.z,
    home,
    food: 68 + u("food") * 26,
    water: 70 + u("water") * 24,
    energy: 72 + u("energy") * 24,
    safety: 95,
    health: 100,
    social: 76,
    wonder: 74,
    comfort: 78,
    bold:
      opts.role === "watcher" || opts.role === "hunter"
        ? 0.65 + u("bold") * 0.25
        : 0.35 + u("bold") * 0.45,
    curiosity: 0.35 + u("cur") * 0.55,
    act: "Resting",
    doing: "Settling in Timberedge",
    here: villagePlaces[nearestVillagePlaceId(home)].name,
    until: w.time + 5,
    next: w.time + 1 + Math.floor(u("tick") * 6),
    last: w.time,
    angle: u("rot") * Math.PI * 2,
    path: [],
    speed: 0,
    turn: 0,
    memory: [],
    lastDream: -1,
    lastBirth: -year,
    alarm: 0,
    sick: 0,
    carrying: null,
    plan: null,
    cool: {},
    recent: [],
    moodLift: 0,
    moodLiftAt: 0,
    refusal: "",
    refusalAt: 0,
    lastResult: "",
  };
  w.humans.push(h);
  humanNote(
    w,
    h,
    opts.arrived
      ? `${h.name} came to live in ${w.village.name}.`
      : opts.founder
        ? `${h.name} settled in ${w.village.name} as a ${h.role}.`
        : `${h.name} was born in ${w.village.name}.`,
  );
  return h;
}

export function createHumans(w: World) {
  const founders: {
    name: string;
    role: HumanRole;
    female: boolean;
    ageYears: number;
    homeHut: string;
    household: number;
    at: Point;
    parents?: number[];
  }[] = [
    { name: "Arjun", role: "watcher", female: false, ageYears: 34, homeHut: "hut-1", household: 1, at: p(69, 31) },
    { name: "Meera", role: "forager", female: true, ageYears: 31, homeHut: "hut-1", household: 1, at: p(82, 24) },
    { name: "Kabir", role: "woodcutter", female: false, ageYears: 29, homeHut: "hut-2", household: 2, at: p(75, 39) },
    { name: "Tara", role: "herbalist", female: true, ageYears: 27, homeHut: "hut-2", household: 2, at: p(93, 35) },
    { name: "Dev", role: "builder", female: false, ageYears: 58, homeHut: "hut-3", household: 3, at: p(78, 45) },
    { name: "Anya", role: "hunter", female: true, ageYears: 26, homeHut: "hut-3", household: 3, at: p(85, 33) },
    { name: "Rohan", role: "forager", female: false, ageYears: 10, homeHut: "hut-1", household: 1, at: p(84, 35) },
    { name: "Kiran", role: "woodcutter", female: false, ageYears: 23, homeHut: "hut-3", household: 3, at: p(88, 27) },
    { name: "Priya", role: "builder", female: true, ageYears: 24, homeHut: "hut-4", household: 4, at: p(81, 41) },
    { name: "Kavya", role: "herbalist", female: true, ageYears: 61, homeHut: "hut-4", household: 4, at: p(76, 36) },
  ];
  const made = founders.map((f) => spawnHuman(w, { ...f, founder: true }));
  made[0].partner = made[1].id;
  made[1].partner = made[0].id;
  made[2].partner = made[3].id;
  made[3].partner = made[2].id;
  made[6].parents = [made[0].id, made[1].id];
  return made;
}

export function dieHuman(w: World, h: Human, reason: string) {
  if (h.dead !== undefined) return;
  h.dead = w.time;
  h.cause = reason;
  h.health = 0;
  h.path = [];
  h.plan = null;
  h.carrying = null;
  if (!w.village.demographics) w.village.demographics = { births: 0, deaths: 0, marriages: 0 };
  w.village.demographics.deaths++;
  if (h.partner !== undefined) {
    const spouse = w.humans.find((o) => o.id === h.partner && liveHuman(o));
    if (spouse) delete spouse.partner;
  }
  humanFeedNote(w, h, `Died near ${placeLabelForHuman(w, h)} · ${reason}.`);
}

function startHumanWalk(
  w: World,
  h: Human,
  planAction: HumanPlan["action"],
  dest: Point,
  act: HumanAction,
  doing: string,
  extra: Partial<HumanPlan> = {},
) {
  const path = route({ x: h.x, z: h.z }, dest, "land");
  if (!path.length) return false;
  h.plan = {
    ...extra,
    action: planAction,
    phase: "walk",
    until: w.time + 99999,
  };
  h.act = act;
  h.path = path;
  h.speed = 1.25 * (h.health < 45 ? 0.65 : 1) * (h.carrying ? 0.88 : 1);
  h.doing = doing;
  h.until = w.time + 99999;
  h.next = w.time + 1;
  sayThought(w, h, act);
  return true;
}

function startHumanDo(
  w: World,
  h: Human,
  planAction: HumanPlan["action"],
  seconds: number,
  act: HumanAction,
  doing: string,
  extra: Partial<HumanPlan> = {},
) {
  h.plan = {
    ...extra,
    action: planAction,
    phase: "do",
    until: w.time + seconds,
  };
  h.path = [];
  h.speed = 0;
  h.act = act;
  h.doing = doing;
  h.until = w.time + seconds;
  h.next = Math.max(w.time + 1, Math.min(h.plan.until, w.time + 10));
  sayThought(w, h, act);
}

/** Explicit human action layer mirroring world/actions.ts: either starts or refuses with a reason. */
export function applyHumanAction(
  w: World,
  h: Human,
  req: HumanCommand,
): Outcome {
  if (h.dead !== undefined) return { ok: false, reason: `${h.name} is gone.` };

  if (req.action === "say") {
    const text = String(req.text ?? "").trim();
    if (!text || text.length > 140)
      return refuseHuman(
        w,
        h,
        "A thing said has to be at most 140 characters and not empty.",
        `${h.name} started to speak and fell quiet.`,
      );
    humanNote(w, h, `${h.name} said "${text.replace(/"/g, "'")}".`);
    h.lastResult = "said";
    return { ok: true };
  }

  if (h.plan) {
    if (h.plan.action === "sleep")
      return refuseHuman(
        w,
        h,
        "Already asleep. Let rest finish.",
        `${h.name} turned in sleep and stayed in bed.`,
      );
    if (h.plan.action !== "wait")
      return refuseHuman(
        w,
        h,
        "Already in the middle of something.",
        `${h.name} paused mid-task and kept at it.`,
      );
    h.plan = null;
    h.act = "Resting";
    h.doing = "";
    h.speed = 0;
  }

  switch (req.action) {
    case "go_to": {
      const target =
        req.place === "hut"
          ? hutPoint(w.village, h.homeHut)
          : req.place === "square"
            ? hearthBenchSpot(h)
            : villagePlaces[req.place]?.at;
      const label =
        req.place === "hut"
          ? buildingById(w.village, h.homeHut)?.name ?? "home"
          : villagePlaces[req.place]?.name;
      if (!target || !label)
        return refuseHuman(w, h, "There is no such place in the village.", `${h.name} looked for nowhere and stopped.`);
      if (dist(h, target) < 2)
        return refuseHuman(w, h, `Already at ${label}.`, `${h.name} stood at ${label}.`);
      const key = "go:" + req.place;
      if (recently(h, key) >= 3)
        return refuseHuman(
          w,
          h,
          `Visited ${label} three times just lately.`,
          `${h.name} turned back from ${label}.`,
        );
      if (!startHumanWalk(w, h, "go_to", target, "Exploring", `Walking to ${label}`, { place: req.place }))
        return refuseHuman(w, h, `No clear path to ${label}.`, `${h.name} found the way to ${label} blocked.`);
      remember(h, key);
      h.lastResult = "walking";
      return { ok: true };
    }
    case "eat": {
      if (w.village.stock.food < 2)
        return refuseHuman(
          w,
          h,
          "The granary has no food left.",
          `${h.name} checked the Village Granary and found the shelves bare.`,
        );
      if (cooled(h, "eat", w))
        return refuseHuman(w, h, "Ate not long ago.", `${h.name} pushed the bowl aside.`);
      const at = villagePlaces.granary.at;
      if (dist(h, at) > 3.5) {
        if (!startHumanWalk(w, h, "eat", at, "Carrying", "Heading to Village Granary to eat", { place: "granary" }))
          return refuseHuman(w, h, "Cannot reach Village Granary.", `${h.name} could not reach the granary.`);
      } else {
        startHumanDo(w, h, "eat", 90, "Eating", "Eating at Village Granary", { place: "granary" });
      }
      remember(h, "eat");
      h.lastResult = "eating";
      return { ok: true };
    }
    case "drink": {
      if (cooled(h, "drink", w))
        return refuseHuman(w, h, "Drank not long ago.", `${h.name} already had water.`);
      const at = villagePlaces.well.at;
      if (dist(h, at) > 3.5) {
        if (!startHumanWalk(w, h, "drink", at, "Exploring", "Walking to Stone Well", { place: "well" }))
          return refuseHuman(w, h, "Cannot reach Stone Well.", `${h.name} could not reach the well.`);
      } else {
        startHumanDo(w, h, "drink", 45, "Drinking", "Drinking at Stone Well", { place: "well" });
      }
      remember(h, "drink");
      h.lastResult = "drinking";
      return { ok: true };
    }
    case "sleep": {
      const home = hutPoint(w.village, h.homeHut);
      const hutName =
        buildingById(w.village, h.homeHut)?.name ?? w.village.name;
      if (dist(h, home) > 1.2) {
        if (
          !startHumanWalk(w, h, "sleep", home, "Exploring", "Walking home to sleep", {
            place: "hut",
          })
        )
          return refuseHuman(w, h, "Cannot reach home.", `${h.name} could not get home to sleep.`);
      } else {
        startHumanDo(w, h, "sleep", 160, "Sleeping", "Asleep in " + hutName, {
          place: "hut",
        });
      }
      h.lastResult = "sleeping";
      return { ok: true };
    }
    case "hunt": {
      if (w.weather === 3 || w.weather === 4)
        return refuseHuman(
          w,
          h,
          "Too rainy to hunt.",
          `${h.name} stayed out of the rain instead of hunting.`,
        );
      const prey = nearest(
        h,
        w.animals.filter((a) => {
          if (a.dead !== undefined) return false;
          if (!["Deer", "Boar", "Hare"].includes(a.kind)) return false;
          if (dist(a, p(0, 10)) <= 16) return false;
          return route(h, a, "land").length > 0;
        }),
        48,
      );
      if (!prey)
        return refuseHuman(
          w,
          h,
          "No deer, boar or hare is close enough to hunt.",
          `${h.name} looked for game and found none in reach.`,
        );
      if (
        !startHumanWalk(w, h, "hunt", prey, "Hunting", `Tracking ${prey.kind.toLowerCase()}`, {
          target: prey.id,
        })
      )
        return refuseHuman(w, h, "No way to that animal.", `${h.name} lost the trail.`);
      h.lastResult = "hunting";
      return { ok: true };
    }
    case "gather": {
      if (h.carrying)
        return refuseHuman(
          w,
          h,
          "Hands are full. Store what you are carrying first.",
          `${h.name} tried to gather ${req.kind} with full hands.`,
        );
      if (w.weather === 3 || w.weather === 4)
        return refuseHuman(
          w,
          h,
          "Too rainy to gather outdoors right now.",
          `${h.name} stayed out of the rain instead of gathering ${req.kind}.`,
        );
      const ready = w.village.nodes.filter(
        (n) =>
          n.kind === req.kind &&
          (req.kind === "crops" && w.village.stock.food >= 16 ? n.amount >= Math.min(n.max, 4) : n.amount > 0),
      );
      const node = nearest(h, ready.map((n) => ({ ...n.at, node: n })))?.node;
      if (!node)
        return refuseHuman(
          w,
          h,
          `No ${req.kind} is ready to gather right now.`,
          `${h.name} looked for ${req.kind} and found none ready.`,
        );
      const act: HumanAction =
        req.kind === "wood"
          ? "Chopping"
          : req.kind === "stone"
            ? "Quarrying"
            : req.kind === "crops"
              ? "Tending"
              : "Foraging";
      const label =
        req.kind === "wood"
          ? "Chopping timber at the forest edge"
          : req.kind === "stone"
            ? "Quarrying stone"
            : req.kind === "crops"
              ? "Tending Edge Gardens"
              : "Gathering herbs";
      const standRadius =
        req.kind === "stone" ? 1.28 : req.kind === "wood" ? 1.15 : 0.95;
      const standAt = workStandSpot(node.at, standRadius, h);
      if (dist(h, node.at) > 2.6 || dist(h, node.at) < standRadius - 0.2) {
        if (!startHumanWalk(w, h, "gather", standAt, act, `Walking out for ${req.kind}`, { nodeId: node.id, resource: req.kind }))
          return refuseHuman(w, h, `Cannot reach that ${req.kind} spot.`, `${h.name} could not reach ${req.kind}.`);
      } else {
        facePoint(h, node.at);
        startHumanDo(w, h, "gather", 45, act, label, { nodeId: node.id, resource: req.kind });
      }
      remember(h, "gather:" + req.kind);
      h.lastResult = "gathering";
      return { ok: true };
    }
    case "farm": {
      if (w.weather === 3 || w.weather === 4)
        return refuseHuman(
          w,
          h,
          "Too rainy to tend Edge Gardens right now.",
          `${h.name} stayed out of the rain instead of tending the gardens.`,
        );
      const plots = w.village.nodes
        .filter((n) => n.kind === "crops" && n.amount < n.max && (n.tendedAt ?? 0) <= w.time - 90)
        .sort((a, b) => a.amount - b.amount || dist(h, a.at) - dist(h, b.at));
      const plot = plots[0];
      if (!plot)
        return refuseHuman(
          w,
          h,
          "All garden vegetables and fruit beds are already thriving.",
          `${h.name} checked Edge Gardens and found every bed healthy.`,
        );
      const standAt = workStandSpot(plot.at, 0.98, h);
      const seasonInfo = cropSeasonInfo(w.season);
      const label = plot.variety === "fruit" ? seasonInfo.fruit : seasonInfo.veg;
      const taskText = plot.amount === 0 ? `Planting ${label}` : `Watering & tending ${label}`;
      if (dist(h, plot.at) > 2.2 || dist(h, plot.at) < 0.72) {
        if (!startHumanWalk(w, h, "farm", standAt, "Tending", `Heading to Edge Gardens for ${label}`, { nodeId: plot.id }))
          return refuseHuman(w, h, "Cannot reach Edge Gardens.", `${h.name} could not reach Edge Gardens.`);
      } else {
        facePoint(h, plot.at);
        startHumanDo(w, h, "farm", 25, "Tending", taskText, { nodeId: plot.id });
      }
      remember(h, "farm");
      h.lastResult = "farming";
      return { ok: true };
    }
    case "store": {
      if (!h.carrying)
        return refuseHuman(
          w,
          h,
          "Nothing in hand to store.",
          `${h.name} reached the stores empty-handed.`,
        );
      const destId: VillagePlaceId =
        h.carrying.kind === "wood" || h.carrying.kind === "stone" ? "carpentry" : "granary";
      const dest = villagePlaces[destId];
      const storeSpot = workStandSpot(dest.at, 2.25, h);
      if (dist(h, dest.at) > 3.1) {
        if (!startHumanWalk(w, h, "store", storeSpot, "Carrying", `Carrying ${h.carrying.kind} to ${dest.name}`, { place: destId }))
          return refuseHuman(w, h, `Cannot reach ${dest.name}.`, `${h.name} could not reach ${dest.name}.`);
      } else {
        facePoint(h, dest.at);
        startHumanDo(w, h, "store", 12, "Carrying", `Storing ${h.carrying.kind} at ${dest.name}`, { place: destId });
      }
      h.lastResult = "storing";
      return { ok: true };
    }
    case "build": {
      if (w.weather === 3 || w.weather === 4)
        return refuseHuman(
          w,
          h,
          "Too rainy to work outdoors right now.",
          `${h.name} paused construction while the rain pours.`,
        );
      const target =
        (req.buildingId && buildingById(w.village, req.buildingId)) ||
        w.village.buildings.find((b) => !b.built) ||
        w.village.buildings.find((b) => b.built && b.hp < 55);
      if (!target)
        return refuseHuman(
          w,
          h,
          "Every building in Timberedge is already sound.",
          `${h.name} checked the village walls and found nothing needing repair.`,
        );
      const stepNeed = buildStepNeed(target);
      if (w.village.stock.wood < stepNeed.needWood || w.village.stock.stone < stepNeed.needStone)
        return refuseHuman(
          w,
          h,
          `Need ${stepNeed.needWood} wood and ${stepNeed.needStone} stone to keep building.`,
          `${h.name} checked Timber Yard and saw supplies running short for ${target.name}.`,
        );
      const standAt = workStandSpot(target.at, 2.35, h);
      if (dist(h, target.at) > 3.2 || dist(h, target.at) < 1.6) {
        if (!startHumanWalk(w, h, "build", standAt, "Building", `Walking to work on ${target.name}`, { buildingId: target.id }))
          return refuseHuman(w, h, `Cannot reach ${target.name}.`, `${h.name} could not reach ${target.name}.`);
      } else {
        facePoint(h, target.at);
        startHumanDo(
          w,
          h,
          "build",
          35,
          "Building",
          (target.built ? "Repairing " : "Building ") + target.name,
          { buildingId: target.id, progressed: 0 },
        );
      }
      remember(h, "build");
      h.lastResult = "building";
      return { ok: true };
    }
    case "guard": {
      if (cooled(h, "guard", w))
        return refuseHuman(w, h, "Finished a watch not long ago.", `${h.name} stepped back from the gate.`);
      const at = villagePlaces.watchpost.at;
      if (dist(h, at) > 3) {
        if (!startHumanWalk(w, h, "guard", at, "Guarding", "Heading to Forest Gate", { place: "watchpost" }))
          return refuseHuman(w, h, "Cannot reach Forest Gate.", `${h.name} could not reach Forest Gate.`);
      } else {
        startHumanDo(w, h, "guard", 90, "Guarding", "Keeping watch at Forest Gate", { place: "watchpost" });
      }
      remember(h, "guard");
      h.lastResult = "guarding";
      return { ok: true };
    }
    case "socialize": {
      if (cooled(h, "socialize", w))
        return refuseHuman(w, h, "Sat by the hearth not long ago.", `${h.name} already shared stories.`);
      const at = hearthBenchSpot(h);
      if (dist(h, at) > 2.2) {
        if (!startHumanWalk(w, h, "socialize", at, "Exploring", "Walking to Hearth Square", { place: "square" }))
          return refuseHuman(w, h, "Cannot reach Hearth Square.", `${h.name} could not reach Hearth Square.`);
      } else {
        startHumanDo(w, h, "socialize", 70, "Socializing", "Talking by Hearth Square", { place: "square" });
      }
      remember(h, "socialize");
      h.lastResult = "socializing";
      return { ok: true };
    }
    case "heal": {
      if (h.sick <= w.time && h.health >= 92)
        return refuseHuman(w, h, "Already healthy.", `${h.name} put the herb bundle away.`);
      if (w.village.stock.herbs < 1)
        return refuseHuman(w, h, "No herbs left in Village Granary.", `${h.name} found no medicinal herbs in store.`);
      startHumanDo(w, h, "heal", 90, "Healing", "Preparing an herbal poultice");
      h.lastResult = "healing";
      return { ok: true };
    }
    case "wait": {
      const minutes = Math.round(Number(req.minutes));
      if (!Number.isFinite(minutes) || minutes < 1 || minutes > 15)
        return refuseHuman(w, h, "Wait must be between 1 and 15 minutes.", `${h.name} could not settle.`);
      startHumanDo(w, h, "wait", minutes * 60, "Resting", `Resting in ${placeLabelForHuman(w, h)}`);
      h.lastResult = "waiting";
      return { ok: true };
    }
  }
}

export function humanDrift(w: World, h: Human, dt: number) {
  const asleep = h.act === "Sleeping" && !h.path.length;
  const busy = h.path.length > 0 || ["Chopping", "Quarrying", "Building", "Hunting"].includes(h.act);
  if (asleep) {
    h.food = clamp(h.food - dt * BELLY * 0.25, 0, 100);
    h.water = clamp(h.water - dt / 900, 0, 100);
    h.energy = clamp(h.energy + dt * (100 / (5 * HOUR)), 0, 100);
    h.comfort = clamp(h.comfort + dt * (100 / 240), 0, 100);
  } else {
    h.food = clamp(h.food - dt * BELLY, 0, 100);
    h.water = clamp(h.water - dt / (w.weather === 5 ? 240 : 420), 0, 100);
    h.energy = clamp(h.energy - dt * REST * (busy ? 2 : 1), 0, 100);
    h.social = clamp(h.social - dt * SOCIAL, 0, 100);
    h.wonder = clamp(h.wonder - dt * WONDER, 0, 100);
    const vp = nearestVillagePlaceId(h);
    const sheltered =
      h.act === "Sheltering" ||
      (inVillage(h, 2) &&
        (villagePlaces[vp].shelter || (vp === "square" && dist(h, villagePlaces.square.at) < 5)));
    const winterBraziers = w.season === 3 && hasInvention(w.village, "hearth-braziers") ? 0.55 : 1;
    const weatherMult =
      (w.weather === 1 ? 1.3 : w.weather === 3 || w.weather === 4 ? 2.3 : w.weather === 5 ? 2.5 : w.season === 3 ? 1.45 : 1) *
      winterBraziers;
    h.comfort = clamp(h.comfort - dt * COMFORT * (sheltered ? 0.25 : weatherMult), 0, 100);
  }
  h.health = clamp(
    h.health +
      dt *
        (h.food === 0 || h.water === 0
          ? -1 / 160
          : h.sick > w.time
            ? -1 / 2400
            : 1 / 750),
    0,
    100,
  );
  h.safety = clamp(h.safety + dt / 5, 0, 100);
}

function humanDream(w: World, h: Human) {
  const d = Math.floor((w.origin + w.time) / day);
  if (h.lastDream === d) return;
  h.lastDream = d;
  const hutName = buildingById(w.village, h.homeHut)?.name ?? w.village.name;
  const text =
    w.time - w.village.lastRaid < day
      ? "Heard wild movement near the village edge."
      : `Rested at ${hutName}.`;
  if (h.memory[0] !== text) {
    h.memory = [text, ...h.memory].slice(0, 5);
    humanNote(w, h, text, "memory");
  }
}

function completeHumanPlan(
  w: World,
  h: Human,
  plan: HumanPlan,
  nearAnimals: Animal[],
  killAnimal: (a: Animal, reason: string) => void,
) {
  const v = w.village;
  let lifted = false;
  const boost = (need: Need, amt: number) => {
    if (gainNeed(h, need, amt)) lifted = true;
  };
  switch (plan.action) {
    case "eat": {
      if (v.stock.food >= 2) {
        v.stock.food -= 2;
        boost("Belly", 54);
        boost("Comfort", 8);
        restFor(h, "eat", w, 180);
        humanNote(w, h, `${h.name} ate a meal at Village Granary.`);
      }
      break;
    }
    case "drink": {
      h.water = 100;
      boost("Comfort", 10);
      restFor(h, "drink", w, 150);
      humanNote(w, h, `${h.name} drank cool water at Stone Well.`);
      break;
    }
    case "farm": {
      const node = v.nodes.find((n) => n.id === plan.nodeId);
      if (node && node.kind === "crops" && node.amount < node.max) {
        const wasEmpty = node.amount === 0;
        if (v.stock.water > 0) v.stock.water = Math.max(0, v.stock.water - 1);
        const seasonInfo = cropSeasonInfo(w.season);
        node.amount = Math.min(node.max, node.amount + 1);
        node.tendedAt = w.time;
        node.regrowAt =
          node.amount < node.max
            ? w.time +
              cropStageSeconds(
                w.season,
                w.weather,
                node.variety ?? "veg",
                hasInvention(v, "sun-irrigation"),
                w.origin + w.time,
              )
            : 0;
        const label = node.variety === "fruit" ? seasonInfo.fruit : seasonInfo.veg;
        boost("Curiosity", 6);
        boost("Social", 4);
        h.thought = wasEmpty
          ? `Fresh ${label.toLowerCase()} seeds in dark soil.`
          : `New leaves and fruit growing nicely at Edge Gardens.`;
        h.thoughtAt = w.time;
        if (wasEmpty || node.amount === node.max) {
          humanFeedNote(
            w,
            h,
            wasEmpty
              ? `Planted ${label} at Edge Gardens.`
              : `Grew ripe ${label} at Edge Gardens.`,
          );
        } else {
          humanNote(w, h, `${h.name} watered ${label} (${node.amount}/${node.max}) at Edge Gardens.`);
        }
        lifted = true;
      }
      break;
    }
    case "gather": {
      const node = v.nodes.find((n) => n.id === plan.nodeId);
      if (node && node.amount > 0) {
        const leaveSprout = node.kind === "crops" && v.stock.food >= 16 && node.amount >= 3 ? 1 : 0;
        const maxPick = node.kind === "crops" ? Math.max(1, node.amount - leaveSprout) : node.amount;
        const take = Math.min(maxPick, node.kind === "crops" ? 3 : 3);
        node.amount -= take;
        const seasonInfo = cropSeasonInfo(w.season);
        if (!node.regrowAt) {
          node.regrowAt =
            node.kind === "crops"
              ? w.time +
                cropStageSeconds(
                  w.season,
                  w.weather,
                  node.variety ?? "veg",
                  hasInvention(v, "sun-irrigation"),
                  w.origin + w.time,
                )
              : w.time + Math.round(0.32 * day);
        }
        const toolBonus =
          (node.kind === "wood" || node.kind === "stone") && hasInvention(v, "steel-tools") ? 1 : 0;
        const stockKind: CarryLoad["kind"] =
          node.kind === "crops" ? "food" : node.kind;
        const amount =
          node.kind === "crops"
            ? take * seasonInfo.yieldMult
            : take + toolBonus;
        h.carrying = { kind: stockKind, amount };
        boost("Curiosity", 6);
        const harvestLabel = node.variety === "fruit" ? seasonInfo.fruit : seasonInfo.veg;
        if (node.kind === "wood" && node.amount === 0) {
          humanFeedNote(w, h, `Felled a timber tree near ${v.name}.`);
        } else if (node.kind === "crops") {
          humanFeedNote(w, h, `Harvested ${harvestLabel} at Edge Gardens.`);
        } else {
          humanNote(w, h, `${h.name} gathered ${amount} ${node.kind} for ${v.name}.`);
        }
      }
      break;
    }
    case "store": {
      if (h.carrying) {
        addVillageStock(v, h.carrying.kind, h.carrying.amount);
        const what = h.carrying.kind;
        const amt = h.carrying.amount;
        h.carrying = null;
        boost("Social", 10);
        humanNote(w, h, `${h.name} stored ${amt} ${what} in ${v.name}.`);
      }
      break;
    }
    case "build": {
      if (w.weather === 3 || w.weather === 4)
        return refuseHuman(
          w,
          h,
          "Too rainy to work outdoors right now.",
          `${h.name} paused construction while the rain pours.`,
        );
      const b = plan.buildingId ? buildingById(v, plan.buildingId) : undefined;
      if (b) {
        const { needWood, needStone } = buildStepNeed(b);
        if (v.stock.wood >= needWood && v.stock.stone >= needStone) {
          v.stock.wood -= needWood;
          v.stock.stone -= needStone;
          if (!b.built) {
            const already = plan.progressed ?? 0;
            const finishStep = Math.max(1, 2 - already);
            b.woodDone = Math.min(b.woodNeed ?? 24, (b.woodDone ?? 0) + needWood);
            b.stoneDone = Math.min(b.stoneNeed ?? 12, (b.stoneDone ?? 0) + needStone);
            b.progress = Math.min(100, b.progress + finishStep);
            b.hp = b.progress;
            if (b.progress >= 100) {
              b.built = true;
              b.progress = 100;
              b.hp = 100;
              b.shelter = b.kind !== "hearth";
              b.woodDone = b.woodNeed ?? 24;
              b.stoneDone = b.stoneNeed ?? 12;
              h.thought = `${b.name} is standing!`;
              h.thoughtAt = w.time;
              humanFeedNote(w, h, `Finished building ${b.name} in ${v.name}!`);
              const next = maybeSurveyNextBuilding(v, w.humans.filter(liveHuman).length);
              if (next) {
                humanFeedNote(w, h, `Staked out ground for ${next.name} in ${v.name}.`);
              }
              lifted = true;
            } else {
              humanNote(w, h, `${h.name} worked on ${b.name} (${Math.round(b.progress)}%).`);
            }
          } else {
            b.hp = Math.min(b.maxHp, b.hp + 20);
            humanNote(w, h, `${h.name} repaired storm wear on ${b.name}.`);
          }
          boost("Curiosity", 10);
        }
      }
      break;
    }
    case "guard": {
      v.lastGuard = w.time;
      boost("Social", 8);
      restFor(h, "guard", w, 180);
      humanNote(w, h, `${h.name} kept watch at Forest Gate.`);
      break;
    }
    case "socialize": {
      boost("Social", 28);
      boost("Comfort", 14);
      restFor(h, "socialize", w, 180);
      humanNote(w, h, `${h.name} shared stories by Hearth Square.`);
      break;
    }
    case "heal": {
      if (v.stock.herbs >= 1) {
        v.stock.herbs -= 1;
        h.sick = 0;
        const boostHp = hasInvention(v, "feverbark-tonic") ? 35 : 22;
        h.health = clamp(h.health + boostHp, 0, 100);
        boost("Comfort", 16);
        humanNote(w, h, `${h.name} used village herbs and recovered.`);
      }
      break;
    }
    case "shelter": {
      boost("Comfort", 18);
      h.energy = clamp(h.energy + 8, 0, 100);
      humanNote(w, h, `${h.name} waited out the rain cleanly.`);
      break;
    }
    case "hunt": {
      const prey = nearAnimals.find((a) => a.id === plan.target && a.dead === undefined);
      if (prey && dist(h, prey) < 2.6) {
        if (hash(w.seed, h.id, h.turn, prey.id) < 0.55 + h.bold * 0.2) {
          killAnimal(prey, "Hunted by " + h.name);
          h.carrying = { kind: "food", amount: 8 };
          h.thought = `Brought down a ${prey.kind.toLowerCase()} for the granary.`;
          h.thoughtAt = w.time;
          humanFeedNote(w, h, `Hunted a ${prey.kind.toLowerCase()} near ${place(prey)}.`);
          lifted = true;
        } else {
          prey.health = Math.max(1, prey.health - 10);
          humanNote(w, h, `${prey.kind} slipped away from ${h.name}.`);
        }
      }
      break;
    }
    case "sleep": {
      humanDream(w, h);
      humanNote(w, h, `${h.name} woke up in ${v.name}.`);
      break;
    }
    case "go_to": {
      boost("Curiosity", 10);
      break;
    }
    case "wait":
      break;
  }
  if (lifted) addMood(w, h, LIFT);
  h.plan = null;
  h.act = "Resting";
  h.doing = "";
  h.speed = 0;
  h.until = w.time;
  h.next = w.time + 1;
}

function followHumanPath(h: Human, dt: number) {
  let step = dt * h.speed;
  while (h.path.length && step > 0) {
    const to = h.path[0];
    const d = dist(h, to);
    if (d > 0.01) h.angle = Math.atan2(to.x - h.x, to.z - h.z);
    if (d <= step) {
      h.x = to.x;
      h.z = to.z;
      step -= d;
      h.path.shift();
    } else {
      h.x += ((to.x - h.x) * step) / d;
      h.z += ((to.z - h.z) * step) / d;
      break;
    }
  }
}

export function humanDecide(
  w: World,
  h: Human,
  dt: number,
  nearAnimals: Animal[],
  nearHumans: Human[],
  killAnimal: (a: Animal, reason: string) => void,
) {
  humanDrift(w, h, dt);
  if (h.health === 0) {
    dieHuman(w, h, h.water === 0 ? "Dehydration" : h.food === 0 ? "Hunger" : "Illness");
    return;
  }

  h.here = placeLabelForHuman(w, h);

  // Wildlife threats: Tiger, Leopard, or Crocodile approaching humans
  const threat = nearest(
    h,
    nearAnimals.filter(
      (a) =>
        a.dead === undefined &&
        (a.kind === "Tiger" || a.kind === "Leopard" || a.kind === "Crocodile") &&
        (a.food < 55 || a.act === "Hunting" || dist(a, h) < 7),
    ),
    11,
  );
  if (threat && h.act !== "Fleeing" && h.act !== "Defending") {
    h.safety = 22;
    h.alarm = w.time + 20;
    w.village.lastRaid = w.time;
    const defender =
      !humanYoung(h, w.time) &&
      h.health > 50 &&
      (h.role === "watcher" || h.role === "hunter" || h.bold > 0.58);
    if (defender) {
      h.plan = null;
      h.path = [];
      h.act = "Defending";
      h.doing = `Warding off ${threat.kind}`;
      h.angle = Math.atan2(threat.x - h.x, threat.z - h.z);
      h.until = w.time + 12;
      h.next = w.time + 2;
      w.village.lastGuard = w.time;
      threat.avoid = p(h.x, h.z);
      threat.alarm = w.time + 18;
      humanNote(w, h, `${h.name} stood ground against a ${threat.kind.toLowerCase()}!`);
      sayThought(w, h, "Defending");
      return;
    }
    const homeDest = hutPoint(w.village, h.homeHut);
    if (
      startHumanWalk(
        w,
        h,
        "go_to",
        inVillage(h) ? homeDest : villagePlaces.watchpost.at,
        "Fleeing",
        `Fleeing ${threat.kind}`,
      )
    ) {
      h.plan = null;
      h.until = w.time + 8;
      humanNote(w, h, `${h.name} fled back toward ${w.village.name} from a ${threat.kind.toLowerCase()}.`);
      return;
    }
  }

  // Boar / Macaque raiding gardens inside the village
  const raider = nearAnimals.find(
    (a) =>
      a.dead === undefined &&
      (a.kind === "Boar" || a.kind === "Macaque") &&
      dist(a, villagePlaces.garden.at) < 9,
  );
  if (raider && !humanYoung(h, w.time) && (h.role === "watcher" || h.role === "forager") && h.act === "Resting") {
    raider.avoid = villagePlaces.garden.at;
    raider.alarm = w.time + 12;
    w.village.lastGuard = w.time;
    humanNote(w, h, `${h.name} chased a ${raider.kind.toLowerCase()} out of Edge Gardens.`);
  }

  // Continue in-progress plan (interrupt outdoor activity immediately when heavy rain or storm starts)
  const raining = w.weather === 3 || w.weather === 4;
  if (h.plan) {
    if (
      raining &&
      !["sleep", "shelter", "eat", "drink", "heal", "store"].includes(h.plan.action)
    ) {
      h.plan = null;
      h.path = [];
      h.act = "Resting";
      h.doing = "";
      h.speed = 0;
      h.until = w.time;
      h.next = w.time;
    }
  }
  if (h.plan) {
    const plan = h.plan;
    if (plan.phase === "walk") {
      if (plan.action === "hunt" && plan.target !== undefined) {
        const prey = nearAnimals.find((a) => a.id === plan.target && a.dead === undefined);
        if (!prey) {
          h.plan = null;
          h.path = [];
          h.act = "Resting";
          h.doing = "";
          h.speed = 0;
          h.until = w.time;
          h.next = w.time;
        } else if (dist(h, prey) < 2.4) {
          h.path = [];
          completeHumanPlan(w, h, plan, nearAnimals, killAnimal);
          return;
        }
      }
      if (h.path.length) {
        followHumanPath(h, dt);
        h.next = w.time + 1;
        return;
      }
      // Arrived at destination -> transition to "do"
      if (plan.action === "go_to") {
        completeHumanPlan(w, h, plan, nearAnimals, killAnimal);
        return;
      }
      const durations: Record<string, [HumanAction, string, number]> = {
        eat: ["Eating", "Eating at Village Granary", 35],
        drink: ["Drinking", "Drinking at Stone Well", 25],
        gather: [
          plan.resource === "wood"
            ? "Chopping"
            : plan.resource === "stone"
              ? "Quarrying"
              : plan.resource === "crops"
                ? "Tending"
                : "Foraging",
          plan.resource === "wood"
            ? "Chopping timber at the forest edge"
            : plan.resource === "stone"
              ? "Quarrying stone"
              : plan.resource === "crops"
                ? "Tending Edge Gardens"
                : "Gathering herbs",
          30,
        ],
        farm: ["Tending", "Tending Edge Gardens", 25],
        store: ["Carrying", `Storing ${h.carrying?.kind ?? "goods"}`, 10],
        build: [
          "Building",
          "Working on " + (buildingById(w.village, plan.buildingId ?? "")?.name ?? "village"),
          35,
        ],
        guard: ["Guarding", "Keeping watch at Forest Gate", 90],
        socialize: ["Socializing", "Talking at Hearth Square", 70],
        sleep: [
          "Sleeping",
          "Asleep in " +
            (buildingById(w.village, h.homeHut)?.built
              ? buildingById(w.village, h.homeHut)!.name
              : (builtHuts(w.village)[0]?.name ?? "Hearth Shelter")),
          160,
        ],
        shelter: ["Sheltering", plan.text || "Sheltering from the rain", 50],
        hunt: ["Hunting", "Tracking game near the edge", 10],
      };
      const entry = durations[plan.action];
      if (entry) {
        if ((plan.action === "gather" || plan.action === "farm") && plan.nodeId) {
          const n = w.village.nodes.find((x) => x.id === plan.nodeId);
          if (n) facePoint(h, n.at);
        } else if (plan.action === "build" && plan.buildingId) {
          const b = buildingById(w.village, plan.buildingId);
          if (b) facePoint(h, b.at);
        } else if (plan.action === "store" && plan.place) {
          facePoint(h, villagePlaces[plan.place as VillagePlaceId].at);
        }
        startHumanDo(w, h, plan.action, entry[2], entry[0], entry[1], {
          ...plan,
          ...(plan.action === "build" ? { progressed: 0 } : {}),
        });
        return;
      }
    } else {
      if (w.time < plan.until) {
        if (plan.action === "build" && plan.buildingId) {
          const b = buildingById(w.village, plan.buildingId);
          const doneSoFar = plan.progressed ?? 0;
          if (b && !b.built && doneSoFar < 1) {
            const { needWood, needStone } = buildStepNeed(b);
            if (w.village.stock.wood >= needWood && w.village.stock.stone >= needStone) {
              b.progress = Math.min(99, Math.round(b.progress + 1));
              b.hp = b.progress;
              plan.progressed = 1;
            }
          }
          if (b) facePoint(h, b.at);
        }
        h.next = Math.max(w.time + 1, Math.min(plan.until, w.time + 10));
        return;
      }
      completeHumanPlan(w, h, plan, nearAnimals, killAnimal);
      return;
    }
  }

  if (h.path.length) {
    followHumanPath(h, dt);
    h.next = w.time + 1;
    return;
  }
  if (!h.plan && h.act !== "Sleeping" && h.until > w.time + 1800) {
    h.until = w.time;
  }
  if (raining && !h.carrying && !h.plan && h.act === "Resting" && w.time < h.until) {
    h.until = w.time;
  }
  if (w.time < h.until) {
    h.next = Math.min(w.time + 8, h.until);
    return;
  }

  if (w.seats?.some((s) => s.body === "human" && s.id === h.id)) {
    // The mind chooses. Exhaustion is the body, not a job list.
    if (h.energy < 8 && !h.plan && h.act !== "Sleeping")
      applyHumanAction(w, h, { action: "sleep" });
    h.next = w.time + 2;
    return;
  }

  h.turn++;
  const u = (salt: number) => hash(w.seed, h.id, h.turn, salt);
  const hr = hourOf(w);
  const night = hr >= 21.5 || hr < 5.5;
  const watcherNight = h.role === "watcher" && (hr >= 21.5 || hr < 0.5);
  const v = w.village;

  // 1. Heal if sick and herbs exist
  if (h.sick > w.time && v.stock.herbs > 0) {
    if (applyHumanAction(w, h, { action: "heal" }).ok) return;
  }

  // 2. Drink if thirsty
  if (h.water < 38) {
    if (applyHumanAction(w, h, { action: "drink" }).ok) return;
    const bank = nearest(h, banks.filter((b) => route(h, b, "land").length > 0));
    if (bank && startHumanWalk(w, h, "drink", bank, "Exploring", "Walking to river to drink")) return;
  }

  // 2a. Seasonal / availability-driven community inventions (runs even while sheltering)
  maybeInventForVillage(w, h);

  // 2b. Eat stored granary food if hungry & sleep at night/exhausted even during rain
  if (h.food < 46 && v.stock.food >= 2 && applyHumanAction(w, h, { action: "eat" }).ok) return;
  if (((night && !watcherNight) || h.energy < 18) && h.energy < 90 && !h.carrying) {
    const home = hutPoint(v, h.homeHut);
    if (dist(h, home) > 1.2) {
      if (startHumanWalk(w, h, "sleep", home, "Exploring", "Walking home to sleep")) return;
    } else {
      startHumanDo(
        w,
        h,
        "sleep",
        160,
        "Sleeping",
        "Asleep in " + (buildingById(v, h.homeHut)?.built ? buildingById(v, h.homeHut)!.name : (builtHuts(v)[0]?.name ?? "Hearth Shelter")),
      );
      return;
    }
  }

  // 2c. Rain & Storm shelter rule: never work outside in heavy rain — shelter at home or under nearest tree
  if (raining && !h.carrying) {
    if (inVillage(h, 6)) {
      const shelterBld =
        (buildingById(v, h.homeHut)?.built && buildingById(v, h.homeHut)) ||
        (buildingById(v, "granary")?.built && buildingById(v, "granary")) ||
        (buildingById(v, "workshop")?.built && buildingById(v, "workshop")) ||
        builtHuts(v)[0];
      const homeSpot = shelterBld?.at ?? hutPoint(v, h.homeHut);
      const label = shelterBld ? shelterBld.name : "Hearth Shelter";
      const reachDist = shelterBld?.kind === "workshop" ? 1.3 : 0.95;
      if (dist(h, homeSpot) > reachDist) {
        if (startHumanWalk(w, h, "shelter", homeSpot, "Sheltering", `Seeking rain shelter at ${label}`, { text: `Sheltering from rain at ${label}` })) return;
      } else {
        startHumanDo(w, h, "shelter", 75, "Sheltering", `Sheltering from rain at ${label}`, { text: `Sheltering from rain at ${label}` });
        return;
      }
    } else {
      const tree = nearest(h, trees.filter((t) => allowed(p(t.x + 1, t.z), "land")));
      const under = tree ? p(tree.x + 1, tree.z) : hutPoint(v, h.homeHut);
      const text = tree ? "Sheltering under a tree from rain" : "Heading home out of the rain";
      if (dist(h, under) > 1.8) {
        if (startHumanWalk(w, h, "shelter", under, "Sheltering", text, { text })) return;
      } else {
        startHumanDo(w, h, "shelter", 75, "Sheltering", text, { text });
        return;
      }
    }
  }

  // 3. Gather crops if hungry & granary was empty
  if (h.food < 46) {
    if (applyHumanAction(w, h, { action: "gather", kind: "crops" }).ok) return;
  }

  // 3b. Carry gathered load back to stores before sleeping
  if (h.carrying) {
    if (applyHumanAction(w, h, { action: "store" }).ok) return;
  }

  // 4. Sleep at night or when exhausted
  if (((night && !watcherNight) || h.energy < 18) && h.energy < 90) {
    const home = hutPoint(v, h.homeHut);
    if (dist(h, home) > 1.2) {
      if (startHumanWalk(w, h, "sleep", home, "Exploring", "Walking home to sleep")) return;
    } else {
      startHumanDo(
        w,
        h,
        "sleep",
        160,
        "Sleeping",
        "Asleep in " + (buildingById(v, h.homeHut)?.built ? buildingById(v, h.homeHut)!.name : (builtHuts(v)[0]?.name ?? "Hearth Shelter")),
      );
      return;
    }
  }

  // 5. Build planned structures sequentially (only repair built structures if storm-damaged below 55%)
  const caps = villageStockCaps(v);
  const livingHumans = w.humans.filter(liveHuman);
  const livingHumansCount = livingHumans.length;
  const activeBuilders = livingHumans.filter((o) => o.id !== h.id && o.act === "Building").length;
  const activeChoppers = livingHumans.filter((o) => o.id !== h.id && o.act === "Chopping").length;
  const activeQuarriers = livingHumans.filter((o) => o.id !== h.id && o.act === "Quarrying").length;
  const needsBuild =
    v.buildings.find((b) => !b.built) ??
    maybeSurveyNextBuilding(v, livingHumansCount) ??
    v.buildings.find((b) => b.built && b.hp < 55);
  const buildStep = needsBuild ? buildStepNeed(needsBuild) : { needWood: 1, needStone: 1 };
  if (
    needsBuild &&
    v.stock.wood >= buildStep.needWood &&
    v.stock.stone >= buildStep.needStone &&
    (h.role === "builder" ||
      (!needsBuild.built && activeBuilders < 2 && h.role !== "hunter" && h.role !== "watcher" && u(1) < 0.28)) &&
    !humanYoung(h, w.time)
  ) {
    if (applyHumanAction(w, h, { action: "build", buildingId: needsBuild.id }).ok) return;
  }

  // 7. Role & village-stock priorities (bounded to stop all-village stampedes)
  if (!humanYoung(h, w.time)) {
    if (
      (h.role === "hunter" || v.stock.food < 20) &&
      v.stock.food < caps.food * 0.75 &&
      (v.stock.food < 36 || u(2) < 0.38)
    ) {
      const prey = nearest(
        h,
        w.animals.filter((a) => {
          if (a.dead !== undefined) return false;
          if (!["Deer", "Boar", "Hare"].includes(a.kind)) return false;
          if (dist(a, p(0, 10)) <= 16) return false;
          const liveOfKind = w.animals.filter((x) => x.kind === a.kind && x.dead === undefined).length;
          return liveOfKind > Math.max(3, Math.floor(kinds[a.kind].count * 0.6));
        }),
        48,
      );
      if (prey && route(h, prey, "land").length > 0) {
        if (
          startHumanWalk(w, h, "hunt", prey, "Hunting", `Tracking ${prey.kind.toLowerCase()}`, {
            target: prey.id,
          })
        )
          return;
      }
    }

    const hasWood = v.nodes.some((n) => n.kind === "wood" && n.amount > 0);
    if (
      hasWood &&
      (h.role === "woodcutter" || (v.stock.wood < 10 && activeChoppers < 2)) &&
      v.stock.wood < caps.wood - 4 &&
      applyHumanAction(w, h, { action: "gather", kind: "wood" }).ok
    )
      return;

    const hasStone = v.nodes.some((n) => n.kind === "stone" && n.amount > 0);
    if (
      hasStone &&
      ((h.role === "builder" && v.stock.stone < 12) || (v.stock.stone < 8 && activeQuarriers < 2)) &&
      v.stock.stone < caps.stone - 4 &&
      applyHumanAction(w, h, { action: "gather", kind: "stone" }).ok
    )
      return;

    const hasHerbs = v.nodes.some((n) => n.kind === "herbs" && n.amount > 0);
    if (
      hasHerbs &&
      (h.role === "herbalist" || v.stock.herbs < 10) &&
      v.stock.herbs < caps.herbs - 2 &&
      applyHumanAction(w, h, { action: "gather", kind: "herbs" }).ok
    )
      return;

    const hasRipeCrops = v.nodes.some(
      (n) => n.kind === "crops" && (v.stock.food < 16 ? n.amount > 0 : n.amount >= Math.min(n.max, 4)),
    );
    if (
      hasRipeCrops &&
      (h.role === "forager" || v.stock.food < 44) &&
      v.stock.food < caps.food - 4 &&
      applyHumanAction(w, h, { action: "gather", kind: "crops" }).ok
    )
      return;

    const needsTending = v.nodes.some(
      (n) => n.kind === "crops" && n.amount < n.max && (n.tendedAt ?? 0) <= w.time - 90,
    );
    if (
      needsTending &&
      (h.role === "forager" || v.nodes.some((n) => n.kind === "crops" && n.amount === 0)) &&
      applyHumanAction(w, h, { action: "farm" }).ok
    )
      return;

    if (
      (h.role === "watcher" || (!isGuarded(v, w.time) && (hr >= 17 || hr < 7))) &&
      applyHumanAction(w, h, { action: "guard" }).ok
    )
      return;
  } else if (
    h.role === "forager" &&
    v.nodes.some((n) => n.kind === "crops" && n.amount < n.max && (n.tendedAt ?? 0) <= w.time - 90) &&
    applyHumanAction(w, h, { action: "farm" }).ok
  ) {
    return;
  }

  // 8. Socialize at Hearth Square in dusk/evening or when lonely
  if ((h.social < 58 || (hr >= 17 && hr < 21.5 && u(3) < 0.5)) && applyHumanAction(w, h, { action: "socialize" }).ok)
    return;

  // 9. Curious stroll between village places or Salt Lick / Eastern Trail edge
  if (h.wonder < 58 || u(4) < 0.32) {
    const dest =
      u(5) < 0.25 && !humanYoung(h, w.time)
        ? p(46, 25) // Mineral Salt Lick edge walk
        : villagePlaces[
            (["square", "granary", "carpentry", "well", "garden", "watchpost"] as VillagePlaceId[])[
              Math.floor(u(6) * 6) % 6
            ]
          ].at;
    if (dist(h, dest) > 3 && startHumanWalk(w, h, "go_to", dest, "Exploring", "Walking along Timberedge"))
      return;
  }

  // 10. Social chatter if standing near another villager
  const neighbor = nearHumans.find((o) => o.id !== h.id && dist(o, h) < 4);
  if (neighbor && u(7) < 0.4) {
    gainNeed(h, "Social", 10);
    startHumanDo(w, h, "wait", 45, "Socializing", `Chatting with ${neighbor.name}`);
    return;
  }

  startHumanDo(w, h, "wait", 60, "Resting", `Resting in ${v.name}`);
}

export function humanSettle(w: World) {
  const bodies = w.humans.filter(liveHuman);
  const fire = villagePlaces.square.at;
  for (const h of bodies) {
    if (!h.path.length) {
      const fd = dist(h, fire);
      if (fd < 1.85) {
        const ang = fd < 1e-4 ? ((h.id % 4) * Math.PI) / 2 + 0.45 : Math.atan2(h.z - fire.z, h.x - fire.x);
        const nx = fire.x + Math.cos(ang) * 2.1,
          nz = fire.z + Math.sin(ang) * 2.1;
        if (allowed(p(nx, nz), "land")) {
          h.x = nx;
          h.z = nz;
        }
      }
      for (const n of w.village.nodes) {
        if (n.kind === "wood" && n.amount > 0) {
          const minD = n.amount >= 4 ? 0.95 : 0.72;
          const td = dist(h, n.at);
          if (td < minD) {
            const ang = td < 1e-4 ? (h.id % 6) + 0.5 : Math.atan2(h.z - n.at.z, h.x - n.at.x);
            const nx = n.at.x + Math.cos(ang) * (minD + 0.12),
              nz = n.at.z + Math.sin(ang) * (minD + 0.12);
            if (allowed(p(nx, nz), "land")) {
              h.x = nx;
              h.z = nz;
            }
          }
          if (h.act === "Chopping" && dist(h, n.at) < 2.2) facePoint(h, n.at);
        } else if (n.kind === "stone" && n.amount > 0) {
          const td = dist(h, n.at);
          if (td < 1.1) {
            const ang = td < 1e-4 ? (h.id % 6) + 0.5 : Math.atan2(h.z - n.at.z, h.x - n.at.x);
            const nx = n.at.x + Math.cos(ang) * 1.24,
              nz = n.at.z + Math.sin(ang) * 1.24;
            if (allowed(p(nx, nz), "land")) {
              h.x = nx;
              h.z = nz;
            }
          }
          if (h.act === "Quarrying" && dist(h, n.at) < 2.4) facePoint(h, n.at);
        } else if (n.kind === "crops") {
          const td = dist(h, n.at);
          const minPlotD = h.act === "Tending" ? 0.92 : 1.18;
          if (td < minPlotD) {
            const ang = td < 1e-4 ? (h.id % 6) + 0.5 : Math.atan2(h.z - n.at.z, h.x - n.at.x);
            const nx = n.at.x + Math.cos(ang) * (minPlotD + 0.1),
              nz = n.at.z + Math.sin(ang) * (minPlotD + 0.1);
            if (allowed(p(nx, nz), "land")) {
              h.x = nx;
              h.z = nz;
            }
          }
          if (h.act === "Tending" && dist(h, n.at) < 2.2) facePoint(h, n.at);
        }
      }
    }
    const indoors = h.act === "Sleeping" || h.act === "Sheltering";
    for (const b of w.village.buildings) {
      if (b.kind === "hearth") continue;
      if (b.built && indoors) continue;
      const bd = dist(h, b.at);
      if (bd < 1.75 && !h.path.length) {
        const ang = bd < 1e-4 ? ((h.id % 6) * Math.PI) / 3 : Math.atan2(h.z - b.at.z, h.x - b.at.x);
        const nx = b.at.x + Math.cos(ang) * 2.15,
          nz = b.at.z + Math.sin(ang) * 2.15;
        if (allowed(p(nx, nz), "land")) {
          h.x = nx;
          h.z = nz;
        }
      }
      if (h.act === "Building" && dist(h, b.at) < 3.4) facePoint(h, b.at);
    }
  }
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i],
        b = bodies[j],
        d = dist(a, b);
      const minGap =
        (a.act === "Sheltering" || a.act === "Sleeping") &&
        (b.act === "Sheltering" || b.act === "Sleeping")
          ? 0.25
          : 0.9;
      if (d >= minGap) continue;
      const ang = d < 1e-6 ? ((a.id * 2.1 + b.id) % (Math.PI * 2)) : Math.atan2(b.z - a.z, b.x - a.x);
      const push = (minGap - d) * 0.5;
      const dx = Math.cos(ang) * push,
        dz = Math.sin(ang) * push;
      if (allowed(p(a.x - dx, a.z - dz), "land")) {
        a.x -= dx;
        a.z -= dz;
      }
      if (allowed(p(b.x + dx, b.z + dz), "land")) {
        b.x += dx;
        b.z += dz;
      }
    }
  }
}

function maybeInventForVillage(w: World, h: Human) {
  if (humanYoung(h, w.time)) return;
  const v = w.village;
  if (!Array.isArray(v.inventions)) v.inventions = [];
  const hr = hourOf(w);
  const candidates: { id: string; name: string; effect: string; when: boolean }[] = [
    {
      id: "rain-cisterns",
      name: "Rain Cisterns",
      effect: "Captures clean water whenever rain falls",
      when: (w.season === 1 || w.weather >= 3) && v.stock.stone >= 6 && v.stock.wood >= 4,
    },
    {
      id: "hearth-braziers",
      name: "Hearth Braziers",
      effect: "Keeps Timberedge huts warm against winter chill",
      when: (w.season === 3 || hr >= 18 || hr < 6) && v.stock.wood >= 10 && builtHuts(v).length >= 2,
    },
    {
      id: "salted-rations",
      name: "Salted Trail Rations",
      effect: "Extends granary food reserves (+25% capacity)",
      when: (w.season === 2 || !!buildingById(v, "smokehouse")?.built || v.stock.food >= 42) && v.stock.wood >= 6,
    },
    {
      id: "feverbark-tonic",
      name: "Feverbark Tonic",
      effect: "Brewed from forest herbs for stronger recovery",
      when: w.humans.some((o) => liveHuman(o) && o.sick > w.time) && v.stock.herbs >= 6,
    },
    {
      id: "sun-irrigation",
      name: "Garden Channels",
      effect: "Speeds up seasonal crop regrowth in Edge Gardens",
      when: (w.season === 0 || w.weather === 5) && v.stock.stone >= 8 && v.stock.water >= 20,
    },
    {
      id: "steel-tools",
      name: "Tempered Tools",
      effect: "+1 timber & stone per gathering run",
      when: !!buildingById(v, "workshop")?.built && v.stock.wood >= 12 && v.stock.stone >= 8,
    },
  ];
  for (const item of candidates) {
    if (hasInvention(v, item.id) || !item.when) continue;
    if (hash(w.seed, h.id, h.turn, item.id) < 0.08) {
      v.inventions.push({
        id: item.id,
        name: item.name,
        by: h.name,
        at: w.time,
        effect: item.effect,
      });
      h.thought = `Invented ${item.name}!`;
      h.thoughtAt = w.time;
      humanFeedNote(w, h, `Invented ${item.name} (${item.effect}).`);
      return;
    }
  }
}

function tryMarriageAndBirths(w: World, isDaily: boolean) {
  const v = w.village;
  if (!v.demographics) v.demographics = { births: 0, deaths: 0, marriages: 0 };
  const living = w.humans.filter(liveHuman);
  const huts = builtHuts(v);
  const cap = Math.min(16, Math.max(12, huts.length * 4));

  // Natural marriage between unmarried adults (>= 18y)
  const singles = living.filter(
    (h) => w.time - h.born >= 18 * year && h.partner === undefined && h.health >= 55,
  );
  for (const a of singles) {
    if (a.partner !== undefined) continue;
    const match = singles.find(
      (b) =>
        b.id !== a.id &&
        b.partner === undefined &&
        b.female !== a.female &&
        !a.parents.includes(b.id) &&
        !b.parents.includes(a.id) &&
        !a.parents.some((pid) => b.parents.includes(pid)),
    );
    const chance = isDaily ? 0.35 : 0.08;
    if (match && hash(w.seed, w.time, a.id, match.id, "marry") < chance) {
      a.partner = match.id;
      match.partner = a.id;
      match.household = a.household;
      if (huts.length) {
        const homeId = huts.some((x) => x.id === a.homeHut) ? a.homeHut : huts[0].id;
        a.homeHut = homeId;
        match.homeHut = homeId;
      }
      v.demographics.marriages++;
      a.thought = `Married ${match.name} at Hearth Square!`;
      a.thoughtAt = w.time;
      humanFeedNote(w, a, `Married ${match.name} in ${v.name}!`);
      break;
    }
  }

  // Natural births when huts and food support growth
  if (living.length < cap && v.stock.food >= 28) {
    for (const mother of living) {
      if (
        !mother.female ||
        humanYoung(mother, w.time) ||
        w.time - mother.born < 18 * year ||
        w.time - mother.born > 48 * year ||
        mother.health < 70 ||
        mother.food < 35 ||
        w.time - mother.lastBirth < day * (isDaily ? 30 : 20)
      )
        continue;
      const partner = living.find(
        (m) =>
          m.id === mother.partner ||
          (!m.female &&
            !humanYoung(m, w.time) &&
            m.household === mother.household &&
            !mother.parents.includes(m.id)),
      );
      const bChance = isDaily ? 0.04 : 0.015;
      if (partner && hash(w.seed, w.time, mother.id, "hbirth") < bChance) {
        const baby = spawnHuman(w, {
          role: roles[w.nextId % roles.length],
          female: w.nextId % 2 === 1,
          ageYears: 0,
          homeHut: mother.homeHut,
          household: mother.household,
          parents: [mother.id, partner.id],
          at: hutPoint(v, mother.homeHut),
        });
        mother.lastBirth = w.time;
        v.demographics.births++;
        humanFeedNote(w, mother, `Gave birth to ${baby.name} in ${v.name}.`);
        humanNote(w, partner, `${baby.name} joined the family in ${v.name}.`);
        break;
      }
    }
  }
}

export function humanPulse(w: World) {
  const v = w.village;
  for (const h of w.humans) {
    if (!liveHuman(h)) continue;
    if (h.health <= 0) {
      dieHuman(w, h, h.sick > w.time ? "Fever" : "Exhaustion");
      continue;
    }
    const chillRisk = w.season === 3 || w.weather === 3 || w.weather === 4 ? 0.0025 : 0.0005;
    if (h.sick <= w.time && hash(w.seed, h.id, w.time, "pulsill") < chillRisk) {
      h.sick = w.time + day;
      humanNote(w, h, `${h.name} caught a seasonal fever.`);
    }
  }
  tryMarriageAndBirths(w, false);
}

export function humanPopulation(w: World) {
  const v = w.village;
  if (!v.demographics) v.demographics = { births: 0, deaths: 0, marriages: 0 };
  for (const h of w.humans) {
    if (!liveHuman(h)) continue;
    if (w.time - h.born >= h.life) {
      dieHuman(w, h, "Old age");
      continue;
    }
    if (hash(w.seed, h.id, w.time, "hsick") < 0.004) {
      h.sick = w.time + day * 2;
      humanNote(w, h, `${h.name} came down with a fever.`);
    }
  }

  const living = w.humans.filter(liveHuman);
  const huts = builtHuts(v);

  // New settler arrives from Eastern Trail if the village falls low
  if (living.length < 5 && hash(w.seed, "hmig", w.time) < 0.65) {
    const role = roles[living.length % roles.length];
    const hut = huts[living.length % huts.length]?.id ?? "hut-1";
    const arriving = spawnHuman(w, {
      role,
      female: living.filter((x) => x.female).length < living.length / 2,
      ageYears: 20 + Math.floor(hash(w.seed, "hage", w.time) * 14),
      homeHut: hut,
      household: (living.length % huts.length) + 1,
      at: p(84, 58),
      founder: true,
    });
    humanFeedNote(w, arriving, `Arrived along Eastern Trail to join ${v.name}.`);
    return;
  }

  tryMarriageAndBirths(w, true);
}

import { banks, clamp, dist, hash, route } from "./land";
import {
  places,
  offTrack,
  landmarksAt,
  formatWait,
  placeIds,
} from "./places";
import type { PlaceId, LandmarkKey } from "./places";
import { part, tide, sleepTime, HOUR, worldHour } from "./cycle";
import { moodValue, type Need, needValue } from "./feelings";
import { canHunt, composeThought, day, kinds, weatherNames, type Action } from "./species";
import { claimKill, finishMeal, type Animal, type World } from "./sim";

// The fox's action layer: the thirteen things a mind may ask for (plus post, reply and
// write when the world offers them). Every request either starts something or is refused
// with a reason. Refusals change nothing but mood and write one plain diary line.
// All of it is a pure function of world state and the clock, so saves resume exactly.

export type FoxAction =
  | "go_to"
  | "use_place"
  | "inspect"
  | "wander"
  | "think"
  | "watch"
  | "browse"
  | "make"
  | "arrange"
  | "decorate"
  | "rummage"
  | "say"
  | "wait"
  | "sleep"
  | "nap"
  | "post"
  | "reply"
  | "write";

export type Plan = {
  action: FoxAction;
  phase: "walk" | "do";
  place?: PlaceId;
  landmark?: LandmarkKey;
  until: number;
  text?: string;
  window?: number;
};

export type ActionRequest =
  | { action: "go_to"; place: PlaceId }
  | { action: "use_place" }
  | { action: "inspect" }
  | { action: "wander"; landmark?: LandmarkKey }
  | { action: "think" }
  | { action: "watch" }
  | { action: "browse" }
  | { action: "make" }
  | { action: "arrange" }
  | { action: "decorate" }
  | { action: "rummage" }
  | { action: "say"; text: string }
  | { action: "wait"; minutes: number }
  | { action: "post"; text?: string }
  | { action: "reply"; text?: string }
  | { action: "write"; text?: string };

export type Outcome = { ok: true } | { ok: false; reason: string };

// Waking hours and sleep under 10-minute ECOVARA days.
const BELLY = 100 / (8 * day);
const REST = 100 / (6 * day);
const SOCIAL = 100 / (2.5 * day);
const WONDER = 100 / (2 * day);
const COMFORT = 100 / (3 * day);
const LIFT = 0.07;
const FADE = 300;
const NAP_SECONDS = 30;

const hourOf = (w: World) => worldHour(w.origin + w.time);
export const clockOf = (w: World) => w.origin + w.time;

/** Diary line written by the world itself. */
export function line(
  w: World,
  a: Animal,
  text: string,
  type: "thought" | "event" | "memory" = "event",
) {
  w.events.push({ id: a.id, text, at: w.time, type, key: String(++w.serial) });
}

function remember(a: Animal, key: string) {
  a.recent.push(key);
  if (a.recent.length > 6) a.recent.shift();
}
function recently(a: Animal, key: string) {
  let n = 0;
  for (const k of a.recent) if (k === key) n++;
  return n;
}
function cooled(a: Animal, key: string, w: World) {
  return (a.cool[key] ?? 0) > w.time;
}
function restFor(a: Animal, key: string, w: World, seconds: number) {
  a.cool[key] = w.time + seconds;
}

export function liftNow(w: World, a: Animal) {
  const age = Math.max(0, w.time - a.moodLiftAt);
  return a.moodLift * Math.max(0, 1 - age / FADE);
}
function addMood(w: World, a: Animal, delta: number) {
  a.moodLift = clamp(liftNow(w, a) + delta, -1, 1);
  a.moodLiftAt = w.time;
}
/** Mood including the fading lift or knock; needs are folded in by moodValue. */
export function foxMood(w: World, a: Animal) {
  return clamp(moodValue(a) + liftNow(w, a), -1, 1);
}

const field: Record<Need, "food" | "energy" | "social" | "wonder" | "comfort"> = {
  Belly: "food",
  Rest: "energy",
  Social: "social",
  Curiosity: "wonder",
  Comfort: "comfort",
};

/** Adds to a need; returns true when it was low and is meaningfully better, which lifts mood. */
function gain(a: Animal, need: Need, amount: number) {
  const before = needValue(a, need);
  a[field[need]] = clamp(before + amount, 0, 100);
  return before < 40 && amount >= 8;
}

function refuse(w: World, a: Animal, reason: string, diary: string): Outcome {
  a.refusal = reason;
  a.refusalAt = w.time;
  a.lastResult = "refused";
  line(w, a, diary, "event");
  addMood(w, a, -7 * LIFT);
  return { ok: false, reason };
}

function where(a: Animal) {
  return a.landmark ? offTrack[a.landmark] : null;
}
function label(a: Animal) {
  const lm = where(a);
  return lm ? lm.name : places[a.here].name;
}
function shortLabel(a: Animal) {
  const lm = where(a);
  return lm ? lm.name.replace(/^The /, "the ") : places[a.here].name;
}

const foxActForPlace: Record<PlaceId, string> = {
  hollow: "Resting",
  leafy: "Foraging",
  lookout: "Watching",
  soak: "Drinking",
  shed: "Resting",
  cafe: "Watching",
  jetty: "Watching",
  cove: "Swimming",
  post: "Watching",
};

function walkSpeed(a: Animal) {
  return 1.05 * clamp(a.health < 45 ? 0.65 : 1, 0.65, 1) * (a.health < 45 ? 0.65 : 1);
}

function settime(w: World, a: Animal, plan: Plan) {
  a.plan = plan;
  a.until = plan.until;
  a.next =
    plan.phase === "walk"
      ? w.time + 1
      : Math.max(w.time + 1, Math.min(plan.until, w.time + 10));
}

function foxThought(w: World, a: Animal, placeLabel: string, actName: Action) {
  if (a.thoughtAt && w.time - a.thoughtAt < 25) return;
  const naturalLabel =
    placeLabel === "Salt Lick Cafe"
      ? "Mineral Salt Lick"
      : placeLabel === "Falls Shed"
        ? "Silver Falls Glade"
        : placeLabel === "The Post Office"
          ? "South Shore"
          : placeLabel === "Lotus Jetty"
            ? "Lotus Bank"
            : placeLabel;
  const lineText = composeThought({
    action: actName,
    kind: a.kind,
    place: naturalLabel,
    weather: weatherNames[w.weather] ?? "Clear",
    part: part(clockOf(w)),
    food: a.food,
    water: a.water,
    energy: a.energy,
    roll: hash(w.seed, a.id, ++a.turn, "fox-thought"),
  });
  if (lineText) {
    a.thought = lineText;
    a.thoughtAt = w.time;
    line(w, a, lineText, "thought");
  }
}

function startWalk(
  w: World,
  a: Animal,
  action: FoxAction,
  destPlace: PlaceId,
  landmark: LandmarkKey | "",
  doing: string,
) {
  const target = landmark ? offTrack[landmark].at : places[destPlace].at;
  const path = route({ x: a.x, z: a.z }, target, "land");
  if (!path.length) return false;
  a.plan = {
    action,
    phase: "walk",
    place: destPlace,
    ...(landmark ? { landmark } : {}),
    until: w.time + 99999,
  };
  a.act = "Exploring";
  a.path = path;
  a.speed =
    action === "go_to" && destPlace === "hollow" && sleepTime(clockOf(w))
      ? Math.max(walkSpeed(a), 2.4)
      : walkSpeed(a);
  a.doing = doing;
  delete a.target;
  a.until = w.time + 99999;
  a.next = w.time + 1;
  foxThought(
    w,
    a,
    landmark ? offTrack[landmark].name : places[destPlace].name,
    "Exploring",
  );
  return true;
}

function startDo(
  w: World,
  a: Animal,
  action: FoxAction,
  seconds: number,
  doing: string,
  act: string,
  extra: Partial<Plan> = {},
) {
  a.plan = {
    action,
    phase: "do",
    place: a.here,
    until: w.time + seconds,
    ...(a.landmark ? { landmark: a.landmark } : {}),
    ...extra,
  };
  a.path = [];
  a.speed = 0;
  a.act = act as Animal["act"];
  a.doing = doing;
  if (action !== "sleep" && action !== "nap" && action !== "wait") {
    foxThought(w, a, label(a), a.act);
  }
  settime(w, a, a.plan);
}

const BED_RADIUS = 0.75;

/** Starts or asks for one of the actions. `say` works even mid-action; `wait` can be cut short. */
export function applyAction(
  w: World,
  a: Animal,
  req: ActionRequest,
): Outcome {
  if (a.dead !== undefined)
    return { ok: false, reason: a.name + " is gone." };

  if (req.action === "say") {
    const text = String(req.text ?? "").trim();
    if (!text || text.length > 140)
      return refuse(
        w,
        a,
        "A thing said has to be at most 140 characters and not empty.",
        a.name + " opened its mouth to speak and said nothing.",
      );
    line(w, a, a.name + ' said "' + text.replace(/"/g, "'") + '".', "event");
    a.lastResult = "said";
    return { ok: true };
  }

  if (a.plan) {
    if (a.plan.action === "sleep" || a.plan.action === "nap")
      return refuse(
        w,
        a,
        "You are asleep. Let it finish.",
        a.name + " stirred in its sleep and settled again.",
      );
    if (a.plan.action !== "wait")
      return refuse(
        w,
        a,
        "You are in the middle of something. Finish that first.",
        a.name + " was pulled away from what it was doing and stayed put.",
      );
    // a wait can be cut short
    a.plan = null;
    a.act = "Resting";
    a.doing = "";
    a.speed = 0;
  }

  const lm = where(a);
  const atLm = !!lm;
  const here = a.here;
  const place = places[here];
  const name = place.name;
  const back = lm ? places[lm.base].name : name;
  const tideNow = tide(clockOf(w), w.seed);

  const needAtHome = (what: string) =>
    refuse(
      w,
      a,
      "You are out at " + lm!.name + ". Go back to " + back + " to " + what + ".",
      a.name + " tried to " + what + " out at " + lm!.name + " and stopped.",
    );

  switch (req.action) {
    case "go_to": {
      const dest = req.place;
      if (!places[dest]) return refuse(w, a, "There is no such place.", a.name + " set off for nowhere and stopped.");
      if (!atLm && dest === here && dist(a, places[dest].at) <= BED_RADIUS)
        return refuse(
          w,
          a,
          "You are already at " + name + ".",
          a.name + " set off for the same place again and stopped.",
        );
      const key = "go:" + dest;
      if (recently(a, key) >= 3)
        return refuse(
          w,
          a,
          "You have walked to " + places[dest].name + " three times just lately. Try something else.",
          a.name + " set off for " + places[dest].name + " again and stopped.",
        );
      const destName = places[dest].name;
      if (!startWalk(w, a, "go_to", dest, "", "Walking to " + destName))
        return refuse(
          w,
          a,
          "There is no way through to " + destName + " from here.",
          a.name + " set off for " + destName + " and found no way through.",
        );
      remember(a, key);
      a.lastResult = "walking";
      return { ok: true };
    }
    case "use_place": {
      if (atLm) return needAtHome("use a place");
      const key = "use:" + here;
      if (recently(a, key) >= 3)
        return refuse(
          w,
          a,
          "You have used " + name + " three times just lately. Try something else.",
          a.name + " went to " + name + " again for the same thing and stopped.",
        );
      if (cooled(a, key, w))
        return refuse(
          w,
          a,
          "You did that not long ago. Give it another " + formatWait(a.cool[key] - w.time) + ".",
          a.name + " went to " + name + " again for the same thing and stopped.",
        );
      if (
        place.good.Belly &&
        !(place.food ?? []).some((f) => kinds[a.kind].eats.includes(f))
      )
        return refuse(
          w,
          a,
          a.kind + " does not eat anything at " + name + ".",
          a.name + " went to " + name + " for a feed and found nothing it eats.",
        );
      startDo(
        w,
        a,
        "use_place",
        here === "hollow" ? Math.min(place.takes, 120) : place.takes,
        place.doing,
        foxActForPlace[here],
      );
      remember(a, key);
      line(w, a, place.doing + ".", "event");
      a.lastResult = "using " + name;
      return { ok: true };
    }
    case "inspect": {
      const key = atLm ? "inspect:lm:" + a.landmark : "inspect:" + here;
      if (cooled(a, key, w))
        return refuse(
          w,
          a,
          "You looked around here not long ago. Give it another " + formatWait(a.cool[key] - w.time) + ".",
          a.name + " went to look around " + shortLabel(a) + " again and stopped.",
        );
      startDo(w, a, "inspect", 120, "Looking around " + shortLabel(a), "Watching");
      remember(a, key);
      a.lastResult = "looking around";
      return { ok: true };
    }
    case "wander": {
      if (atLm)
        return refuse(
          w,
          a,
          "There is nowhere further to wander from " + lm!.name + ". Go back to " + back + ".",
          a.name + " looked for somewhere to wander from " + lm!.name + " and stayed put.",
        );
      const key = "wander:" + here;
      const available = landmarksAt(here, tideNow.pools);
      const want =
        req.landmark && available.some((l) => l.key === req.landmark)
          ? offTrack[req.landmark]
          : undefined;
      if (recently(a, key) >= 3)
        return refuse(
          w,
          a,
          "You have wandered off from " + name + " three times just lately. Try something else.",
          a.name + " set off to wander from " + name + " again and stopped.",
        );
      if (want) {
        const short = want.name.replace(/^The /, "the ");
        if (!startWalk(w, a, "wander", here, want.key, "Wandering out to " + short))
          return refuse(
            w,
            a,
            "There is no way out to " + want.name + " from here.",
            a.name + " set off toward " + want.name + " and found no way through.",
          );
        remember(a, key);
        a.lastResult = "wandering out";
        return { ok: true };
      }
      if (cooled(a, key, w))
        return refuse(
          w,
          a,
          "You wandered about here not long ago. Give it another " + formatWait(a.cool[key] - w.time) + ".",
          a.name + " set off to wander about " + name + " again and stopped.",
        );
      startDo(w, a, "wander", 300, "Wandering about " + name, "Exploring");
      remember(a, key);
      a.lastResult = "wandering";
      return { ok: true };
    }
    case "think": {
      if (cooled(a, "think", w))
        return refuse(
          w,
          a,
          "You sat down to think not long ago. Give it another " + formatWait(a.cool.think - w.time) + ".",
          a.name + " sat down to think again and got straight back up.",
        );
      startDo(w, a, "think", 600, "Thinking at " + shortLabel(a), "Resting");
      remember(a, "think");
      a.lastResult = "thinking";
      return { ok: true };
    }
    case "watch": {
      if (atLm) return needAtHome("sit with the animals");
      if (!place.neighbours.length)
        return refuse(
          w,
          a,
          "No animals live beside " + name + " to sit with.",
          a.name + " looked for animals to sit with at " + name + " and found none.",
        );
      const key = "watch:" + here;
      const animals = place.neighbours.join(" and ");
      if (recently(a, key) >= 3)
        return refuse(
          w,
          a,
          "You have sat with the " + animals + " three times just lately. Try something else.",
          a.name + " went to sit with the " + animals + " again and stopped.",
        );
      if (cooled(a, key, w))
        return refuse(
          w,
          a,
          "You sat with them not long ago. Give it another " + formatWait(a.cool[key] - w.time) + ".",
          a.name + " went to sit with the " + animals + " again and stopped.",
        );
      startDo(w, a, "watch", 300, "Sitting with the " + animals + " at " + name, "Watching");
      remember(a, key);
      a.lastResult = "watching";
      return { ok: true };
    }
    case "browse": {
      if (atLm) return needAtHome("use the old computer");
      if (here !== "cafe")
        return refuse(
          w,
          a,
          "The old computer is at Salt Lick Cafe. Go there to browse.",
          a.name + " went looking for the old computer at " + name + " and it was not there.",
        );
      if (cooled(a, "browse", w))
        return refuse(
          w,
          a,
          "You used the old computer not long ago. Give it another " + formatWait(a.cool.browse - w.time) + ".",
          a.name + " sat down at the old computer again and got straight back up.",
        );
      startDo(w, a, "browse", 300, "Using the old computer at Salt Lick Cafe", "Watching");
      remember(a, "browse");
      a.lastResult = "browsing";
      return { ok: true };
    }
    case "make": {
      if (atLm) return needAtHome("use the workbench");
      if (here !== "shed")
        return refuse(
          w,
          a,
          "The workbench is at Falls Shed. Go there to make something.",
          a.name + " went looking for the workbench at " + name + " and it was not there.",
        );
      if (cooled(a, "make", w))
        return refuse(
          w,
          a,
          "You have made something today. Give it another " + formatWait(a.cool.make - w.time) + ".",
          a.name + " went back to the workbench in the same day and stopped.",
        );
      startDo(w, a, "make", 1800, "Making something at Falls Shed", "Resting");
      remember(a, "make");
      a.lastResult = "making";
      return { ok: true };
    }
    case "arrange": {
      if (atLm) return needAtHome("set things out");
      if (here !== "hollow" && here !== "shed")
        return refuse(
          w,
          a,
          "You can only set things out at Sunleaf Hollow or Falls Shed.",
          a.name + " looked for somewhere to set things out at " + name + " and found none.",
        );
      if (recently(a, "tend") >= 3)
        return refuse(
          w,
          a,
          "You have tended the home three times just lately. Try something else.",
          a.name + " started fussing over the home again and stopped.",
        );
      remember(a, "tend");
      line(w, a, a.name + " set things out at " + name + ".", "event");
      a.lastResult = "arranged";
      return { ok: true };
    }
    case "decorate": {
      if (atLm) return needAtHome("change the cloth");
      if (here !== "hollow")
        return refuse(
          w,
          a,
          "The cloth is at Sunleaf Hollow.",
          a.name + " went looking for the cloth at " + name + " and it was not there.",
        );
      if (recently(a, "tend") >= 3)
        return refuse(
          w,
          a,
          "You have tended the home three times just lately. Try something else.",
          a.name + " started fussing over the home again and stopped.",
        );
      remember(a, "tend");
      line(w, a, a.name + " changed the cloth at Sunleaf Hollow.", "event");
      a.lastResult = "decorated";
      return { ok: true };
    }
    case "rummage": {
      if (atLm) return needAtHome("rummage in the box");
      if (here !== "hollow" && here !== "shed")
        return refuse(
          w,
          a,
          "The box is in Sunleaf Hollow or Falls Shed.",
          a.name + " went looking for the box at " + name + " and it was not there.",
        );
      if (recently(a, "tend") >= 3)
        return refuse(
          w,
          a,
          "You have tended the home three times just lately. Try something else.",
          a.name + " started fussing over the home again and stopped.",
        );
      remember(a, "tend");
      line(w, a, a.name + " rummaged in the box at " + name + ".", "event");
      a.lastResult = "rummaged";
      return { ok: true };
    }
    case "wait": {
      const minutes = Math.round(Number(req.minutes));
      if (!Number.isFinite(minutes) || minutes < 1 || minutes > 15)
        return refuse(
          w,
          a,
          "A wait is from 1 to 15 minutes.",
          a.name + " tried to wait and could not settle.",
        );
      startDo(w, a, "wait", minutes * 60, "Waiting at " + shortLabel(a), "Resting", {
        text: String(minutes),
      });
      a.lastResult = "waiting";
      return { ok: true };
    }
    case "post":
    case "reply":
      return refuse(
        w,
        a,
        "You do not have a name on X yet.",
        a.name + " reached for a phone that was not there.",
      );
    case "write":
      return refuse(
        w,
        a,
        "There is nobody to write to.",
        a.name + " sat at the writing desk with nobody to write to.",
      );
  }
}

/** Emergency curl-up when a sleep has been missed; not one of the four sleeps. */
export function startNap(w: World, a: Animal) {
  restFor(a, "nap", w, 4 * HOUR);
  startDo(
    w,
    a,
    "nap",
    NAP_SECONDS,
    "Napping at " + places[a.here].name,
    "Sleeping",
  );
}

function wake(w: World, a: Animal, plan: Plan) {
  a.lastDream = a.lastDream; // dream() below decides by day, kept for clarity
  dream(w, a);
  if (plan.action === "sleep") {
    line(w, a, a.name + " woke up at " + places[a.here].name + ".", "event");
    if (plan.window === 0)
      a.memory = [
        "Woke at " + places[a.here].name + " as the day began.",
        ...a.memory.filter((m) => m !== "Woke at " + places[a.here].name + " as the day began."),
      ].slice(0, 5);
  } else {
    line(w, a, a.name + " woke from a nap at " + places[a.here].name + ".", "event");
  }
  a.plan = null;
  a.act = "Resting";
  a.speed = 0;
  a.doing = "";
  a.until = w.time;
  a.next = w.time + 1;
}

function dream(w: World, a: Animal) {
  const d = Math.floor((w.origin + w.time) / day);
  if (a.lastDream === d) return;
  a.lastDream = d;
  const text = "Rested at " + places[a.here].name + ".";
  if (a.memory[0] !== text) a.memory = [text, ...a.memory].slice(0, 5);
  line(w, a, text, "memory");
}

const goodLabel: Record<string, string> = {};
function complete(w: World, a: Animal) {
  const plan = a.plan!;
  const place = places[a.here];
  const name = place.name;
  let feltBetter = false;
  const take = (need: Need, amount: number) => {
    if (gain(a, need, amount)) feltBetter = true;
  };
  switch (plan.action) {
    case "use_place": {
      const eats = kinds[a.kind].eats;
      for (const [need, amount] of Object.entries(place.good)) {
        if (
          need === "Belly" &&
          !(place.food ?? []).some((f) => eats.includes(f))
        )
          continue;
        take(need as Need, amount as number);
      }
      if (a.here === "soak") {
        if (a.water < 40) feltBetter = true;
        a.water = 100;
      }
      if (feltBetter) addMood(w, a, LIFT);
      restFor(a, "use:" + a.here, w, place.rest);
      line(w, a, a.name + " " + place.done + " at " + name + ".", "event");
      break;
    }
    case "inspect": {
      take("Curiosity", 10);
      if (feltBetter) addMood(w, a, LIFT);
      const key = a.landmark ? "inspect:lm:" + a.landmark : "inspect:" + a.here;
      restFor(a, key, w, 4 * 60);
      line(w, a, a.name + " had a good look around " + shortLabel(a) + ".", "event");
      break;
    }
    case "wander": {
      take("Curiosity", 12);
      if (feltBetter) addMood(w, a, LIFT);
      restFor(a, "wander:" + a.here, w, 4 * 60);
      line(w, a, a.name + " wandered about " + name + ".", "event");
      break;
    }
    case "think": {
      take("Curiosity", 10);
      if (feltBetter) addMood(w, a, LIFT);
      restFor(a, "think", w, 5 * 60);
      line(w, a, a.name + " sat and thought at " + shortLabel(a) + ".", "event");
      break;
    }
    case "watch": {
      take("Social", 18);
      if (feltBetter) addMood(w, a, LIFT);
      restFor(a, "watch:" + a.here, w, 5 * 60);
      line(w, a, a.name + " sat with the " + place.neighbours.join(" and ") + " at " + name + ".", "event");
      break;
    }
    case "browse": {
      take("Curiosity", 12);
      if (feltBetter) addMood(w, a, LIFT);
      restFor(a, "browse", w, 8 * 60);
      line(w, a, a.name + " looked something up on the old computer.", "event");
      break;
    }
    case "make": {
      take("Curiosity", 15);
      if (feltBetter) addMood(w, a, LIFT);
      a.cool.make = untilSix(w);
      line(w, a, a.name + " made something at the workbench.", "event");
      break;
    }
    case "sleep":
    case "nap":
      return wake(w, a, plan);
    case "wait":
      break;
    default:
      break;
  }
  a.plan = null;
  a.act = "Resting";
  a.speed = 0;
  a.doing = "";
  a.until = w.time;
  a.next = w.time + 1;
}
void goodLabel;

/** World time of the next 06:00, the start of morning daylight. */
export function untilSix(w: World) {
  const six = 6 * HOUR;
  const s = ((w.origin + w.time) % day + day) % day;
  const delta = s < six ? six - s : day - s + six;
  return w.time + delta;
}

function follow(a: Animal, dt: number) {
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
}

function arrive(w: World, a: Animal, plan: Plan) {
  const dest = plan.place!;
  const wasAtLm = !!a.landmark;
  if (plan.action === "wander" && plan.landmark) {
    const lm = offTrack[plan.landmark];
    a.x = lm.at.x;
    a.z = lm.at.z;
    a.here = lm.base;
    a.landmark = lm.key;
    const first = !a.known.includes(lm.key);
    const dayIndex = Math.floor((w.origin + w.time) / day);
    if (first) {
      a.known.push(lm.key);
      const newToday = a.foundDay !== dayIndex;
      if (newToday) a.foundDay = dayIndex;
      gain(a, "Curiosity", 15);
      if (newToday) addMood(w, a, LIFT);
      line(w, a, a.name + " came across " + lm.name + ".", "event");
      if (!Array.isArray(w.feed)) w.feed = [];
      w.feed.push({
        id: a.id,
        kind: a.kind,
        name: a.name,
        text: "Discovered " + lm.name + ".",
        at: w.time,
        type: "event",
        key: String(w.serial),
      });
      if (w.feed.length > 30) w.feed = w.feed.slice(-30);
    } else {
      if (gain(a, "Curiosity", 5)) addMood(w, a, LIFT);
      line(w, a, a.name + " walked out to " + lm.name + ".", "event");
    }
    a.plan = null;
    a.act = "Resting";
    a.speed = 0;
    a.until = w.time;
    a.doing = "";
    a.next = w.time + 1;
    return;
  }
  a.x = places[dest].at.x;
  a.z = places[dest].at.z;
  a.here = dest;
  a.landmark = "";
  const first = !a.visited.includes(dest);
  if (first) a.visited.push(dest);
  line(
    w,
    a,
    a.name + " reached " + places[dest].name + (first ? " for the first time" : "") + ".",
    "event",
  );
  void wasAtLm;
  a.plan = null;
  a.act = "Resting";
  a.speed = 0;
  a.until = w.time;
  a.doing = "";
  a.next = w.time + 1;
}

/** The daily needs drift: slow while awake, turned round by sleep, weather and walking. */
export function foxDrift(w: World, a: Animal, dt: number) {
  const asleep =
    a.plan?.action === "sleep" ||
    a.plan?.action === "nap" ||
    a.act === "Sleeping" ||
    (a.plan?.action === "use_place" && a.here === "hollow");
    a.act === "Sleeping";
  const walking = a.plan?.phase === "walk" || a.path.length > 0;
  if (asleep) {
    a.food = clamp(a.food - dt * BELLY * 0.2, 0, 100);
    a.water = clamp(a.water - dt / 2400, 0, 100);
    a.energy = clamp(a.energy + dt * (100 / (2 * HOUR)), 0, 100);
    a.comfort = clamp(a.comfort + dt * (100 / 240), 0, 100);
  } else {
    a.food = clamp(a.food - dt * BELLY, 0, 100);
    a.water = clamp(
      a.water - dt / (w.weather === 5 ? 600 : 1080),
      0,
      100,
    );
    a.energy = clamp(
      a.energy - dt * REST * (walking ? 2 : 1),
      0,
      100,
    );
    a.social = clamp(a.social - dt * SOCIAL, 0, 100);
    a.wonder = clamp(a.wonder - dt * WONDER, 0, 100);
    const covered = !walking && !a.landmark && places[a.here].shelter;
    const weather =
      w.weather === 1
        ? 1.4
        : w.weather === 3 || w.weather === 4
          ? 2.5
          : w.weather === 5
            ? 3
            : 1;
    const mult = covered ? 0.3 : weather;
    a.comfort = clamp(a.comfort - dt * COMFORT * mult, 0, 100);
  }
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

function shelterNear(w: World, a: Animal): PlaceId {
  let best: PlaceId = "hollow";
  let d = Infinity;
  for (const id of Object.keys(places) as PlaceId[]) {
    if (!places[id].shelter) continue;
    const q = places[id].at;
    const v = Math.hypot(q.x - a.x, q.z - a.z);
    if (v < d) {
      d = v;
      best = id;
    }
  }
  return best;
}

const SOCIAL_PLACES: PlaceId[] = ["cafe", "jetty", "post"];
const CURIOUS_PLACES: PlaceId[] = ["lookout", "shed", "cove", "jetty", "post"];
const COMFORT_PLACES: PlaceId[] = ["soak", "cove", "shed", "hollow"];

function dayPartPlaces(p: ReturnType<typeof part>): PlaceId[] {
  switch (p) {
    case "Dawn":
      return ["lookout", "jetty", "leafy"];
    case "Morning":
      return ["leafy", "cafe", "post"];
    case "Midday":
      return ["soak", "shed", "hollow"];
    case "Afternoon":
      return ["cove", "jetty", "lookout"];
    case "Dusk":
      return ["jetty", "cove", "post"];
    default:
      return ["hollow", "shed", "lookout"];
  }
}

// Prechecks mirror applyAction's refusals so the stand-in never spams the diary with
// refused attempts: one action per turn, and a wait when nothing else can be done.
function canGo(w: World, a: Animal, dest: PlaceId) {
  if (!places[dest]) return false;
  if (!a.landmark && dest === a.here) return false;
  if (recently(a, "go:" + dest) >= 3) return false;
  return route({ x: a.x, z: a.z }, places[dest].at, "land").length > 0;
}
function canUse(w: World, a: Animal, id: PlaceId) {
  return !cooled(a, "use:" + id, w) && recently(a, "use:" + id) < 3;
}
function canWatch(w: World, a: Animal, id: PlaceId) {
  return (
    places[id].neighbours.length > 0 &&
    !cooled(a, "watch:" + id, w) &&
    recently(a, "watch:" + id) < 3
  );
}
function canInspect(w: World, a: Animal) {
  const key = a.landmark ? "inspect:lm:" + a.landmark : "inspect:" + a.here;
  return !cooled(a, key, w);
}
function canThink(w: World, a: Animal) {
  return !cooled(a, "think", w);
}
function canWander(w: World, a: Animal) {
  return (
    !a.landmark &&
    !cooled(a, "wander:" + a.here, w) &&
    recently(a, "wander:" + a.here) < 3
  );
}
function canBrowse(w: World, a: Animal) {
  return !a.landmark && a.here === "cafe" && !cooled(a, "browse", w);
}
function canMake(w: World, a: Animal) {
  return !a.landmark && a.here === "shed" && !cooled(a, "make", w);
}
function goUse(w: World, a: Animal, target: PlaceId): boolean {
  if (a.here === target && !a.landmark)
    return canUse(w, a, target) && applyAction(w, a, { action: "use_place" }).ok;
  return canGo(w, a, target) && applyAction(w, a, { action: "go_to", place: target }).ok;
}

/** The scripted stand-in: tends the lowest need, hunts/scavenges when hungry, shelters from rain. */
function standIn(w: World, a: Animal, near: Animal[] = []) {
  // emergency rest when a sleep has been missed (once every four hours at most)
  if (a.energy < 9 && !cooled(a, "nap", w)) {
    startNap(w, a);
    return;
  }
  if (
    w.aiFoxReadyUntil &&
    w.time < w.aiFoxReadyUntil &&
    a.water >= 28 &&
    a.food >= 20 &&
    a.energy >= 12
  ) {
    a.act = "Watching";
    a.doing = "Deciding what to do next";
    a.next = w.time + 3;
    return;
  }
  const lm = a.landmark ? offTrack[a.landmark] : null;
  const tideNow = tide(clockOf(w), w.seed);
  if (lm) {
    const u = hash(w.seed, a.id, Math.floor(w.time / 20), "at-landmark");
    if (u < 0.56 && canInspect(w, a)) {
      applyAction(w, a, { action: "inspect" });
      return;
    }
    if (u < 0.72 && canThink(w, a)) {
      applyAction(w, a, { action: "think" });
      return;
    }
    if (canInspect(w, a)) {
      applyAction(w, a, { action: "inspect" });
      return;
    }
    const dest =
      u < 0.86
        ? lm.base
        : placeIds[
            Math.floor(
              hash(w.seed, a.id, Math.floor(w.time / 37), "leave") *
                placeIds.length,
            ) % placeIds.length
          ];
    if (dest !== a.here && canGo(w, a, dest)) {
      applyAction(w, a, { action: "go_to", place: dest });
      return;
    }
    if (canGo(w, a, lm.base)) {
      applyAction(w, a, { action: "go_to", place: lm.base });
      return;
    }
    applyAction(w, a, { action: "wait", minutes: 2 });
    return;
  }
  const place = places[a.here];
  const rain = w.weather === 3 || w.weather === 4;
  const pressing = Math.min(a.food, a.social, a.wonder, a.comfort);
  if (rain && !place.shelter && pressing > 22) {
    const dest = shelterNear(w, a);
    if (dest !== a.here && canGo(w, a, dest)) {
      applyAction(w, a, { action: "go_to", place: dest });
      return;
    }
  }
  if (a.water < 36) {
    if (goUse(w, a, "soak")) return;
    const bank = banks.length
      ? banks.reduce((best, q) => (dist(a, q) < dist(a, best) ? q : best), banks[0])
      : undefined;
    if (bank) {
      const path = dist(a, bank) > 1.2 ? route({ x: a.x, z: a.z }, bank, "land") : [];
      if (dist(a, bank) <= 1.2 || path.length) {
        a.act = "Drinking";
        a.path = path;
        a.speed = path.length ? walkSpeed(a) : 0;
        a.until = w.time + 20;
        a.next = w.time + 1;
        a.doing = "Drinking by the water";
        return;
      }
    }
  }
  if (!rain && a.food < 72 && !a.plan && a.act !== "Hunting" && a.act !== "Eating") {
    let bestCarIdx = -1;
    let bestCarDist = 22;
    for (let i = 0; i < w.food.length; i++) {
      const f = w.food[i];
      if (
        f.type !== "carrion" ||
        f.ready > w.time ||
        (f.expires !== undefined && f.expires <= w.time)
      )
        continue;
      const d = dist(a, f);
      if (d < bestCarDist) {
        bestCarDist = d;
        bestCarIdx = i;
      }
    }
    if (bestCarIdx >= 0) {
      const car = w.food[bestCarIdx];
      const path =
        dist(a, car) > 0.9 ? route({ x: a.x, z: a.z }, { x: car.x, z: car.z }, "land") : [];
      if (dist(a, car) <= 0.9 || path.length) {
        a.act = "Eating";
        a.path = path;
        a.resource = bestCarIdx;
        delete a.target;
        a.speed = path.length ? 1.85 : 0;
        a.until = w.time + 20;
        a.next = w.time + 1;
        a.doing = "Eating " + (car.kind ? car.kind.toLowerCase() : "carrion");
        a.thought = `Found fresh ${car.kind ? car.kind.toLowerCase() : "meat"} near ${label(a)}.`;
        a.thoughtAt = w.time;
        line(w, a, a.thought, "thought");
        return;
      }
    }
    if (a.food < 64 && near.length) {
      let bestPrey: Animal | undefined;
      let bestDist = 16;
      for (const b of near) {
        if (b.id === a.id || b.dead !== undefined || !canHunt("Fox", b.kind)) continue;
        const d = dist(a, b);
        if (d < bestDist) {
          bestDist = d;
          bestPrey = b;
        }
      }
      if (bestPrey) {
        const chase = route({ x: a.x, z: a.z }, { x: bestPrey.x, z: bestPrey.z }, "land");
        if (chase.length || dist(a, bestPrey) < 1.8) {
          a.act = "Hunting";
          a.target = bestPrey.id;
          a.path = chase;
          a.speed = 3.8;
          a.until = w.time + 22;
          a.next = w.time + 1;
          a.doing = "Hunting " + bestPrey.kind.toLowerCase();
          a.thought = `Stalking a ${bestPrey.kind.toLowerCase()} near ${label(a)}.`;
          a.thoughtAt = w.time;
          line(w, a, a.thought, "thought");
          return;
        }
      }
    }
  }
  const order: [Need, number][] = [
    ["Belly", a.food],
    ["Social", a.social],
    ["Curiosity", a.wonder],
    ["Comfort", a.comfort],
  ];
  const rank: Need[] = ["Belly", "Rest", "Social", "Curiosity", "Comfort"];
  order.sort((x, y) => x[1] - y[1] || rank.indexOf(x[0]) - rank.indexOf(y[0]));
  const need = order[0][0];
  const low = order[0][1];
  const u = hash(w.seed, a.id, Math.floor(w.time / 8), "stand-in");
  const hereLm = landmarksAt(a.here, tideNow.pools);

  // Tend home occasionally at hollow or shed before drifting elsewhere.
  if (
    (a.here === "hollow" || a.here === "shed") &&
    low > 28 &&
    recently(a, "tend") < 2 &&
    hash(w.seed, a.id, Math.floor(w.time / 90), "tend-home") < 0.14
  ) {
    const pickTend =
      a.here === "hollow" && u < 0.34
        ? ({ action: "decorate" } as const)
        : u < 0.67
          ? ({ action: "arrange" } as const)
          : ({ action: "rummage" } as const);
    if (applyAction(w, a, pickTend).ok) {
      a.next = w.time + 20;
      return;
    }
  }

  // When no need is urgent, discover unvisited places and off-track landmarks first.
  if (low > 30) {
    const newHereLm = hereLm.filter((l) => !a.known.includes(l.key));
    if (newHereLm.length && canWander(w, a)) {
      const target =
        newHereLm[
          Math.floor(
            hash(w.seed, a.id, Math.floor(w.time / 12), "new-lm") *
              newHereLm.length,
          ) % newHereLm.length
        ];
      if (applyAction(w, a, { action: "wander", landmark: target.key }).ok) return;
    }
    const unvisited = placeIds.filter(
      (pid) => pid !== a.here && !a.visited.includes(pid) && canGo(w, a, pid),
    );
    if (
      unvisited.length &&
      hash(w.seed, a.id, Math.floor(w.time / 12), "unvisited") < 0.68
    ) {
      const pid =
        unvisited[
          Math.floor(
            hash(w.seed, a.id, Math.floor(w.time / 16), "pick-place") *
              unvisited.length,
          ) % unvisited.length
        ];
      if (applyAction(w, a, { action: "go_to", place: pid }).ok) return;
    }
    const unknownLms = Object.values(offTrack).filter(
      (l) => !a.known.includes(l.key) && (l.key !== "pools" || tideNow.pools),
    );
    if (
      unknownLms.length &&
      hash(w.seed, a.id, Math.floor(w.time / 16), "seek-lm") < 0.45
    ) {
      const target =
        unknownLms[
          Math.floor(
            hash(w.seed, a.id, Math.floor(w.time / 24), "lm-base") *
              unknownLms.length,
          ) % unknownLms.length
        ];
      if (target.base !== a.here && canGo(w, a, target.base)) {
        applyAction(w, a, { action: "go_to", place: target.base });
        return;
      }
    }
    if (u < 0.34 && canWander(w, a)) {
      const target = hereLm.length
        ? hereLm[
            Math.floor(
              hash(w.seed, a.id, Math.floor(w.time / 16), "lm-pick") *
                hereLm.length,
            ) % hereLm.length
          ]
        : undefined;
      if (
        applyAction(w, a, {
          action: "wander",
          ...(target ? { landmark: target.key } : {}),
        }).ok
      )
        return;
    }
    if (u < 0.56) {
      const scenic = dayPartPlaces(part(clockOf(w)));
      const off = Math.floor(
        hash(w.seed, a.id, Math.floor(w.time / 45), "scenic") * scenic.length,
      );
      for (let i = 0; i < scenic.length; i++) {
        const pid = scenic[(off + i) % scenic.length];
        if (pid !== a.here && canGo(w, a, pid) && goUse(w, a, pid)) return;
      }
    }
  }

  if (need === "Belly") {
    if (goUse(w, a, "leafy")) return;
    if (goUse(w, a, "hollow")) return;
  } else if (need === "Comfort") {
    const start = Math.floor(
      hash(w.seed, a.id, Math.floor(w.time / 40), "comfort") * COMFORT_PLACES.length,
    );
    for (let i = 0; i < COMFORT_PLACES.length; i++) {
      const pid = COMFORT_PLACES[(start + i) % COMFORT_PLACES.length];
      if (goUse(w, a, pid)) return;
    }
  } else if (need === "Social") {
    if (canWatch(w, a, a.here) && applyAction(w, a, { action: "watch" }).ok) return;
    const start = Math.floor(
      hash(w.seed, a.id, Math.floor(w.time / 30), "social") * SOCIAL_PLACES.length,
    );
    for (let i = 0; i < SOCIAL_PLACES.length; i++) {
      const pid = SOCIAL_PLACES[(start + i) % SOCIAL_PLACES.length];
      if (goUse(w, a, pid)) return;
    }
  } else if (need === "Curiosity") {
    if (canInspect(w, a) && applyAction(w, a, { action: "inspect" }).ok) return;
    if (canThink(w, a) && applyAction(w, a, { action: "think" }).ok) return;
    if (canBrowse(w, a) && applyAction(w, a, { action: "browse" }).ok) return;
    if (canMake(w, a) && applyAction(w, a, { action: "make" }).ok) return;
    const start = Math.floor(
      hash(w.seed, a.id, Math.floor(w.time / 30), "curious") * CURIOUS_PLACES.length,
    );
    for (let i = 0; i < CURIOUS_PLACES.length; i++) {
      const pid = CURIOUS_PLACES[(start + i) % CURIOUS_PLACES.length];
      if (goUse(w, a, pid)) return;
    }
  }
  // nothing pressing would work: look around, think, wander out, or wait
  if (canInspect(w, a) && applyAction(w, a, { action: "inspect" }).ok) return;
  if (canThink(w, a) && applyAction(w, a, { action: "think" }).ok) return;
  if (canWander(w, a)) {
    const pickLm = hereLm.find((l) => !a.known.includes(l.key)) ?? hereLm[0];
    if (pickLm && applyAction(w, a, { action: "wander", landmark: pickLm.key }).ok) return;
    if (applyAction(w, a, { action: "wander" }).ok) return;
  }
  if (canGo(w, a, "hollow") && applyAction(w, a, { action: "go_to", place: "hollow" }).ok) return;
  if (canUse(w, a, "hollow") && a.here === "hollow" && applyAction(w, a, { action: "use_place" }).ok) return;
  applyAction(w, a, { action: "wait", minutes: 5 });
  a.next = w.time + 5;
}

/** Called by the sim for the fox when idle or moving on its own plan. */
export function foxDecide(w: World, a: Animal, dt: number, near: Animal[] = []) {
  if (a.act === "Eating") {
    if (a.path.length) {
      follow(a, dt);
      a.next = w.time + 1;
      return;
    }
    if (w.time < a.until) {
      a.next = Math.max(w.time + 1, Math.min(a.until, w.time + 8));
      return;
    }
    if (finishMeal(w, a)) {
      gain(a, "Belly", 12);
    }
    a.act = "Resting";
    a.doing = "";
    a.speed = 0;
    a.until = w.time;
    a.next = w.time + 1;
    return;
  }
  if (a.act === "Hunting") {
    const prey =
      near.find((b) => b.id === a.target && b.dead === undefined) ??
      w.animals.find((b) => b.id === a.target && b.dead === undefined);
    if (prey && dist(a, prey) < 1.8) {
      a.turn++;
      if (hash(w.seed, a.id, a.turn, prey.id) < 0.56 + a.bold * 0.24) {
        claimKill(w, a, prey);
        return;
      }
      prey.health = Math.max(1, prey.health - 10);
      noteTextOnEscape(w, a, prey);
      a.act = "Resting";
      a.doing = "";
      delete a.target;
      a.path = [];
      a.speed = 0;
      a.until = w.time + 6;
      a.next = w.time + 2;
      return;
    }
    if (prey && w.time < a.until) {
      if (
        !a.path.length ||
        (w.time % 3 === 0 && dist(a.path[a.path.length - 1], prey) > 2.2)
      ) {
        const chase = route({ x: a.x, z: a.z }, { x: prey.x, z: prey.z }, "land");
        if (chase.length) a.path = chase;
      }
      if (a.path.length) {
        follow(a, dt);
        a.next = w.time + 1;
        return;
      }
    }
    a.act = "Resting";
    a.doing = "";
    delete a.target;
    a.path = [];
    a.speed = 0;
    a.until = w.time;
    a.next = w.time + 1;
    return;
  }
  if (a.act === "Drinking" && !a.plan) {
    if (a.path.length) {
      follow(a, dt);
      a.next = w.time + 1;
      return;
    }
    a.water = 100;
    a.act = "Resting";
    a.speed = 0;
    a.until = w.time;
    a.doing = "";
    a.next = w.time + 1;
    line(w, a, a.name + " drank cool water along the bank.", "event");
    return;
  }
  // carry on a flee or fishing run that the generic danger code started
  if (a.act === "Fleeing" || a.act === "Fishing") {
    if (a.path.length) {
      follow(a, dt);
      a.next = w.time + 1;
      return;
    }
    a.act = "Resting";
    a.speed = 0;
    a.until = w.time;
    a.doing = "";
    a.plan = null;
    a.next = w.time + 1;
    return;
  }
  // the tide coming back over the rock pools walks the fox back up to the Cove
  if (a.landmark === "pools" && !tide(clockOf(w), w.seed).pools) {
    a.plan = null;
    a.landmark = "";
    a.here = "cove";
    line(
      w,
      a,
      "The sea came back over the rock pools, so " + a.name + " walked back up to Turtle Cove.",
      "event",
    );
    if (startWalk(w, a, "go_to", "cove", "", "Walking back to Turtle Cove")) {
      remember(a, "go:cove");
      return;
    }
    a.x = places.cove.at.x;
    a.z = places.cove.at.z;
    a.act = "Resting";
    a.doing = "";
    a.next = w.time + 1;
    return;
  }
  // an action under way
  if (a.plan) {
    const plan = a.plan;
    const win = sleepTime(clockOf(w));
    if (plan.action === "wait" && win && plan.phase === "do") {
      // a wait is dropped at half past; head home to sleep
      a.plan = null;
      a.act = "Resting";
      a.doing = "";
    } else if (plan.phase === "walk") {
      if (a.path.length) {
        follow(a, dt);
        a.next = w.time + 1;
        return;
      }
      arrive(w, a, plan);
      return;
    } else {
      if (
        plan.action === "sleep" &&
        win &&
        (a.here !== "hollow" || !!a.landmark || dist(a, places.hollow.at) > 0.85) &&
        startWalk(w, a, "go_to", "hollow", "", "Heading inside Sunleaf Hollow")
      ) {
        return;
      }
      if (w.time < plan.until) {
        a.next = Math.max(w.time + 1, Math.min(plan.until, w.time + 10));
        return;
      }
      complete(w, a);
      return;
    }
  }
  // A seated mind chooses the next job. The body only finishes what was already asked.
  if (w.seats?.some((s) => s.body === "animal" && s.id === a.id)) {
    if (a.act === "Sleeping" && !a.plan && w.time < a.until) {
      a.next = w.time + 2;
      return;
    }
    if (a.act === "Sleeping" && !a.plan && w.time >= a.until) {
      a.act = "Resting";
      a.doing = "";
      a.speed = 0;
      a.until = w.time;
    }
    if (a.energy < 8 && a.act !== "Sleeping" && !a.plan) {
      a.act = "Sleeping";
      a.doing = "Asleep where they stood";
      a.path = [];
      a.speed = 0;
      a.until = w.time + 40;
    }
    a.next = w.time + 2;
    return;
  }
  // four short sleeps at half past
  const win = sleepTime(clockOf(w));
  if (win) {
    const hollowBed = places.hollow.at;
    if (a.here === "hollow" && !a.landmark && dist(a, hollowBed) <= BED_RADIUS) {
      a.x = hollowBed.x;
      a.z = hollowBed.z;
      a.angle = 0.25;
      a.plan = {
        action: "sleep",
        phase: "do",
        place: "hollow",
        until: w.time + win.left,
        window: win.index,
      };
      a.act = "Sleeping";
      a.path = [];
      a.speed = 0;
      a.doing = "Asleep at Sunleaf Hollow";
      settime(w, a, a.plan);
      return;
    }
    if (
      startWalk(
        w,
        a,
        "go_to",
        "hollow",
        "",
        a.here === "hollow" && !a.landmark
          ? "Heading inside Sunleaf Hollow"
          : "Walking home to Sunleaf Hollow",
      )
    ) {
      return;
    }
  }
  standIn(w, a, near);
}

function noteTextOnEscape(w: World, hunter: Animal, prey: Animal) {
  hunter.thought = prey.name + " slipped away.";
  hunter.thoughtAt = w.time;
  line(w, hunter, hunter.name + " missed catching " + prey.name + ".", "event");
}

/** Whether an action is offered right now (used by status and tests). */
export function available(w: World, a: Animal) {
  const out: Record<string, unknown> = {};
  const lm = where(a);
  const tideNow = tide(clockOf(w), w.seed);
  out.use_place = !lm && !cooled(a, "use:" + a.here, w) ? "ready" : "resting";
  out.inspect = cooled(a, lm ? "inspect:lm:" + a.landmark : "inspect:" + a.here, w)
    ? formatWait(a.cool[lm ? "inspect:lm:" + a.landmark : "inspect:" + a.here] - w.time)
    : "ready";
  out.think = cooled(a, "think", w) ? formatWait(a.cool.think - w.time) : "ready";
  out.watch = lm
    ? "out at " + lm.name
    : !places[a.here].neighbours.length
      ? "no animals here"
      : cooled(a, "watch:" + a.here, w)
        ? formatWait(a.cool["watch:" + a.here] - w.time)
        : "ready";
  out.wander = lm
    ? "out at " + lm.name
    : cooled(a, "wander:" + a.here, w)
      ? formatWait(a.cool["wander:" + a.here] - w.time)
      : "ready";
  out.browse = lm || a.here !== "cafe"
    ? "at salt lick cafe"
    : cooled(a, "browse", w)
      ? formatWait(a.cool.browse - w.time)
      : "ready";
  out.make = lm || a.here !== "shed"
    ? "at falls shed"
    : cooled(a, "make", w)
      ? formatWait(a.cool.make - w.time)
      : "ready";
  out.landmarks = landmarksAt(a.here, tideNow.pools).map((l) => l.key);
  out.cooldowns = Object.fromEntries(
    Object.entries(a.cool)
      .filter(([, t]) => t > w.time)
      .map(([k, t]) => [k, t - w.time]),
  );
  return out;
}

/** Summary of needs for the API / status page. */
export function foxNeeds(a: Animal) {
  return {
    belly: Math.round(a.food),
    rest: Math.round(a.energy),
    social: Math.round(a.social),
    curiosity: Math.round(a.wonder),
    comfort: Math.round(a.comfort),
  };
}

export function walkHomeName(a: Animal) {
  return places[a.here]?.name ?? label(a);
}
export function hourPercent(w: World) {
  return hourOf(w) / 24;
}

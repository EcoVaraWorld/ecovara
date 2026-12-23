import test from "node:test";
import assert from "node:assert/strict";
import { create, tick, snapshot, hydrate, type World, type Animal } from "../world/sim";
import { day, seasonDuration, year } from "../world/species";
import {
  HOUR,
  part,
  moon,
  tide,
  tidePeriod,
  synodic,
  moonNames,
  sleepTime,
  sleeps,
} from "../world/cycle";
import { needNames, needValue, moodValue, moodWord, energyWord } from "../world/feelings";
import {
  places,
  placeIds,
  tracks,
  walkSeconds,
  offTrack,
  landmarkKeys,
  landmarksAt,
  formatWait,
} from "../world/places";
import {
  applyAction,
  foxDecide,
  foxDrift,
  foxMood,
  available,
  untilSix,
} from "../world/actions";
import { p } from "../world/land";
import { Store } from "../storage";

const clock = (w: World) => (((w.origin + w.time) % day) + day) % day;
const planOf = (a: Animal) => a.plan;
function onlyFox(origin: number) {
  const w = create("ecovara", origin);
  const fox = w.animals[0];
  w.animals = [fox];
  w.events = w.events.filter((e) => e.id === fox.id);
  w.serial = w.events.length;
  return { w, fox };
}

test("clock: 10-min day parts, moon names, tidal cycle and four sleeps", () => {
  assert.equal(day, 600);
  assert.equal(part(4 * HOUR + HOUR - 1), "Night");
  assert.equal(part(5 * HOUR), "Dawn");
  assert.equal(part(7 * HOUR), "Morning");
  assert.equal(part(11 * HOUR), "Midday");
  assert.equal(part(14 * HOUR), "Afternoon");
  assert.equal(part(17 * HOUR), "Dusk");
  assert.equal(part(19.5 * HOUR + 5), "Night");

  const newMoon = 947182440;
  const m0 = moon(newMoon);
  assert.equal(m0.name, "New moon");
  assert.ok(m0.illumination < 1e-9);
  assert.equal(moon(newMoon + synodic / 2).name, "Full moon");
  const seen = new Set<string>();
  for (let i = 0; i < 32; i++) seen.add(moon(newMoon + (synodic * i) / 32).name);
  assert.deepEqual([...seen].sort(), [...moonNames].sort());

  const t0 = newMoon + 123456;
  const a = tide(t0, "ecovara"),
    b = tide(t0 + tidePeriod, "ecovara");
  assert.ok(Math.abs(a.phase - b.phase) < 1e-9, "tide phase repeats every cycle");
  assert.ok(Math.abs(a.height) <= 0.4 && Math.abs(b.height) <= 0.4);
  assert.equal(a.pools, a.height < -0.24);
  let dry = 0,
    wet = 0;
  for (let i = 0; i < 48; i++) {
    const q = tide(t0 + (tidePeriod * i) / 48, "ecovara");
    assert.ok(["high", "low", "coming in", "going out"].includes(q.direction));
    if (q.pools) dry++;
    else wet++;
  }
  assert.ok(dry > 0 && wet > 0, "tide both covers and uncovers the rock pools");

  assert.equal(sleeps.length, 4);
  const s0 = sleepTime(5.5 * HOUR)!;
  assert.equal(s0.index, 0);
  assert.equal(s0.left, Math.round(0.5 * HOUR));
  assert.equal(sleepTime(6 * HOUR), null);
  assert.equal(sleepTime(11.75 * HOUR)!.index, 1);
  assert.equal(sleepTime(17.96 * HOUR)!.left, 1);
  assert.equal(sleepTime(23.5 * HOUR)!.index, 3);
  assert.equal(sleepTime(4 * HOUR), null);
});

test("feelings: mood from five needs, mood and energy words", () => {
  const full = { food: 80, energy: 80, social: 80, wonder: 80, comfort: 80 };
  assert.ok(Math.abs(moodValue(full) - 0.6) < 1e-9);
  assert.equal(moodWord(0.6), "Delighted");
  assert.equal(moodWord(0.35), "Cheerful");
  assert.equal(moodWord(0.1), "Content");
  assert.equal(moodWord(-0.05), "A bit flat");
  assert.equal(moodWord(-0.2), "Glum");
  assert.equal(moodWord(-0.6), "Miserable");
  for (const n of needNames) assert.equal(needValue(full, n), 80);
  const hungry = { ...full, food: 0 };
  assert.ok(moodValue(hungry) < 0.6 - 0.1);
  assert.equal(
    moodWord(
      moodValue({ food: 0, energy: 0, social: 0, wonder: 0, comfort: 0 }),
    ),
    "Miserable",
  );
  assert.equal(energyWord(88, 12 * HOUR), "Lively");
  assert.equal(energyWord(88, 17.5 * HOUR), "Full of beans");
  assert.equal(energyWord(88, 11.5 * HOUR), "Lively");
  assert.equal(energyWord(50, 12 * HOUR), "Steady");
  assert.equal(energyWord(20, 12 * HOUR), "Worn out");
});

test("places: nine places, twelve tracks and seven landmarks with tidal pools", () => {
  assert.equal(placeIds.length, 9);
  assert.equal(tracks.length, 12);
  assert.equal(new Set(placeIds.map((id) => places[id].name)).size, 9);
  for (const id of placeIds) {
    const q = places[id];
    assert.ok(q.does && q.doing && q.done && q.look.length >= 2);
    assert.ok(q.takes >= 180 && q.takes <= 1800, id + " takes " + q.takes);
    assert.ok(q.rest > q.takes, id + " rest");
    assert.equal(walkSeconds(id, id), 0);
  }
  let longest = 0;
  for (const x of placeIds)
    for (const y of placeIds) {
      const d = walkSeconds(x, y);
      assert.ok(Number.isFinite(d), x + " -> " + y);
      assert.equal(d, walkSeconds(y, x));
      longest = Math.max(longest, d);
    }
  assert.ok(longest <= 240, "longest walk " + longest);
  for (const [a, b, sec] of tracks) assert.equal(walkSeconds(a, b), sec);

  assert.equal(landmarkKeys.length, 7);
  for (const k of landmarkKeys) {
    const l = offTrack[k];
    assert.ok(placeIds.includes(l.base), k + " base");
    assert.ok(l.walk > 0 && l.walk <= 20);
    assert.ok(l.name && l.description);
  }
  assert.equal(offTrack.pools.tidal, true);
  const coveDry = landmarksAt("cove", true).map((l) => l.key);
  const coveWet = landmarksAt("cove", false).map((l) => l.key);
  assert.ok(coveDry.includes("pools") && coveDry.includes("boat"));
  assert.ok(!coveWet.includes("pools") && coveWet.includes("boat"));
  assert.deepEqual(landmarksAt("leafy", true).map((l) => l.key), ["orchard"]);
  assert.equal(formatWait(0), "0 seconds");
  assert.equal(formatWait(60), "1 minute");
  assert.equal(formatWait(72), "1 min 12 s");
  assert.equal(formatWait(150), "2 min 30 s");
});

test("fox keeps the four short sleeps at Sunleaf Hollow and wakes at six", () => {
  const { w, fox } = onlyFox(5 * HOUR);
  let slept = false,
    wokeBySix = false,
    sleptBeforeSix = false;
  for (let i = 0; i < 60; i++) {
    tick(w);
    const c = clock(w);
    if (c >= 5.2 * HOUR && c < 5.95 * HOUR) {
      if (fox.act === "Sleeping" && fox.plan?.action === "sleep") slept = true;
      assert.equal(fox.here, "hollow");
      assert.equal(fox.landmark, "");
    }
    if (fox.plan?.action === "sleep" && fox.here === "hollow") sleptBeforeSix = true;
    if (c >= 6 * HOUR + 1 && c < 6 * HOUR + 3) {
      wokeBySix = fox.act !== "Sleeping" && fox.plan?.action !== "sleep";
    }
  }
  assert.ok(sleptBeforeSix, "fox slept in the 5:00-6:00 window");
  assert.ok(slept, "fox was asleep at Hollow before 6:00");
  assert.ok(wokeBySix, "fox was awake by 6:00");
  assert.ok(fox.memory.some((m) => m.includes("Sunleaf Hollow")));
  const snap = snapshot(w);
  assert.ok(snap.sleepLeft >= 0);
  assert.ok(["Dawn", "Morning", "Midday"].includes(snap.part));
});

test("actions: one at a time, cooldown refusals knock mood and write diary lines", () => {
  const { w, fox } = onlyFox(12 * HOUR);
  w.time = 10;
  fox.last = 10;
  fox.here = "soak";
  fox.landmark = "";
  fox.x = places.soak.at.x;
  fox.z = places.soak.at.z;
  fox.plan = null;
  fox.act = "Resting";
  fox.cool = {};
  fox.recent = [];
  fox.known = [];
  fox.moodLift = 0;
  fox.moodLiftAt = 0;
  fox.food = 80;
  fox.water = 80;
  fox.energy = 80;
  fox.comfort = 80;
  fox.social = 80;
  fox.wonder = 80;

  const start = applyAction(w, fox, { action: "use_place" });
  assert.equal(start.ok, true);
  assert.equal(planOf(fox)?.action, "use_place");
  assert.equal(planOf(fox)?.until, 190);
  assert.equal(fox.doing, "Drinking at Lotus Pool");
  assert.ok(w.events.some((e) => e.text.includes("Drinking")));

  const busy = applyAction(w, fox, { action: "go_to", place: "leafy" });
  assert.equal(busy.ok, false);
  assert.match(busy.ok ? "" : busy.reason, /middle of something/);
  assert.ok(w.events.at(-1)!.text.includes("pulled away"));

  const said = applyAction(w, fox, { action: "say", text: "Cool water." });
  assert.equal(said.ok, true);
  assert.ok(w.events.at(-1)!.text.includes(fox.name + ' said "Cool water."'));

  const baseMood = moodValue(fox);
  w.time = 190;
  foxDecide(w, fox, 180);
  assert.equal(fox.plan, null);
  assert.equal(fox.water, 100);
  assert.equal(fox.comfort, 100);
  assert.ok(fox.food > 86);
  assert.ok(fox.here === "soak" && fox.cool["use:soak"] === 190 + 1200);
  assert.ok(w.events.at(-1)!.text.includes("had a drink at Lotus Pool"));

  const before = foxMood(w, fox);
  const again = applyAction(w, fox, { action: "use_place" });
  assert.equal(again.ok, false);
  assert.match(again.ok ? "" : again.reason, /Give it another 20 minutes/);
  assert.ok(w.events.at(-1)!.text.includes("again for the same thing and stopped"));
  const after = foxMood(w, fox);
  assert.ok(before - after > 0.45 && before - after < 0.52, "refusal knocks 7× lift");
  assert.ok(fox.moodLift < 0 && fox.refusal.length > 0);
  void baseMood;

  // inspect has its own 30-minute cooldown at a place
  fox.cool = {};
  const look = applyAction(w, fox, { action: "inspect" });
  assert.equal(look.ok, true);
  w.time = planOf(fox)!.until;
  foxDecide(w, fox, 120);
  assert.ok(fox.cool["inspect:soak"] === w.time + 240);
  const look2 = applyAction(w, fox, { action: "inspect" });
  assert.equal(look2.ok, false);
  assert.match(look2.ok ? "" : look2.reason, /looked around here not long ago/);
});

test("landmarks: restrictions at a landmark, first find lifts mood, tide walks the fox home", () => {
  const { w, fox } = onlyFox(9 * HOUR);
  w.time = 20;
  fox.last = 20;
  fox.plan = null;
  fox.act = "Resting";
  fox.cool = {};
  fox.recent = [];
  fox.known = [];
  fox.wonder = 80;
  fox.moodLift = 0;
  fox.moodLiftAt = 0;
  fox.here = "leafy";
  fox.x = places.leafy.at.x;
  fox.z = places.leafy.at.z;

  const go = applyAction(w, fox, { action: "wander", landmark: "orchard" });
  assert.equal(go.ok, true);
  assert.equal(planOf(fox)?.phase, "walk");
  let guard = 0;
  while (fox.landmark !== "orchard" && guard++ < 200) {
    w.time++;
    foxDecide(w, fox, 1);
  }
  assert.equal(fox.landmark, "orchard");
  assert.equal(fox.here, "leafy");
  assert.ok(fox.known.includes("orchard"));
  assert.ok(fox.known.length === 1);
  assert.ok(fox.wonder > 80);
  assert.ok(fox.moodLift > 0);
  assert.ok(w.events.some((e) => e.text.includes(fox.name + " came across The old orchard.")));

  // at a landmark only inspect, think, wait and say are allowed
  fox.cool = {};
  fox.recent = [];
  const use = applyAction(w, fox, { action: "use_place" });
  assert.equal(use.ok, false);
  assert.match(use.ok ? "" : use.reason, /You are out at The old orchard\. Go back to Bamboo Bend/);
  const watch = applyAction(w, fox, { action: "watch" });
  assert.equal(watch.ok, false);
  const wander = applyAction(w, fox, { action: "wander" });
  assert.equal(wander.ok, false);
  assert.match(wander.ok ? "" : wander.reason, /nowhere further to wander/);
  assert.equal(applyAction(w, fox, { action: "inspect" }).ok, true);
  fox.plan = null;
  fox.act = "Resting";
  assert.equal(applyAction(w, fox, { action: "think" }).ok, true);
  fox.plan = null;
  assert.equal(applyAction(w, fox, { action: "wait", minutes: 3 }).ok, true);
  fox.plan = null;
  assert.equal(applyAction(w, fox, { action: "go_to", place: "leafy" }).ok, true);
  fox.plan = null;
  fox.path = [];

  // tide coming back over the rock pools walks the fox back up to Turtle Cove
  let t = 0;
  while (tide(t, w.seed).pools) t++;
  w.origin = t - w.time;
  fox.landmark = "pools";
  fox.here = "cove";
  fox.x = offTrack.pools.at.x;
  fox.z = offTrack.pools.at.z;
  fox.cool = {};
  fox.recent = [];
  foxDecide(w, fox, 1);
  assert.equal(fox.landmark, "");
  assert.equal(fox.here, "cove");
  assert.equal(planOf(fox)?.action, "go_to");
  assert.ok(w.events.at(-1)!.text.includes("sea came back over the rock pools"));
});

test("no circles: three of the same action in the last six draws a refusal", () => {
  const { w, fox } = onlyFox(12 * HOUR);
  w.time = 100;
  fox.last = 100;
  fox.plan = null;
  fox.landmark = "";
  fox.here = "hollow";
  fox.act = "Resting";
  fox.cool = {};
  fox.recent = [];
  fox.cool = {};
  for (let i = 0; i < 3; i++) {
    const r = applyAction(w, fox, { action: "go_to", place: "leafy" });
    assert.equal(r.ok, true);
    fox.plan = null;
    fox.path = [];
    fox.here = "hollow";
    fox.landmark = "";
  }
  const fourth = applyAction(w, fox, { action: "go_to", place: "leafy" });
  assert.equal(fourth.ok, false);
  assert.match(fourth.ok ? "" : fourth.reason, /three times just lately\. Try something else/);
  assert.ok(w.events.at(-1)!.text.includes("set off for Bamboo Bend again and stopped"));
  assert.equal(fox.lastResult, "refused");

  // tending the home (arrange, decorate, rummage together) also counts three
  fox.recent = [];
  fox.known = [];
  fox.here = "hollow";
  fox.plan = null;
  assert.equal(applyAction(w, fox, { action: "arrange" }).ok, true);
  assert.equal(applyAction(w, fox, { action: "decorate" }).ok, true);
  assert.equal(applyAction(w, fox, { action: "rummage" }).ok, true);
  const tend = applyAction(w, fox, { action: "arrange" });
  assert.equal(tend.ok, false);
  assert.match(tend.ok ? "" : tend.reason, /tended the home three times just lately/);

  // browsing only works at the old computer at Salt Lick Cafe, making only at Falls Shed
  fox.recent = [];
  fox.here = "leafy";
  const browse = applyAction(w, fox, { action: "browse" });
  assert.equal(browse.ok, false);
  assert.match(browse.ok ? "" : browse.reason, /old computer is at Salt Lick Cafe/);
  const make = applyAction(w, fox, { action: "make" });
  assert.equal(make.ok, false);
  assert.match(make.ok ? "" : make.reason, /workbench is at Falls Shed/);
  fox.here = "cafe";
  assert.equal(applyAction(w, fox, { action: "browse" }).ok, true);
  assert.equal(planOf(fox)?.action, "browse");
});

test("needs drift: walking drains Rest twice as fast, bad weather drains Comfort, sleep restores", () => {
  const { w, fox } = onlyFox(12 * HOUR);
  const fresh = (): Animal => {
    const c: Animal = JSON.parse(JSON.stringify(fox));
    return c;
  };
  w.weather = 0;
  const sit = fresh();
  sit.here = "hollow";
  sit.landmark = "";
  sit.plan = null;
  sit.act = "Resting";
  sit.path = [];
  sit.energy = 60;
  sit.comfort = 60;
  foxDrift(w, sit, 100);
  const sitLoss = 60 - sit.energy;

  const walk = fresh();
  walk.here = "hollow";
  walk.landmark = "";
  walk.plan = { action: "go_to", phase: "walk", place: "leafy", until: w.time + 999 };
  walk.act = "Exploring";
  walk.path = [p(0, 10)];
  walk.energy = 60;
  walk.comfort = 60;
  foxDrift(w, walk, 100);
  const walkLoss = 60 - walk.energy;
  assert.ok(Math.abs(walkLoss - 2 * sitLoss) < 1e-9, "walking drains Rest 2x");

  const clearOut = fresh();
  clearOut.here = "jetty";
  clearOut.plan = null;
  clearOut.act = "Resting";
  clearOut.path = [];
  clearOut.comfort = 60;
  w.weather = 0;
  foxDrift(w, clearOut, 100);
  const clearLoss = 60 - clearOut.comfort;

  const rainOut = fresh();
  rainOut.here = "jetty";
  rainOut.plan = null;
  rainOut.act = "Resting";
  rainOut.path = [];
  rainOut.comfort = 60;
  w.weather = 3;
  foxDrift(w, rainOut, 100);
  const rainLoss = 60 - rainOut.comfort;
  assert.ok(Math.abs(rainLoss - 2.5 * clearLoss) < 1e-9, "rain is 2.5x outside");

  const rainIn = fresh();
  rainIn.here = "hollow";
  rainIn.plan = null;
  rainIn.act = "Resting";
  rainIn.path = [];
  rainIn.comfort = 60;
  w.weather = 3;
  foxDrift(w, rainIn, 100);
  const coverLoss = 60 - rainIn.comfort;
  assert.ok(coverLoss < rainLoss / 6, "under cover Comfort drains far slower");

  w.weather = 5;
  const heatOut = fresh();
  heatOut.here = "jetty";
  heatOut.plan = null;
  heatOut.act = "Resting";
  heatOut.path = [];
  heatOut.comfort = 60;
  foxDrift(w, heatOut, 100);
  assert.ok(Math.abs(60 - heatOut.comfort - 3 * clearLoss) < 1e-9, "heat is 3x");

  w.weather = 0;
  const asleep = fresh();
  asleep.here = "hollow";
  asleep.landmark = "";
  asleep.act = "Sleeping";
  asleep.path = [];
  asleep.plan = { action: "sleep", phase: "do", place: "hollow", until: w.time + 50, window: 1 };
  asleep.energy = 10;
  asleep.food = 80;
  asleep.comfort = 40;
  asleep.social = 50;
  asleep.wonder = 50;
  foxDrift(w, asleep, 25);
  assert.ok(Math.abs(asleep.energy - 60) < 1e-9, "Rest restores 100% in two fox hours (50s)");
  assert.ok(asleep.comfort > 48, "Comfort recovers while asleep");
  assert.equal(asleep.social, 50);
  assert.equal(asleep.wonder, 50);
  assert.ok(asleep.food > 79 && asleep.food < 80, "Belly runs at a fifth while asleep");
});

test("save and load keep the fox mind mid-walk; old saves hydrate with defaults", () => {
  const { w, fox } = onlyFox(14 * HOUR);
  let guard = 0;
  while ((!fox.plan || fox.plan.phase !== "walk") && guard++ < 2000) tick(w);
  assert.equal(planOf(fox)?.phase, "walk");
  const store = new Store(":memory:");
  store.save(w);
  const restored = store.load("ignored", 0);
  const rfox = restored.animals[0];
  assert.equal(rfox.plan?.phase, "walk");
  assert.equal(rfox.plan?.action, fox.plan?.action);
  assert.deepEqual(snapshot(restored), snapshot(w));
  for (let i = 0; i < 400; i++) {
    tick(restored);
    tick(w);
  }
  assert.deepEqual(snapshot(restored), snapshot(w));
  store.db.close();

  // a save written before the mind layer hydrates deterministically
  const old: World = create("ecovara", 0);
  const raw = JSON.parse(JSON.stringify(old)) as Record<string, unknown>;
  for (const a of (raw.animals as Record<string, unknown>[])) {
    for (const k of [
      "social",
      "wonder",
      "comfort",
      "here",
      "landmark",
      "doing",
      "visited",
      "known",
      "plan",
      "cool",
      "recent",
      "moodLift",
      "moodLiftAt",
      "refusal",
      "refusalAt",
      "lastResult",
      "foundDay",
    ])
      delete a[k];
  }
  const h = hydrate(raw as unknown as World);
  for (const a of h.animals) {
    assert.equal(a.social, 80);
    assert.equal(a.wonder, 80);
    assert.equal(a.comfort, 80);
    assert.ok(placeIds.includes(a.here));
    assert.equal(a.landmark, "");
    assert.equal(a.plan, null);
    assert.deepEqual(a.cool, {});
    assert.ok(Array.isArray(a.recent));
    assert.equal(a.foundDay, -1);
  }
});

test("day count: 1..24 across each 4-hour season, resetting cleanly to Day 1 when season changes", () => {
  const origin = 0 * seasonDuration + 16 * HOUR; // made at 16:00 Summer Day 1
  const w = create("ecovara", origin);
  assert.equal(snapshot(w).day, 1);
  w.time = 7.9 * HOUR; // 23:54, same Day 1
  assert.equal(snapshot(w).day, 1);
  w.time = 8.1 * HOUR; // 00:06, Day 2
  assert.equal(snapshot(w).day, 2);
  w.time = 2 * day; // Day 3
  assert.equal(snapshot(w).day, 3);
  w.time = 23 * day; // Day 24 of Summer
  assert.equal(snapshot(w).day, 24);
  w.time = seasonDuration - origin + 6 * HOUR; // Morning 06:00 of Rainy Day 1
  assert.equal(snapshot(w).season, 1);
  assert.equal(snapshot(w).day, 1);
  assert.equal(snapshot(w).totalDay, 25);
});

test("status helpers: available, untilSix, needs in the snapshot", () => {
  const { w, fox } = onlyFox(8 * HOUR);
  w.time = 100;
  fox.last = 100;
  fox.here = "cove";
  fox.plan = null;
  fox.landmark = "";
  fox.cool = {};
  fox.recent = [];
  const av = available(w, fox) as Record<string, unknown>;
  assert.equal(av.use_place, "ready");
  assert.equal(av.inspect, "ready");
  assert.equal(av.watch, "ready");
  assert.deepEqual(av.landmarks, ["boat", ...(tide(w.origin + 100, w.seed).pools ? ["pools"] : [])]);
  // Clock is 8*HOUR + 100 = 300s (12:00 Midday); next 06:00 is +450s -> 550
  assert.equal(untilSix(w), 550);
  const snap = snapshot(w);
  const vf = snap.animals[0];
  assert.deepEqual(Object.keys(vf.needs), ["Belly", "Rest", "Social", "Curiosity", "Comfort"]);
  assert.equal(typeof vf.mood, "number");
  assert.equal(typeof vf.moodWord, "string");
  assert.equal(typeof vf.energyWord, "string");
  assert.equal(vf.here, "cove");
  assert.ok(snap.moon.name && snap.tide.direction && snap.part);
  assert.equal(snap.sleepLeft, 0);
  void year;
});

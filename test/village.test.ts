import test from "node:test";
import assert from "node:assert/strict";
import { create, tick, population, snapshot, hydrate, type World } from "../world/sim";
import { allowed, p, route, dist } from "../world/land";
import { day } from "../world/species";
import {
  villagePlaces,
  villagePlaceIds,
  villageEnvTick,
  buildingById,
} from "../world/village";
import { applyHumanAction, humanMood, humanPopulation, type Human } from "../world/human";
import { Store } from "../storage";

const hPlan = (h: Human) => h.plan;
const hCarry = (h: Human) => h.carrying;

function steps(w: World, n: number) {
  while (n-- > 0) tick(w);
}

test("village places and resource nodes sit on walkable land connected to the jungle", () => {
  const w = create("ecovara", 9 * 3600);
  assert.equal(villagePlaceIds.length, 6);
  for (const id of villagePlaceIds) {
    const vp = villagePlaces[id];
    assert.ok(allowed(vp.at, "land"), id + " is on walkable land");
    assert.ok(
      route(p(46, 25), vp.at, "land").length > 0,
      id + " connects from Salt Lick Cafe",
    );
    assert.ok(
      route(p(0, 10), vp.at, "land").length > 0,
      id + " connects from Sunleaf Hollow",
    );
  }
  assert.ok(w.village.nodes.length >= 20);
  for (const node of w.village.nodes) {
    assert.ok(allowed(node.at, "land"), node.id + " sits on walkable land");
    assert.ok(node.amount > 0 && node.amount <= node.max);
  }
});

test("humans: founding villagers, deterministic actions, explicit refusals and mood knocks", () => {
  const w = create("ecovara", 10 * 3600);
  assert.equal(w.humans.length, 8);
  const ids = new Set([
    ...w.animals.map((a) => a.id),
    ...w.humans.map((h) => h.id),
  ]);
  assert.equal(ids.size, w.animals.length + w.humans.length, "unique entity IDs");

  const builder = w.humans.find((h) => h.role === "builder")!;
  builder.plan = null;
  builder.path = [];
  builder.carrying = null;
  builder.cool = {};
  builder.recent = [];
  builder.moodLift = 0;
  builder.moodLiftAt = 0;
  builder.food = 80;
  builder.energy = 80;
  builder.social = 80;
  builder.wonder = 80;
  builder.comfort = 80;

  // Store with empty hands -> explicit refusal + mood knock + diary line
  const beforeMood = humanMood(w, builder);
  const emptyStore = applyHumanAction(w, builder, { action: "store" });
  assert.equal(emptyStore.ok, false);
  assert.match(emptyStore.ok ? "" : emptyStore.reason, /Nothing in hand/);
  assert.ok(humanMood(w, builder) < beforeMood - 0.3);
  assert.equal(builder.lastResult, "refused");

  // Valid gather -> starts walking/chopping
  const gather = applyHumanAction(w, builder, { action: "gather", kind: "wood" });
  assert.equal(gather.ok, true);
  assert.equal(hPlan(builder)?.action, "gather");

  // Mid-task conflict refused
  const busy = applyHumanAction(w, builder, { action: "socialize" });
  assert.equal(busy.ok, false);
  assert.match(busy.ok ? "" : busy.reason, /middle of something/);

  // Say works anytime
  const said = applyHumanAction(w, builder, { action: "say", text: "Timber looks dry today." });
  assert.equal(said.ok, true);
  assert.ok(w.events.at(-1)!.text.includes('said "Timber looks dry today."'));
});

test("village economy: gathering, storing, building West Edge Hut and regrowth", () => {
  const w = create("ecovara", 10 * 3600);
  const woodcutter = w.humans.find((h) => h.role === "woodcutter")!;
  woodcutter.plan = null;
  woodcutter.path = [];
  woodcutter.carrying = null;
  woodcutter.cool = {};
  woodcutter.recent = [];

  const startWood = w.village.stock.wood;
  const r = applyHumanAction(w, woodcutter, { action: "gather", kind: "wood" });
  assert.equal(r.ok, true);
  let guard = 0;
  while (!hCarry(woodcutter) && guard++ < 400) tick(w);
  assert.equal(hCarry(woodcutter)?.kind, "wood");

  while (hCarry(woodcutter) && guard++ < 800) tick(w);
  assert.ok(w.village.stock.wood > startWood, "gathered wood reached Timber Yard");

  // Builder completes hut-4 (West Edge Hut) across build cycles
  const dev = w.humans.find((h) => h.role === "builder")!;
  const hut4 = buildingById(w.village, "hut-4")!;
  assert.equal(hut4.built, false);
  w.village.stock.wood = 40;
  w.village.stock.stone = 25;
  for (let pass = 0; pass < 4 && !hut4.built; pass++) {
    dev.plan = null;
    dev.path = [];
    dev.carrying = null;
    dev.cool = {};
    dev.recent = [];
    dev.food = 90;
    dev.water = 90;
    dev.energy = 90;
    const b = applyHumanAction(w, dev, { action: "build", buildingId: "hut-4" });
    assert.equal(b.ok, true);
    let stepGuard = 0;
    while (dev.plan && stepGuard++ < 350) tick(w);
  }
  assert.equal(hut4.built, true, "West Edge Hut finished building");
  assert.equal(hut4.progress, 100);

  // Depleted resource nodes regrow over time
  const node = w.village.nodes[0];
  node.amount = 0;
  node.regrowAt = w.time + 1;
  villageEnvTick(w.village, 0, 0, w.time + 10);
  assert.equal(node.amount, 1);
});

test("human-wildlife interaction: boar raids gardens and watchers ward off tigers", () => {
  const w = create("ecovara", 15 * 3600);
  const watcher = w.humans.find((h) => h.role === "watcher")!;
  const tiger = w.animals.find((a) => a.kind === "Tiger")!;
  w.animals = [tiger];
  w.humans = [watcher];

  // Place tiger near unguarded watcher
  Object.assign(watcher, {
    x: 68,
    z: 31,
    path: [],
    plan: null,
    act: "Resting",
    health: 95,
    bold: 0.9,
    next: w.time + 1,
    until: w.time,
  });
  Object.assign(tiger, {
    x: 63,
    z: 31,
    food: 25,
    path: [],
    act: "Patrolling",
    next: w.time + 50,
    until: w.time + 50,
  });
  tick(w);
  assert.equal(watcher.act, "Defending");
  assert.ok(tiger.alarm > w.time);
  assert.ok(tiger.avoid);

  // Unguarded boar raiding Edge Gardens
  const w2 = create("ecovara", 15 * 3600);
  const boar = w2.animals.find((a) => a.kind === "Boar")!;
  w2.humans = [];
  w2.animals = [boar];
  w2.food = [];
  w2.village.lastGuard = -99999;
  const foodBefore = w2.village.stock.food;
  Object.assign(boar, {
    x: villagePlaces.garden.at.x - 2,
    z: villagePlaces.garden.at.z,
    food: 20,
    water: 90,
    energy: 90,
    path: [],
    act: "Watching",
    next: w2.time + 1,
    until: w2.time,
  });
  let g = 0;
  while (w2.village.stock.food === foodBefore && g++ < 150) tick(w2);
  assert.ok(w2.village.stock.food < foodBefore, "hungry boar raided Edge Gardens");
  assert.ok(w2.events.some((e) => e.text.includes("Raided Edge Gardens")));
});

test("save/restore determinism, v1->v2 migration, and multi-year village demography", () => {
  const w = create("ecovara", 12 * 3600);
  steps(w, 250);
  const store = new Store(":memory:");
  store.save(w);
  const restored = store.load("ignored", 0);
  assert.deepEqual(snapshot(restored), snapshot(w));
  steps(restored, 150);
  steps(w, 150);
  assert.deepEqual(snapshot(restored), snapshot(w));

  // Verify legacy v1 save without village/humans hydrates cleanly
  const legacy = JSON.parse(JSON.stringify(create("ecovara", 0))) as Record<string, unknown>;
  legacy.version = 1;
  delete legacy.village;
  delete legacy.humans;
  const migrated = hydrate(legacy as unknown as World);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.village.name, "Timberedge");
  assert.equal(migrated.humans.length, 8);
  const ids = new Set([
    ...migrated.animals.map((a) => a.id),
    ...migrated.humans.map((h) => h.id),
  ]);
  assert.equal(ids.size, migrated.animals.length + migrated.humans.length);

  // Save migrated v1->v2 in SQLite and reload
  store.db.prepare("INSERT OR REPLACE INTO state VALUES(1,?)").run(JSON.stringify(legacy));
  const loadedLegacy = store.load("ecovara", 0);
  assert.equal(loadedLegacy.version, 2);
  assert.equal(loadedLegacy.humans.length, 8);
  store.db.close();

  // Multi-year human demography keeps population bounded and healthy
  const longWorld = create("ecovara", 0);
  for (let i = 0; i < 1000; i++) {
    longWorld.time += day;
    population(longWorld);
    longWorld.events = [];
    const live = longWorld.humans.filter((h) => h.dead === undefined);
    assert.ok(live.length >= 4 && live.length <= 16, `day ${i}: ${live.length} humans`);
  }
  void dist;
  void humanPopulation;
});

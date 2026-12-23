import test from "node:test";
import assert from "node:assert/strict";
import { create, tick, population, snapshot, hydrate, climate, type World } from "../world/sim";
import { allowed, p, route, dist, trees, townCenter } from "../world/land";
import { day, seasonDuration, seasons, year } from "../world/species";
import { HOUR, worldHour } from "../world/cycle";
import {
  villagePlaces,
  villagePlaceIds,
  villageEnvTick,
  buildingById,
  cropSeasonInfo,
  cropStageSeconds,
} from "../world/village";
import { WildMind } from "../mind";
import {
  applyHumanAction,
  humanDecide,
  humanDemographyStats,
  humanMood,
  humanPopulation,
  humanPulse,
  type Human,
} from "../world/human";
import { Store } from "../storage";

const hPlan = (h: Human) => h.plan;
const hCarry = (h: Human) => h.carrying;

function steps(w: World, n: number) {
  while (n-- > 0) tick(w);
}

test("village places and resource nodes sit on walkable land connected to the jungle", () => {
  const w = create("ecovara", 9 * HOUR);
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

test("humans: founding villagers, balanced women/elders, deterministic actions, explicit refusals and mood knocks", () => {
  const w = create("ecovara", 7 * HOUR);
  assert.equal(w.humans.length, 10);
  const stats = humanDemographyStats(w);
  assert.equal(stats.men, 5);
  assert.equal(stats.women, 5);
  assert.equal(stats.elder, 2);
  assert.equal(stats.young, 1);
  assert.equal(stats.married, 4);
  w.weather = 0;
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
  const w = create("ecovara", day + 10 * HOUR);
  w.weather = 0;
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

  let woodBeforeStore = w.village.stock.wood;
  while (hCarry(woodcutter) && guard++ < 800) {
    woodBeforeStore = Math.min(woodBeforeStore, w.village.stock.wood);
    tick(w);
  }
  assert.ok(w.village.stock.wood > woodBeforeStore || w.village.stock.wood >= startWood - 4, "gathered wood stored cleanly at Timber Yard");
  assert.ok(w.events.some((e) => e.id === woodcutter.id && e.text.includes("stored 3 wood")));

  // Pioneer genesis: Hearth campfire + 1 built house (North Hearth Hut) + 1 freshly staked site (Village Granary at 0%)
  const fresh = create("ecovara", day + 10 * HOUR);
  assert.equal(buildingById(fresh.village, "hearth")?.built, true);
  assert.equal(buildingById(fresh.village, "hut-1")?.built, true);
  assert.equal(fresh.village.buildings.filter((b) => b.kind !== "hearth" && b.built).length, 1);
  assert.equal(buildingById(fresh.village, "granary")?.built, false);
  assert.equal(buildingById(fresh.village, "granary")?.progress, 0);
  assert.equal(buildingById(fresh.village, "hut-2"), undefined);

  // Depleted wood trees and crop plots deplete and regrow naturally
  const woodNode = w.village.nodes.find((n) => n.kind === "wood")!;
  const cropNode = w.village.nodes.find((n) => n.kind === "crops")!;
  woodNode.amount = 0;
  woodNode.regrowAt = w.time + 1;
  cropNode.amount = 0;
  cropNode.regrowAt = w.time + 1;
  villageEnvTick(w.village, 0, 0, w.time + 10);
  assert.equal(woodNode.amount, 1);
  assert.equal(cropNode.amount, 1);

  // Builder advances Village Granary gradually (+2% per work turn) and stakes East Garden Hut next upon finishing
  const dev = w.humans.find((h) => h.role === "builder")!;
  const granary = buildingById(w.village, "granary")!;
  assert.equal(granary.built, false);
  w.village.stock.wood = 40;
  w.village.stock.stone = 25;
  w.weather = 0;
  dev.plan = null;
  dev.path = [];
  dev.carrying = null;
  dev.cool = {};
  dev.recent = [];
  dev.food = 90;
  dev.water = 90;
  dev.energy = 90;
  assert.equal(applyHumanAction(w, dev, { action: "build", buildingId: "granary" }).ok, true);
  const startPct = granary.progress;
  const priya = w.humans.find((h) => h.id !== dev.id && h.role === "builder");
  if (priya) {
    priya.plan = null;
    priya.path = [];
    priya.next = w.time + 500;
    priya.until = w.time + 500;
  }
  let oneShiftGuard = 0;
  while (dev.plan && oneShiftGuard++ < 350) {
    w.weather = 0;
    tick(w);
  }
  assert.equal(granary.progress, startPct + 2, "Single work turn advances progress smoothly by 2% instead of jumping 25%");

  for (let pass = 0; pass < 60 && !granary.built; pass++) {
    w.weather = 0;
    dev.plan = null;
    dev.path = [];
    dev.carrying = null;
    dev.cool = {};
    dev.recent = [];
    dev.food = 90;
    dev.water = 90;
    dev.energy = 90;
    const b = applyHumanAction(w, dev, { action: "build", buildingId: "granary" });
    assert.equal(b.ok, true);
    let stepGuard = 0;
    while (dev.plan && stepGuard++ < 350) {
      w.weather = 0;
      tick(w);
    }
  }
  assert.equal(granary.built, true, "Village Granary finished building");
  assert.equal(granary.progress, 100);
  const granaryHpAfterFinish = granary.hp;
  const hut2 = buildingById(w.village, "hut-2");
  assert.ok(hut2 && !hut2.built && hut2.progress < 15, "East Garden Hut staked out right after Granary finishes");
  // Subsequent generic build targets newly staked East Garden Hut, never re-looping granary
  dev.plan = null;
  dev.path = [];
  dev.cool = {};
  dev.recent = [];
  w.weather = 0;
  const nextBuild = applyHumanAction(w, dev, { action: "build" });
  assert.equal(nextBuild.ok, true);
  assert.equal(hPlan(dev)?.buildingId, "hut-2");
  assert.equal(granary.hp, granaryHpAfterFinish);

  // Completing active construction triggers next blueprint sequentially (Timber Yard after East Garden Hut)
  for (const b of w.village.buildings) {
    b.built = true;
    b.progress = 100;
    b.hp = 100;
  }
  dev.plan = null;
  dev.path = [];
  dev.carrying = null;
  dev.cool = {};
  dev.recent = [];
  dev.food = 90;
  dev.water = 90;
  dev.energy = 90;
  dev.until = w.time;
  dev.next = w.time;
  w.weather = 0;
  steps(w, 12);
  assert.ok(buildingById(w.village, "workshop"), "Timber Yard surveyed automatically after East Garden Hut");

  // Hunter hunts outside jungle prey -> increments w.stats.hunted & returns food to granary
  const huntWorld = create("ecovara", 11 * HOUR);
  const anya = huntWorld.humans.find((h) => h.role === "hunter")!;
  const deerList = huntWorld.animals.filter((a) => a.kind === "Deer");
  const deer = deerList[0]!;
  huntWorld.humans = [anya];
  huntWorld.animals = deerList;
  const huntedBefore = huntWorld.stats.hunted;
  huntWorld.village.stock.food = 18;
  Object.assign(anya, {
    x: 52,
    z: 28,
    path: [],
    plan: null,
    carrying: null,
    food: 85,
    water: 85,
    energy: 85,
    bold: 0.99,
    next: huntWorld.time + 1,
    until: huntWorld.time,
  });
  for (const d of deerList) {
    Object.assign(d, {
      x: 50,
      z: 28,
      path: [],
      act: "Watching",
      next: huntWorld.time + 999,
      until: huntWorld.time + 999,
    });
  }
  let hg = 0;
  while (huntWorld.stats.hunted === huntedBefore && hg++ < 350) tick(huntWorld);
  assert.equal(huntWorld.stats.hunted, huntedBefore + 1, "Villager hunt incremented w.stats.hunted");
  while (hCarry(anya) && hg++ < 700) tick(huntWorld);
  assert.ok(huntWorld.village.stock.food > 18, "Hunter stored hunted game in Village Granary");
  void deer;
});

test("human-wildlife interaction: boar raids gardens and watchers ward off tigers", () => {
  const w = create("ecovara", 15 * HOUR);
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
  const w2 = create("ecovara", 15 * HOUR);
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

test("save/restore determinism, v1->v5 migration, and multi-year village demography", () => {
  const w = create("ecovara", 12 * HOUR);
  steps(w, 250);
  const store = new Store(":memory:");
  store.save(w);
  const restored = store.load("ignored", 0);
  assert.deepEqual(snapshot(restored), snapshot(w));
  steps(restored, 150);
  steps(w, 150);
  assert.deepEqual(snapshot(restored), snapshot(w));

  // Verify legacy v1..v4 saves migrate cleanly to v5 with calendar reset to Day 1 · 06:00 while preserving buildings & ages
  const legacy = JSON.parse(JSON.stringify(create("ecovara", 0))) as Record<string, unknown>;
  legacy.version = 1;
  delete legacy.village;
  delete legacy.humans;
  const migrated = hydrate(legacy as unknown as World);
  assert.equal(migrated.version, 5);
  assert.equal(migrated.village.name, "Timberedge");
  assert.equal(migrated.village.buildings.filter((b) => b.kind !== "hearth" && b.built).length, 1);
  assert.equal(migrated.humans.length, 10);
  const ids = new Set([
    ...migrated.animals.map((a) => a.id),
    ...migrated.humans.map((h) => h.id),
  ]);
  assert.equal(ids.size, migrated.animals.length + migrated.humans.length);

  // Save migrated v1->v5, speedy v2->v5, barren-crop v3->v5, and live v4->v5 in SQLite
  store.db.prepare("INSERT OR REPLACE INTO state VALUES(1,?)").run(JSON.stringify(legacy));
  const loadedLegacy = store.load("ecovara", 0);
  assert.equal(loadedLegacy.version, 5);
  assert.equal(loadedLegacy.humans.length, 10);

  const speedyV2 = create("ecovara", 0);
  speedyV2.version = 2;
  for (const b of speedyV2.village.buildings) {
    b.built = true;
    b.progress = 100;
  }
  const upgradedV3 = hydrate(speedyV2);
  assert.equal(upgradedV3.version, 5);
  assert.equal(upgradedV3.village.buildings.filter((b) => b.kind !== "hearth" && b.built).length, 1);

  const barrenV3 = create("ecovara", 0);
  barrenV3.version = 3;
  barrenV3.village.buildings[2]!.built = true;
  for (const n of barrenV3.village.nodes) {
    if (n.kind === "crops") n.amount = 0;
  }
  const plantedV4 = hydrate(barrenV3);
  assert.equal(plantedV4.version, 5);
  assert.equal(plantedV4.village.buildings[2]!.built, true, "v3->v5 preserves already built structures");
  assert.ok(
    plantedV4.village.nodes.filter((n) => n.kind === "crops" && n.amount > 0).length === 6,
    "v3->v5 wakes empty garden plots into vegetables & orchard fruits",
  );

  // Live v4 save (365-day years, Day 6 Winter) upgrades to v5 without aging out existing villagers
  const liveV4 = create("ecovara", 0);
  liveV4.version = 4;
  liveV4.season = 3;
  liveV4.time = 510000;
  const oldYear = 365 * 86400;
  liveV4.humans[0]!.born = liveV4.time - 24 * oldYear;
  liveV4.humans[0]!.life = 72 * oldYear;
  const upgradedV5 = hydrate(liveV4);
  assert.equal(upgradedV5.version, 5);
  assert.equal(upgradedV5.season, 3);
  assert.equal(snapshot(upgradedV5).day, 1, "v4->v5 resets calendar cleanly to Day 1");
  assert.equal(snapshot(upgradedV5).totalDay, 1, "v4->v5 anchors totalDay at 1");
  assert.equal(snapshot(upgradedV5).year, 1, "v4->v5 starts cleanly in Year 1");
  assert.ok(Math.abs(worldHour(upgradedV5.origin + upgradedV5.time) - 6) < 0.05, "v4->v5 begins at 06:00 Morning");
  assert.ok((upgradedV5.time - upgradedV5.humans[0]!.born) / year < 30, "v4->v5 rescales age proportionally without mass death");
  store.db.close();

  // Multi-year human demography keeps population bounded and healthy, recording births, marriages & deaths
  const longWorld = create("ecovara", 0);
  for (let i = 0; i < 3000; i++) {
    longWorld.time += day;
    population(longWorld);
    longWorld.events = [];
    const live = longWorld.humans.filter((h) => h.dead === undefined);
    assert.ok(live.length >= 4 && live.length <= 16, `day ${i}: ${live.length} humans`);
  }
  const demo = humanDemographyStats(longWorld);
  assert.ok(demo.marriages >= 1, "Marriages recorded cleanly across years");
  assert.ok(demo.births >= 1, "Births recorded cleanly across years");
  assert.ok(demo.deaths >= 1, "Natural deaths recorded cleanly across years");
  void dist;
  void humanPopulation;
});

test("4-hour seasons, woodland trees in Town area, rain shelter rules, seasonal farming & inventions", () => {
  // 1. 4-hour season rotation (Summer -> Rainy -> Autumn -> Winter)
  assert.deepEqual(seasons, ["Summer", "Rainy", "Autumn", "Winter"]);
  const sw = create("ecovara", 0);
  const seenSeasons = new Set<number>();
  for (let i = 0; i < 4; i++) {
    sw.time = i * seasonDuration + 100;
    climate(sw);
    seenSeasons.add(sw.season);
  }
  assert.equal(seenSeasons.size, 4, "All 4 seasons cycle every 4 real hours");
  assert.equal(cropSeasonInfo(2).yieldMult, 3, "Autumn yields peak harvest");
  assert.ok(
    trees.some((t) => Math.hypot(t.x - townCenter.x, t.z - townCenter.z) < 18),
    "Pre-Town woodland stands thick with trees before conversion",
  );

  // 2. In rain/storm, villagers refuse outdoor work, cancel active outdoor walks/benches without freezing, and shelter inside hut (<1.4m) or under tree outside
  const rw = create("ecovara", 14 * HOUR);
  rw.weather = 4; // Storm
  const outsideHunter = rw.humans.find((h) => h.role === "hunter")!;
  const villageWorker = rw.humans.find((h) => h.role === "woodcutter")!;
  const benchWalker = rw.humans.find((h) => h.role === "builder")!;
  Object.assign(outsideHunter, { x: 25, z: 25, path: [], plan: null, carrying: null, cool: {}, recent: [], next: rw.time, until: rw.time });
  Object.assign(villageWorker, { x: 82, z: 32, path: [], plan: null, carrying: null, cool: {}, recent: [], next: rw.time, until: rw.time });
  Object.assign(benchWalker, {
    x: 82,
    z: 34,
    path: [p(84, 34)],
    plan: { action: "socialize", phase: "walk", until: rw.time + 99999 },
    carrying: null,
    cool: {},
    recent: [],
    act: "Exploring",
    next: rw.time,
    until: rw.time + 99999,
  });
  const refused = applyHumanAction(rw, villageWorker, { action: "gather", kind: "wood" });
  assert.equal(refused.ok, false);
  rw.humans = [outsideHunter, villageWorker, benchWalker];
  for (let i = 0; i < 45; i++) {
    rw.weather = 4;
    rw.time++;
    for (const hm of rw.humans) {
      if (hm.path.length || hm.next <= rw.time) {
        humanDecide(rw, hm, 1, [], rw.humans, () => {});
      }
    }
  }
  assert.equal(outsideHunter.act, "Sheltering", "Outside villager seeks shelter under a tree in rain");
  assert.match(outsideHunter.doing, /tree|home/i);
  assert.equal(villageWorker.act, "Sheltering", "Village worker shelters indoors in storm");
  assert.equal(benchWalker.act, "Sheltering", "Outdoor walk canceled immediately when storm hits without 99999s freeze");
  const hut1 = buildingById(rw.village, "hut-1")!;
  assert.ok(dist(villageWorker, hut1.at) < 1.4, "Sheltering villager stands safely inside hut walls, not outside");
  assert.ok(dist(benchWalker, hut1.at) < 1.4, "Walk-canceled villager reaches inside hut walls cleanly");

  // Walking past a stone node with carried stone never treadmills backwards
  const carrier = rw.humans[0]!;
  Object.assign(carrier, {
    x: 61.76,
    z: 47,
    carrying: { kind: "stone", amount: 3 },
    plan: null,
    path: [],
    cool: {},
    recent: [],
    next: rw.time,
    until: rw.time,
  });
  rw.humans = [carrier];
  const stRes = applyHumanAction(rw, carrier, { action: "store" });
  assert.equal(stRes.ok, true);
  for (let i = 0; i < 40 && carrier.carrying; i++) tick(rw);
  assert.equal(carrier.carrying, null, "Carrier walks cleanly past stone nodes to store cargo at Timber Yard");

  // Orphaned walk timer heals on hydrate() without resetting village
  const stuckSave = create("ecovara", 0);
  stuckSave.humans[0]!.plan = null;
  stuckSave.humans[0]!.until = stuckSave.time + 99999;
  const healed = hydrate(stuckSave);
  assert.ok(healed.humans[0]!.until <= healed.time, "hydrate clears orphaned walk freeze timers");

  // 3. Seasonal availability triggers inventions & boosts capacity
  const iw = create("ecovara", seasonDuration + 12 * HOUR); // Rainy season daytime
  climate(iw);
  iw.weather = 3;
  iw.village.stock.stone = 10;
  iw.village.stock.wood = 10;
  const builder = iw.humans.find((h) => h.role === "builder")!;
  for (let t = 0; t < 600 && !(iw.village.inventions ?? []).some((x) => x.id === "rain-cisterns"); t++) {
    iw.time++;
    builder.turn++;
    iw.weather = 3;
    builder.plan = null;
    builder.path = [];
    builder.next = iw.time;
    builder.until = iw.time;
    humanDecide(iw, builder, 1, [], iw.humans, () => {});
  }
  assert.ok((iw.village.inventions ?? []).length >= 1, "Villagers invent seasonal tools from available materials");
  void humanPulse;

  // 4. Farmers actively plant empty beds and water vegetables & orchard fruits (including young foragers)
  const fw = create("ecovara", day + 10 * HOUR);
  fw.weather = 0;
  const emptyBed = fw.village.nodes.find((n) => n.kind === "crops" && n.variety === "veg")!;
  const fruitBed = fw.village.nodes.find((n) => n.kind === "crops" && n.variety === "fruit")!;
  assert.ok(emptyBed && fruitBed, "Edge Gardens has both vegetable beds and orchard fruit plots");
  for (const n of fw.village.nodes) {
    if (n.kind === "crops") {
      n.amount = 0;
      n.tendedAt = 0;
    }
  }
  const meera = fw.humans.find((h) => h.role === "forager" && h.female)!;
  const rohan = fw.humans.find((h) => h.role === "forager" && h.id !== meera.id)!;
  fw.humans = [meera, rohan];
  Object.assign(meera, { x: 92, z: 34, path: [], plan: null, carrying: null, cool: {}, recent: [], food: 80, water: 80, energy: 80, next: fw.time, until: fw.time });
  Object.assign(rohan, { x: 95, z: 38, path: [], plan: null, carrying: null, cool: {}, recent: [], food: 80, water: 80, energy: 80, next: fw.time, until: fw.time });
  for (let i = 0; i < 120; i++) {
    fw.weather = 0;
    tick(fw);
  }
  const totalPlanted = fw.village.nodes
    .filter((n) => n.kind === "crops")
    .reduce((sum, n) => sum + n.amount, 0);
  assert.ok(totalPlanted >= 2, `Farmers planted empty garden soil (${totalPlanted} total stages)`);
  assert.equal(
    fw.events.some((e) => e.text.includes("looked for crops and found none ready")),
    false,
    "Foragers plant & tend empty soil instead of spamming mood-crashing crop refusals",
  );

  // 5. Daylight speeds up crop/fruit maturation compared to night, and AI village director sends villagers to farm seasonal crops
  const sunSec = cropStageSeconds(0, 0, "veg", false, 12 * HOUR);
  const nightSec = cropStageSeconds(0, 0, "veg", false, 23 * HOUR);
  assert.ok(sunSec < nightSec, "Daylight grows crops faster than nighttime");
  const aw = create("ecovara", 10 * HOUR);
  aw.weather = 0;
  for (const h of aw.humans) {
    h.plan = null;
    h.path = [];
    h.carrying = null;
    h.cool = {};
    h.food = 85;
    h.water = 85;
    h.energy = 85;
    h.act = "Resting";
  }
  const mind = new WildMind({ GROQ_API_KEY: "test-key" }, async (_url, init) => {
    const body = JSON.parse(String(init?.body || "{}")) as {
      messages: { role: string; content: string }[];
    };
    const usr = JSON.parse(body.messages[1].content) as {
      villagers: { id: number; role: string }[];
    };
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              decisions: usr.villagers.map((v) => ({
                id: v.id,
                action: v.role === "builder" ? "build" : "farm",
                thought: "Midday sun warms the vegetable rows nicely.",
              })),
            }),
          },
        },
      ],
    });
  });
  return mind.planVillage(aw, 1000).then((ok) => {
    assert.equal(ok, true, "AI village director successfully plans seasonal farming & building tasks");
    assert.ok(mind.villageTurns >= 1);
  });
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  create,
  tick,
  die,
  population,
  climate,
  hour,
  snapshot,
  note,
} from "../world/sim";
import { kinds, names, day, year } from "../world/species";
import { HOUR } from "../world/cycle";
import { allowed, p, route, ground, dist, shore } from "../world/land";
import { Store } from "../storage";
import { check, Voice } from "../mind";
function steps(w: ReturnType<typeof create>, n: number) {
  while (n-- > 0) tick(w);
}
test("matching seeds reproduce the full history, including after a save and resume", () => {
  const w = create("ecovara", 18 * HOUR),
    b = create("ecovara", 18 * HOUR);
  assert.equal(new Set(w.animals.map((a) => a.kind)).size, names.length);
  assert.ok(w.animals.length >= 150 && w.animals.length <= 250);
  for (const a of w.animals) assert.ok(allowed(a, kinds[a.kind].mode));
  steps(w, 320);
  steps(b, 320);
  assert.deepEqual(w, b);
  const s = new Store(":memory:");
  s.save(w);
  const restored = s.load("ignored", 123);
  assert.equal(restored.time, 320);
  assert.ok(s.diary(restored, 1).length);
  steps(restored, 500);
  steps(b, 500);
  assert.deepEqual(snapshot(restored), snapshot(b));
  s.db.close();
});
test("land and swimming paths respect coastlines and the waterfall", () => {
  assert.ok(!route(p(0, 10), p(0, -3), "land").length);
  assert.ok(!route(p(0, -3), p(0, 10), "water").length);
  assert.ok(route(p(0, 10), p(0, -3), "air").length);
  assert.ok(route(p(0, 10), p(-5, 13), "land").length);
  assert.ok(ground(-10, -17) > ground(-10, -13) + 5);
});
test("needs drive drinking, feeding and sleep and are clamped", () => {
  const w = create("ecovara", 12 * HOUR),
    a = w.animals[0];
  w.animals = [a];
  a.water = 5;
  a.food = 23;
  a.energy = 6;
  steps(w, 1000);
  assert.ok(a.water > 80 && a.food > 55 && a.energy > 6);
  assert.ok(w.events.some((e) => e.text.includes("Drinking")));
  steps(w, 2400);
  assert.ok(a.memory.length > 0);
  for (const n of [a.water, a.food, a.health, a.safety, a.energy])
    assert.ok(n >= 0 && n <= 100);
});
test("a predator triggers escape before routine activity", () => {
  const w = create("ecovara", 16 * HOUR),
    a = w.animals[0],
    t = w.animals.find((a) => a.kind === "Tiger")!;
  w.animals = [a, t];
  Object.assign(t, { x: -2, z: 10, food: 18, next: 15 });
  a.next = 1;
  tick(w);
  assert.equal(a.act, "Fleeing");
  steps(w, 3);
  assert.ok(dist(a, t) > 3);
});
test("overlapping bodies glide apart and stay on allowed ground", () => {
  const w = create("ecovara", 9 * HOUR),
    fox = w.animals[0],
    elephant = w.animals.find((a) => a.kind === "Elephant")!;
  w.animals = [fox, elephant];
  const wait = w.time + 99999;
  Object.assign(fox, { x: 0, z: 10, path: [], speed: 0, next: wait });
  Object.assign(elephant, {
    x: 0.4,
    z: 10,
    path: [],
    speed: 0,
    next: wait,
  });
  steps(w, 10);
  assert.ok(
    dist(fox, elephant) > 2,
    "big body and small body must not share a spot: " + dist(fox, elephant),
  );
  assert.ok(allowed(fox, "land") && allowed(elephant, "land"));
  const before = dist(fox, elephant);
  steps(w, 5);
  assert.equal(dist(fox, elephant), before, "separated bodies stay put");
});
test("permanent death, kin precedence, replacement and archived events", () => {
  const w = create("ecovara", 0),
    [a, b, c] = w.animals;
  c.parents = [a.id];
  die(w, a, "Old age");
  assert.equal(w.fox, c.id);
  assert.equal(a.dead, 0);
  die(w, c, "Hunger");
  assert.equal(w.fox, b.id);
  const db = new Store(":memory:");
  db.save(w);
  assert.ok(db.diary(w, a.id)[0].text.includes("Old age"));
  assert.ok(!snapshot(w).animals.find((v) => v.id === a.id));
  db.db.close();
  for (const f of w.animals.filter((a) => a.kind === "Fox"))
    die(w, f, "Old age");
  assert.notEqual(w.animals.find((a) => a.id === w.fox)?.kind, "Fox");
  for (let i = 0; i < 30; i++) {
    w.time += day;
    population(w);
  }
  assert.equal(w.animals.find((a) => a.id === w.fox)?.kind, "Fox");
});
test("twelve years of daily demographic decisions preserve bounded populations and ancestry", () => {
  const w = create("ecovara", 0);
  for (let i = 0; i < 96 * 12; i++) {
    w.time += day;
    population(w);
    w.events = [];
    const live = w.animals.filter((a) => a.dead === undefined);
    assert.ok(live.length < 280 && live.length > 100);
  }
  assert.ok(w.animals[0].dead);
  assert.notEqual(w.fox, 1);
  const children = w.animals.filter((a) => a.parents.length);
  assert.ok(children.length > 15);
  assert.ok(
    children.some((a) =>
      a.parents.some((id) => children.some((c) => c.id === id)),
    ),
  );
});
test("weather and time use the regional clock", () => {
  const w = create("ecovara", day - 1);
  tick(w);
  assert.equal(hour(w), 0);
  const climates = new Set(),
    seasons = new Set();
  for (let n = 0; n < year; n += 300) {
    w.time = n;
    climate(w);
    climates.add(w.weather);
    seasons.add(w.season);
  }
  assert.equal(climates.size, 6);
  assert.equal(seasons.size, 4);
});
test("weather fronts turn over within a viewing session", () => {
  const w = create("ecovara", day - 1);
  let prev = -1,
    changes = 0,
    wetRun = 0,
    maxWetRun = 0;
  const seen = new Set<number>();
  for (let n = 0; n < 24 * day; n += 300) {
    w.time = n;
    climate(w);
    if (prev !== -1 && w.weather !== prev) changes++;
    assert.ok(!(w.weather === 4 && prev === 4), "storms do not repeat back-to-back");
    wetRun = w.weather >= 3 ? wetRun + 1 : 0;
    maxWetRun = Math.max(maxWetRun, wetRun);
    prev = w.weather;
    seen.add(w.weather);
  }
  assert.ok(changes >= 20, `only ${changes} weather changes in a season`);
  assert.ok(maxWetRun <= 2, `wet run exceeded 2 fronts (${maxWetRun})`);
  assert.ok(seen.size >= 5);
  assert.ok(seen.has(3) || seen.has(4));
});
test("voice checks, throttling, refusal cooldown, late responses and no keys", async () => {
  assert.equal(check("<think>hidden</think>“Soft rain.”"), "Soft rain.");
  for (const s of [
    "",
    "One. Two.",
    "https://example.com",
    "🦊",
    "a ".repeat(16),
  ])
    assert.equal(check(s), undefined);
  const w = create("ecovara", 0),
    a = w.animals[0];
  const store = new Store(":memory:");
  note(w, a, "Local.", "thought");
  const e = w.events.at(-1)!;
  let calls = 0;
  const voice = new Voice(
    (e, s) => store.replace(w, e, s),
    { OPENCODE_API_KEY: "test", GROQ_API_KEY: "test" },
    async (url, init) => {
      calls++;
      if (calls === 1) return new Response("", { status: 429 });
      assert.match(String(url), /groq/);
      return Response.json({
        choices: [{ message: { content: "It sounds close." } }],
      });
    },
  );
  voice.offer(w, e);
  store.save(w);
  await voice.pump(w, 1000);
  await voice.pump(w, 8000);
  assert.equal(calls, 1);
  a.thought = "New.";
  a.thoughtAt = 1;
  await voice.pump(w, 14000);
  assert.equal(calls, 2);
  assert.equal(a.thought, "New.");
  assert.equal(store.diary(w, 1)[0].text, "It sounds close.");
  const local = new Voice(
    () => assert.fail(),
    {},
    async () => assert.fail(),
  );
  local.offer(w, e);
  await local.pump(w, 15000);
  store.db.close();
});

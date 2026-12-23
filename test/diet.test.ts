import test from "node:test";
import assert from "node:assert/strict";
import { create, hydrate, tick, type Animal } from "../world/sim";
import { kinds, names, type FoodType } from "../world/species";
import { places } from "../world/places";
import { HOUR } from "../world/cycle";
import { applyAction, foxDecide } from "../world/actions";
import { dist, p, shore } from "../world/land";

const allFoods: FoodType[] = ["fruit", "grass", "bamboo", "insects", "carrion"];
const plants: FoodType[] = ["fruit", "grass", "bamboo"];

test("species: every kind eats its species diet and the fox never eats bamboo", () => {
  for (const k of names) {
    const s = kinds[k];
    assert.ok(s.eats.length > 0, k + " has a diet");
    assert.equal(new Set(s.eats).size, s.eats.length, k + " lists each food once");
    for (const f of s.eats)
      assert.ok(allFoods.includes(f), k + " eats known food " + f);
    if (s.diet === "hunter")
      assert.deepEqual(s.eats, ["carrion"], k + " eats meat");
    if (s.diet === "grazer")
      assert.ok(s.eats.every((f) => plants.includes(f)), k + " eats plants");
    if (s.diet === "insects")
      assert.deepEqual(s.eats, ["insects"], k + " eats insects");
    if (s.diet === "fisher")
      assert.ok(
        !s.eats.some((f) => plants.includes(f) || f === "carrion"),
        k + " is a fisher",
      );
  }
  assert.ok(!kinds.Fox.eats.includes("bamboo"), "fox does not eat bamboo");
  assert.ok(kinds.Fox.eats.includes("fruit") && kinds.Fox.eats.includes("insects"));
  assert.ok(!kinds.Tiger.eats.some((f) => plants.includes(f)));
  const bambooEaters = names.filter((k) => kinds[k].eats.includes("bamboo"));
  for (const k of ["Elephant", "Deer", "Boar", "Porcupine", "Macaque", "Langur"] as const)
    assert.ok(bambooEaters.includes(k), k + " eats bamboo");
  assert.ok(!bambooEaters.includes("Fox"));
  assert.ok(!bambooEaters.includes("Tiger"));
});

test("bamboo grows at Bamboo Bend and saves from before bamboo are seeded once", () => {
  const w = create("ecovara", 12 * HOUR);
  const bamboo = w.food.filter((f) => f.type === "bamboo");
  assert.ok(bamboo.length > 10, "bamboo grows in the grove");
  for (const f of bamboo) {
    assert.ok(dist(f, p(-36, 17)) < 16, "bamboo stays at Bamboo Bend");
    assert.ok(shore(f.x, f.z) > 0, "bamboo stands on land");
  }
  const old = create("ecovara", 12 * HOUR);
  old.food = old.food.filter((f) => f.type !== "bamboo");
  const before = old.food.length;
  hydrate(old);
  const added = old.food.slice(before);
  assert.ok(added.length > 10 && added.every((f) => f.type === "bamboo"));
  assert.equal(old.food.length, w.food.length, "same seed seeds the same grove");
  hydrate(old);
  assert.equal(old.food.length, w.food.length, "hydrate does not seed bamboo twice");
});

test("bamboo eaters feed on bamboo; a fox never eats bamboo", () => {
  const w = create("ecovara", 12 * HOUR);
  const elephant = w.animals.find((a) => a.kind === "Elephant")!;
  w.animals = [elephant];
  w.food = w.food.filter((f) => f.type === "bamboo");
  w.events = [];
  const shoot = w.food[0];
  Object.assign(elephant, {
    x: shoot.x,
    z: shoot.z,
    food: 20,
    water: 80,
    energy: 80,
    path: [],
    act: "Watching",
    next: w.time + 1,
    until: w.time,
  });
  let guard = 0;
  while (
    !w.events.some((e) => e.id === elephant.id && e.text.startsWith("Ate bamboo")) &&
    guard++ < 300
  )
    tick(w);
  assert.ok(
    w.events.some(
      (e) =>
        e.id === elephant.id && e.text === "Ate bamboo near Bamboo Bend.",
    ),
    "the elephant ate bamboo",
  );

  // a non-focal fox runs the generic feeding rules; bamboo is its only food
  const w2 = create("ecovara", 12 * HOUR);
  const fox = w2.animals.find((a) => a.kind === "Fox" && a.id !== w2.fox)!;
  w2.animals = [fox];
  w2.food = w2.food.filter((f) => f.type === "bamboo");
  w2.events = [];
  Object.assign(fox, {
    x: places.leafy.at.x,
    z: places.leafy.at.z,
    food: 20,
    water: 80,
    energy: 80,
    path: [],
    act: "Watching",
    next: w2.time + 1,
    until: w2.time,
  });
  for (let i = 0; i < 600; i++) tick(w2);
  assert.equal(
    w2.events.some((e) => e.id === fox.id && e.text.includes("Ate bamboo")),
    false,
    "no fox eats bamboo",
  );
  assert.ok(fox.food < 20, "no meal came from bamboo");
});

test("places: a species gains Belly only from food it eats", () => {
  assert.ok(places.leafy.food?.includes("bamboo"));
  assert.ok(places.leafy.food?.includes("fruit"));
  assert.ok(places.soak.food?.includes("insects"));

  const w = create("ecovara", 12 * HOUR);
  const fox = w.animals[0];
  const tiger = w.animals.find((a) => a.kind === "Tiger")!;
  w.animals = [fox, tiger];
  w.time = 10;
  const setup = (a: Animal, food: number) => {
    a.here = "leafy";
    a.landmark = "";
    a.x = places.leafy.at.x;
    a.z = places.leafy.at.z;
    a.plan = null;
    a.path = [];
    a.act = "Resting";
    a.cool = {};
    a.recent = [];
    a.food = food;
    a.moodLift = 0;
    a.moodLiftAt = 0;
    a.last = 10;
  };
  setup(fox, 40);
  setup(tiger, 40);
  assert.equal(applyAction(w, fox, { action: "use_place" }).ok, true);
  const denied = applyAction(w, tiger, { action: "use_place" });
  assert.equal(denied.ok, false);
  assert.match(
    denied.ok ? "" : denied.reason,
    /Tiger does not eat anything at Bamboo Bend/,
  );
  const until = fox.plan!.until;
  w.time = until;
  foxDecide(w, fox, 600);
  assert.equal(fox.food, 88, "fox gained Belly from the berries and insects there");
  assert.equal(tiger.food, 40, "the tiger gained nothing from a place it cannot feed");
  assert.ok(
    w.events.some(
      (e) => e.id === fox.id && e.text.includes("had a feed at Bamboo Bend"),
    ),
  );
});

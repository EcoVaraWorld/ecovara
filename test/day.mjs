import { create, tick } from "../world/sim.ts";
import { names, day } from "../world/species.ts";
import assert from "node:assert/strict";
const w = create("ecovara", 80100);
for (let i = 0; i < day; i++) {
  tick(w);
  if (i % 3600 === 0) w.events = [];
}
const living = w.animals.filter((a) => a.dead === undefined);
console.table(
  Object.fromEntries(
    names.map((k) => [k, living.filter((a) => a.kind === k).length]),
  ),
);
console.log(
  living.length +
    " living animals, " +
    (w.animals.length - living.length) +
    " deaths.",
);
assert.ok(living.length >= 150 && living.length <= 250);
assert.ok(
  living.every((a) =>
    [a.x, a.z, a.energy, a.food, a.health, a.water].every(Number.isFinite),
  ),
);

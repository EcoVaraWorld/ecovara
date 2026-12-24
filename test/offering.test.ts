import test from "node:test";
import assert from "node:assert/strict";
import { create, type World } from "../world/sim";
import { leaveOffering } from "../world/offering";
import { seatCast, situation } from "../world/agent";
import { HOUR } from "../world/cycle";

function world() {
  return create("offer", 6 * HOUR);
}

test("food, seed and a message land in the world and reach the right minds", () => {
  const w = world();
  seatCast(w);
  const before = w.village.stock.food;
  const food = leaveOffering(w, { kind: "food", where: "village", from: "Lila", text: "For the pot." });
  assert.equal(food.ok, true);
  assert.ok(w.village.stock.food > before);
  const beds = w.village.nodes.filter((n) => n.kind === "crops");
  const low = Math.min(...beds.map((n) => n.amount));
  const seed = leaveOffering(w, { kind: "seed", where: "village", from: "Lila" });
  assert.equal(seed.ok, true);
  assert.ok(beds.some((n) => n.amount > low) || w.village.stock.food >= before);
  const fruitBefore = w.food.filter((f) => f.type === "fruit").length;
  const sown = leaveOffering(w, { kind: "seed", where: "jungle", from: "Lila" });
  assert.equal(sown.ok, true);
  assert.ok(w.food.filter((f) => f.type === "fruit").length > fruitBefore);
  const note = leaveOffering(w, {
    kind: "message",
    where: "village",
    from: "Lila",
    for: "Meera",
    text: "The well looks low.",
  });
  assert.equal(note.ok, true);
  const meera = w.seats!.find((s) => s.name === "Meera")!;
  assert.ok(meera.nextAt <= w.time + 5);
  const said = situation(w, meera).text;
  assert.match(said, /The well looks low/);
  assert.match(said, /not an order/);
  const fox = w.seats!.find((s) => s.cast === "fox")!;
  assert.doesNotMatch(situation(w, fox).text, /The well looks low/);
  const bad = leaveOffering(w, { kind: "message", where: "jungle", text: "see https://example.com" });
  assert.equal(bad.ok, false);
});

test("a jungle gift is heard by an animal mind", () => {
  const w: World = world();
  seatCast(w);
  const left = leaveOffering(w, { kind: "food", where: "jungle", from: "Rafi", text: "Berries by the bend." });
  assert.equal(left.ok, true);
  const fox = w.seats!.find((s) => s.cast === "fox")!;
  assert.match(situation(w, fox).text, /Berries by the bend/);
  const dev = w.seats!.find((s) => s.cast === "dev")!;
  assert.doesNotMatch(situation(w, dev).text, /Berries by the bend/);
});

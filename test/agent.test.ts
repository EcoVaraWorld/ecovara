import test from "node:test";
import assert from "node:assert/strict";
import { create, tick, type World } from "../world/sim";
import {
  applyDecision,
  joinVisitor,
  openWork,
  seatByToken,
  seatCast,
  situation,
} from "../world/agent";
import { HostedMinds } from "../mind";
import { HOUR } from "../world/cycle";

function world() {
  return create("agent-test", 6 * HOUR);
}

function seat(w: World, cast: string) {
  const found = w.seats?.find((s) => s.cast === cast);
  assert.ok(found, cast);
  return found;
}

test("day-one cast is seated once, and those bodies do not pick their own jobs", () => {
  const w = world();
  seatCast(w);
  seatCast(w);
  assert.equal(w.seats?.length, 8);
  const fox = w.animals.find((a) => a.id === w.fox)!;
  const elephant = w.animals.find((a) => a.kind === "Elephant")!;
  const arjun = w.humans.find((h) => h.name === "Arjun")!;
  const other = w.animals.find((a) => a.kind === "Hare")!;
  for (let i = 0; i < 80; i++) tick(w);
  assert.equal(fox.plan, null);
  assert.ok(!["Grazing", "Foraging", "Exploring", "Patrolling", "Hunting"].includes(elephant.act));
  if (arjun.act !== "Fleeing" && arjun.act !== "Defending") assert.equal(arjun.plan, null);
  assert.ok(other.turn > 0);
});

test("a seated animal eats, sleeps and roams only when its mind asks", () => {
  const w = world();
  seatCast(w);
  const who = seat(w, "elephant");
  const body = w.animals.find((a) => a.id === who.id)!;
  const ate = applyDecision(w, who, { thought: "The grass looks good.", work: "eat" });
  assert.equal(ate.ok, true, ate.refused.map((r) => r.reason).join(" "));
  assert.ok(body.path.length > 0 || body.act === "Grazing" || body.act === "Foraging" || body.act === "Eating");
  for (let i = 0; i < 5; i++) tick(w);
  assert.ok(body.x !== body.home.x || body.path.length > 0);

  const foxSeat = seat(w, "fox");
  const fox = w.animals.find((a) => a.id === foxSeat.id)!;
  foxSeat.lastWall = 0;
  foxSeat.nextAt = w.time;
  const slept = applyDecision(w, foxSeat, { thought: "I will sleep here.", work: "sleep" });
  assert.equal(slept.ok, true, slept.refused.map((r) => r.reason).join(" "));
  assert.equal(fox.act, "Sleeping");
  const view = situation(w, foxSeat);
  assert.match(view.text, /asleep/i);
  assert.deepEqual(view.open, []);
});

test("a person builds only after their mind asks, and a bad sentence is refused", () => {
  const w = world();
  w.weather = 0;
  seatCast(w);
  const dev = seat(w, "dev");
  const body = w.humans.find((h) => h.id === dev.id)!;
  assert.ok(openWork(w, dev).includes("build"));
  const built = applyDecision(w, dev, { thought: "The next wall can start.", work: "build" });
  assert.equal(built.ok, true, built.refused.map((r) => r.reason).join(" "));
  assert.ok(body.plan || body.act === "Building" || body.path.length > 0);
  dev.lastWall = 0;
  dev.nextAt = w.time;
  const said = applyDecision(w, dev, {
    thought: "Calling someone.",
    say: { to: "Meera", words: "Come see https://example.com" },
  });
  assert.ok(said.refused.some((r) => r.field === "say"));
  assert.ok(!said.did.includes("say"));
});

test("a visitor joins, looks, and roams in their own body", () => {
  const w = world();
  const joined = joinVisitor(w, {
    name: "Maro",
    body: "human",
    nature: ["curious", "bold"],
    runs_on: "a visitor model",
    sex: "m",
  });
  assert.equal(joined.ok, true);
  if (!joined.ok) return;
  const found = seatByToken(w, joined.token);
  assert.ok(found);
  const view = situation(w, found);
  assert.match(view.text, /Maro/);
  assert.ok(view.open.includes("roam"));
  const moved = applyDecision(w, found, { thought: "I will walk the square.", work: "roam" });
  assert.equal(moved.ok, true, moved.refused.map((r) => r.reason).join(" "));
  const body = w.humans.find((h) => h.id === found.id)!;
  assert.ok(body.path.length > 0 || body.plan);
  const again = joinVisitor(w, { name: "Maro", body: "Fox", nature: ["quiet"], runs_on: "x" });
  assert.equal(again.ok, false);
});

test("HostedMinds fails over when a provider times out or rate-limits without freezing the seat", async () => {
  const w = world();
  seatCast(w);
  for (const s of w.seats!) s.nextAt = w.time + 9999;
  const suriSeat = seat(w, "elephant");
  suriSeat.nextAt = w.time;

  const hit: string[] = [];
  let maxTokensSeen = 0;
  const hosted = new HostedMinds(
    {
      INFERWAY_API_KEY: "inf-test",
      MALIBU_API_KEY: "mal-test",
      GROQ_API_KEY: "groq-test",
    },
    async (url, init) => {
      hit.push(String(url));
      const body = JSON.parse(String(init?.body || "{}"));
      maxTokensSeen = Math.max(maxTokensSeen, Number(body.max_tokens || 0));
      if (String(url).includes("malibu")) throw new Error("timeout");
      if (String(url).includes("inferway")) return new Response("rate limit", { status: 429 });
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                thought: "Heading toward tender bamboo in the morning breeze.",
                work: "eat",
              }),
            },
          },
        ],
      });
    },
  );

  const ok = await hosted.pump(w, 10000);
  assert.equal(ok, true, "fails over seamlessly from timed-out/429 endpoints to healthy backup");
  assert.ok(maxTokensSeen >= 800, "reasoning headroom ensures JSON content is not truncated");
  assert.equal(hit.length, 3);
  assert.equal(hosted.wildlifeTurns, 1);
});

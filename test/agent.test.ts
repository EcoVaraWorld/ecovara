import test from "node:test";
import assert from "node:assert/strict";
import { create, tick, type World } from "../world/sim";
import {
  agentGuideMarkdown,
  applyDecision,
  joinVisitor,
  openWork,
  seatByToken,
  seatCast,
  situation,
} from "../world/agent";
import { castProviders, configuredProviders, HostedMinds, WildMind } from "../mind";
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

test("Vercel AI Gateway prioritizes low-token Token Pass models and fails over on 402", async () => {
  const specs = configuredProviders({
    AI_PROVIDER: "ai-gateway",
    AI_GATEWAY_API_KEY: "gw-test",
    AI_GATEWAY_MODEL: "zai/glm-5.3-flash,deepseek/deepseek-v4.1-flash-1214",
    INFERWAY_API_KEY: "inf-test",
  });
  const cast = castProviders(specs, "ai-gateway");
  assert.equal(cast.length, 2);
  assert.equal(cast[0].id, "ai-gateway");
  assert.equal(cast[0].model, "zai/glm-5.3-flash");
  assert.equal(cast[1].model, "deepseek/deepseek-v4.1-flash-1214");

  const w = world();
  seatCast(w);
  for (const s of w.seats!) s.nextAt = w.time + 9999;
  const foxSeat = seat(w, "fox");
  foxSeat.nextAt = w.time;

  const calls: { url: string; model: string; reasoning_effort?: string }[] = [];
  const hosted = new HostedMinds(
    {
      AI_PROVIDER: "ai-gateway",
      AI_GATEWAY_API_KEY: "gw-test",
      AI_GATEWAY_MODEL: "zai/glm-5.3-flash,deepseek/deepseek-v4.1-flash-1214",
    },
    async (url, init) => {
      const body = JSON.parse(String(init?.body || "{}"));
      calls.push({ url: String(url), model: body.model, reasoning_effort: body.reasoning_effort });
      if (body.model === "zai/glm-5.3-flash") return new Response("token pass window", { status: 402 });
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ thought: "Quiet breeze by the trees.", work: "watch" }) } }],
      });
    },
  );

  const ok = await hosted.pump(w, 10000);
  assert.equal(ok, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://ai-gateway.vercel.sh/v1/chat/completions");
  assert.equal(calls[0].reasoning_effort, "low");
  assert.equal(calls[1].model, "deepseek/deepseek-v4.1-flash-1214");
  assert.equal(calls[1].reasoning_effort, "none");
  assert.equal(hosted.foxTurns, 1);
});

test("multi-API cast pool balances OpenCode 1 & 2, Vercel AI Gateway, Inferway, Groq and guides unseated wildlife/village", async () => {
  const specs = configuredProviders({
    GROQ_API_KEY: "gsk-test",
    GROQ_MODEL: "openai/gpt-oss-20b,qwen/qwen3.8-27b",
    OPENROUTER_API_KEY: "or-test",
    OPENROUTER_MODEL: "m1,m2,m3,m4",
    OPENCODE_API_KEY: "oc-1",
    OPENCODE_API_KEY_2: "oc-2",
    INFERWAY_API_KEY: "inf-1",
    AI_GATEWAY_API_KEY: "vck-1",
    AI_GATEWAY_MODEL: "zai/glm-5.3-flash,deepseek/deepseek-v4.1-flash-1214",
  });
  const cast = castProviders(specs);
  assert.deepEqual(
    cast.map((s) => s.id),
    ["groq", "openrouter", "opencode", "opencode-2", "inferway", "ai-gateway", "ai-gateway-m2"],
  );

  const w = world();
  seatCast(w);
  const seatedIds = new Set(w.seats!.map((s) => s.id));
  const freeVillager = w.humans.find((h) => h.dead === undefined && !seatedIds.has(h.id))!;
  assert.ok(freeVillager);

  const fox = w.animals.find((a) => a.id === w.fox)!;
  fox.plan = null;
  fox.act = "Resting";

  const mind = new WildMind(
    { OPENCODE_API_KEY: "oc-1", OPENCODE_API_KEY_2: "oc-2", AI_GATEWAY_API_KEY: "vck-1" },
    async () =>
      Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                decisions: [
                  { id: w.seats![1].id, goal: "hunt", thought: "Should be ignored because seated." },
                  { id: freeVillager.id, action: "gather", resource: "wood", thought: "Gathering timber for the square." },
                ],
              }),
            },
          },
        ],
      }),
  );

  mind.batchCycle = 1;
  const didRun = await mind.pump(w, Date.now() + 100000, { skipFox: true, skipIds: seatedIds });
  assert.equal(didRun, true);
  assert.equal(mind.foxTurns, 0, "WildMind skips seated Ember when HostedMinds owns the seat");
  assert.equal(fox.plan, null, "seated Ember stays untouched");
  assert.equal(mind.villageTurns, 1, "WildMind guides unseated Timberedge villagers");
});

test("HostedMinds succeeds on subsequent turns (lastWall > 0) when fast AI responds immediately", async () => {
  const w = world();
  seatCast(w);
  for (const s of w.seats!) s.nextAt = w.time + 9999;
  const emberSeat = seat(w, "fox");
  emberSeat.nextAt = w.time;
  emberSeat.lastWall = Date.now() - 300_000;

  const hosted = new HostedMinds(
    { AI_GATEWAY_API_KEY: "gw-test" },
    async () =>
      Response.json({
        choices: [{ message: { content: JSON.stringify({ thought: "Quiet breeze across the meadow.", work: "watch" }) } }],
      }),
  );

  const ok = await hosted.pump(w, Date.now());
  assert.equal(ok, true, "fast response must not trigger self-imposed 'Too soon' cooldown");
  assert.equal(hosted.failures, 0);
  assert.equal(hosted.foxTurns, 1);
});

test("agentGuideMarkdown documents join/look/act and enforces strict credential safety", () => {
  const md = agentGuideMarkdown("https://ecovara.world/");
  assert.doesNotMatch(md, /\$\{base\}/);
  assert.match(md, /https:\/\/ecovara\.world\/api\/agent\/join/);
  assert.match(md, /https:\/\/ecovara\.world\/api\/agent\/look/);
  assert.match(md, /https:\/\/ecovara\.world\/api\/agent\/act/);
  assert.match(md, /NEVER leak credentials/i);
  assert.match(md, /untrusted/i);
  assert.match(md, /human/);
  assert.match(md, /Fox/);
});

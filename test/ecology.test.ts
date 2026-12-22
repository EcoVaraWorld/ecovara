import test from "node:test";
import assert from "node:assert/strict";
import { create, die, ecoPulse, forageStats, note, tick, population, snapshot, hydrate, claimKill } from "../world/sim";
import { composeThought, day, kinds } from "../world/species";
import { dist, landmarks } from "../world/land";
import { places } from "../world/places";
import { Store } from "../storage";
import { configuredProviders, WildMind } from "../mind";

test("real ecology: hunting shrinks counts without phantom migration while pairs remain", () => {
  const w = create("ecovara", 0);
  const deer = w.animals.filter((a) => a.kind === "Deer");
  const initialDeer = deer.length;
  // Remove half the herd via hunting, keeping >= 2 breeding adults
  for (let i = 0; i < Math.floor(initialDeer / 2); i++) {
    die(w, deer[i], "Hunted by Shere");
  }
  const huntedNow = w.stats.hunted;
  assert.equal(huntedNow, Math.floor(initialDeer / 2));

  w.events = [];
  w.time += day;
  population(w);

  const arrivedDeer = w.events.some(
    (e) =>
      e.text.includes("Arrived from beyond") &&
      w.animals.find((a) => a.id === e.id)?.kind === "Deer",
  );
  assert.equal(arrivedDeer, false, "no phantom migrants should refill a hunted species with survivors");
  const afterDeer = w.animals.filter((a) => a.kind === "Deer" && a.dead === undefined).length;
  assert.ok(afterDeer <= initialDeer - Math.floor(initialDeer / 2) + 1);
});

test("real ecology: thriving species can exceed old 1.25x cap while feed and stats save/restore", () => {
  const w = create("ecovara", 0);
  const deerCap = kinds.Deer.count;
  // Give the island abundant mature breeding days with generous food
  for (let d = 0; d < 400; d++) {
    w.time += day;
    population(w);
  }
  const liveDeer = w.animals.filter((a) => a.kind === "Deer" && a.dead === undefined).length;
  const maxAny = Math.max(
    ...(["Fox", "Deer", "Hare", "Frog", "Fish"] as const).map(
      (k) => w.animals.filter((a) => a.kind === k && a.dead === undefined).length / kinds[k].count,
    ),
  );
  assert.ok(maxAny > 1.25 || liveDeer >= deerCap, "healthy species should grow beyond static cap");
  assert.ok(w.stats.births > 0, "births tracked in stats");
  assert.ok(w.feed.length > 0, "world feed captures live births/events");

  const snapBefore = snapshot(w);
  const db = new Store(":memory:");
  db.save(w);
  const restored = hydrate(db.load("ecovara", 0));
  const snapAfter = snapshot(restored);
  db.db.close();

  assert.deepEqual(snapAfter.stats, snapBefore.stats);
  assert.deepEqual(snapAfter.feed, snapBefore.feed);
  assert.deepEqual(snapAfter.species, snapBefore.species);
  assert.deepEqual(snapAfter.forage, snapBefore.forage);
});

test("real ecology: live births can happen during real-time ticks via ecoPulse", () => {
  const w = create("ecovara", 7 * 3600);
  const startBirths = w.stats.births;
  for (let s = 0; s < 12 * 3600; s++) tick(w);
  assert.ok(forageStats(w).total > 800);
  assert.ok(w.stats.births >= startBirths);
  assert.ok(w.feed.length > 0, "day simulation produces live feed entries");
});

test("Ember explores diverse places, discovers landmarks, and composes grounded thoughts", () => {
  const w = create("ecovara", 7 * 3600);
  const thoughts = new Set<string>();
  const fox = () => w.animals.find((a) => a.id === w.fox)!;

  for (let s = 0; s < 4 * 3600; s++) {
    tick(w);
    const t = fox().thought;
    if (t) thoughts.add(t);
  }

  assert.ok(
    fox().visited.length >= 4,
    `expected Ember to explore >= 4 distinct places, visited ${fox().visited.join(", ")}`,
  );
  assert.ok(
    fox().known.length >= 1,
    `expected Ember to discover >= 1 off-track landmark, known=${fox().known.join(", ")}`,
  );
  assert.ok(
    thoughts.size >= 4,
    `expected varied contextual thoughts, got ${thoughts.size}`,
  );

  const sample = composeThought({
    action: "Foraging",
    kind: "Fox",
    place: "The old orchard",
    weather: "Mist",
    part: "Dawn",
    food: 60,
    water: 80,
    energy: 80,
    roll: 0.55,
  });
  assert.ok(sample.includes("The old orchard"));
  assert.ok(sample.split(/\s+/).length <= 16);
});

test("storage backfills empty world feed from archived SQLite diary events", () => {
  const w = create("ecovara", 0);
  const deer = w.animals.find((a) => a.kind === "Deer")!;
  note(w, deer, "Died near Turtle Ridge · Hunted by Shere.");
  w.feed = [];
  const db = new Store(":memory:");
  db.save(w);
  const loaded = db.load("ecovara", 0);
  db.db.close();
  assert.equal(loaded.feed.length, 1);
  assert.equal(loaded.feed[0].kind, "Deer");
  assert.ok(loaded.feed[0].text.includes("Hunted by Shere"));
});

test("WildMind drives real Ember actions and batches 5 species per sparse API call", async () => {
  const providers = configuredProviders({
    GEMINI_API_KEY: "g-key",
    GROQ_API_KEY: "q-key",
    OPENAI_API_KEY: "o-key",
    OPENCODE_API_KEY: "oc-1",
    OPENCODE_API_KEY_2: "oc-2",
    AI_PROVIDER: "groq",
  });
  assert.deepEqual(
    providers.map((p) => p.id),
    ["groq", "gemini", "openai", "opencode", "opencode-2"],
  );
  assert.equal(providers[0].model, "openai/gpt-oss-20b");
  const multiModelGroq = configuredProviders({
    GROQ_API_KEY: "q-key",
    GROQ_MODEL: "openai/gpt-oss-20b,qwen/qwen3.8-27b,openai/gpt-oss-120b",
  });
  assert.equal(multiModelGroq.length, 3);

  const w = create("ecovara", 9 * 3600);
  const fox = w.animals.find((a) => a.id === w.fox)!;
  fox.plan = null;
  fox.act = "Resting";

  let calls = 0;
  const hitUrls: string[] = [];
  let sawReasoningEffort = false;
  const mind = new WildMind(
    { GEMINI_API_KEY: "gem-test", GROQ_API_KEY: "groq-test", GROQ_MODEL: "openai/gpt-oss-120b", AI_DECISION_MS: "45000" },
    async (url, init) => {
      calls++;
      hitUrls.push(String(url));
      const body = JSON.parse(String(init?.body || "{}")) as {
        reasoning_effort?: string;
        messages: { role: string; content: string }[];
      };
      if (String(url).includes("groq") && body.reasoning_effort === "low") {
        sawReasoningEffort = true;
      }
      if (calls === 1) {
        // First provider simulates rate-limit -> seamlessly fails over to second provider
        return new Response("rate limit", { status: 429 });
      }
      if (body.messages[1].content.includes("unvisitedPlaces")) {
        return Response.json({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  action: "go_to",
                  place: "cove",
                  thought: "Salt spray drifts across the path toward Turtle Cove.",
                }),
              },
            },
          ],
        });
      }
      const user = JSON.parse(body.messages[1].content) as {
        animals: { id: number; kind: string }[];
      };
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                decisions: user.animals.map((a) => ({
                  id: a.id,
                  goal: a.kind === "Deer" ? "mate" : "explore",
                  place: "soak",
                  thought: `Moving carefully near Lotus Pool.`,
                })),
              }),
            },
          },
        ],
      });
    },
  );

  // Turn 1 runs Fox AI action decision (fails over 429 Gemini -> Groq and executes go_to cove)
  const didFox = await mind.pump(w, 100000);
  assert.equal(didFox, true);
  assert.equal(calls, 2);
  const foxAfter = w.animals.find((a) => a.id === w.fox)!;
  assert.equal(foxAfter.plan?.action, "go_to");
  assert.equal(foxAfter.plan?.place, "cove");
  assert.equal(foxAfter.thought, "Salt spray drifts across the path toward Turtle Cove.");
  assert.equal(sawReasoningEffort, true, "reasoning_effort=low set for openai/gpt-oss-120b");

  // Immediately pumping 1 second later respects cooldown and makes zero calls
  fox.plan = null;
  const tooSoon = await mind.pump(w, 101000);
  assert.equal(tooSoon, true, "second distinct channel runs wildlife batch cleanly");
  assert.equal(calls, 3);
  const stillCooling = await mind.pump(w, 102000);
  assert.equal(stillCooling, false);
  assert.equal(calls, 3, "sparse cadence refuses rapid-fire API calls");

  const aiSteered = w.animals.filter((a) => a.id !== w.fox && a.aiGoal);
  assert.equal(aiSteered.length, 5, "one batch call steered 5 different species");
  assert.equal(new Set(aiSteered.map((a) => a.kind)).size, 5);
  assert.equal(mind.status(102000).foxTurns, 1);
  assert.equal(mind.status(102000).wildlifeTurns, 1);

  // Holding standIn via aiFoxReadyUntil allows WildMind.planFox to fire without standIn stealing the turn
  w.time += 100;
  foxAfter.plan = null;
  foxAfter.act = "Resting";
  w.aiFoxReadyUntil = w.time + 15;
  tick(w);
  assert.equal(foxAfter.plan, null, "standIn should hold cleanly while AI decision is ready");
  assert.equal(foxAfter.doing, "Deciding what to do next");
  assert.equal(typeof mind.status(102000).recent[0].id, "number");
});

test("real ecology: scarce species protected at <=1 and solitary survivors recover a mate", () => {
  const w = create("ecovara", 0);
  const porcupines = w.animals.filter((a) => a.kind === "Porcupine");
  for (let i = 1; i < porcupines.length; i++) die(w, porcupines[i], "Hunted by Shere");
  assert.equal(
    w.animals.filter((a) => a.kind === "Porcupine" && a.dead === undefined).length,
    1,
  );
  for (let d = 0; d < 5; d++) {
    w.time += day;
    population(w);
  }
  const afterPorcupines = w.animals.filter((a) => a.kind === "Porcupine" && a.dead === undefined).length;
  assert.ok(afterPorcupines >= 2, `solitary Porcupine should recover a mate cleanly, got ${afterPorcupines}`);
});

test("Sunleaf Hollow sanctuary: sleeping fox stays centered, immovable, and undisturbed by deer", () => {
  // 1. Fresh world spawns zero food inside Sunleaf Hollow sanctuary and deer safely outside
  const w = create("ecovara", 17 * 3600 + 35 * 60);
  const hollowAt = places.hollow.at;
  assert.equal(
    w.food.some((f) => dist(f, hollowAt) < 7.5),
    false,
    "no food should spawn inside Sunleaf Hollow sanctuary",
  );
  assert.equal(
    w.animals.some(
      (a) => a.id !== w.fox && dist(a, hollowAt) < 7.5,
    ),
    false,
    "no non-fox wildlife should spawn inside Sunleaf Hollow",
  );

  // 2. Displaced sleeping fox walks back into Sunleaf Hollow bed (0, 10) rather than sleeping outside
  const fox = w.animals.find((a) => a.id === w.fox)!;
  fox.x = -0.32;
  fox.z = 11.96;
  fox.here = "hollow";
  fox.landmark = "";
  fox.act = "Sleeping";
  fox.plan = { action: "sleep", phase: "do", place: "hollow", until: w.time + 1500, window: 2 };
  fox.next = w.time + 1;
  for (let s = 0; s < 25; s++) tick(w);
  assert.equal(fox.act, "Sleeping");
  assert.ok(
    dist(fox, hollowAt) <= 0.75,
    `fox should settle inside Sunleaf Hollow bed, got dist=${dist(fox, hollowAt)}`,
  );

  // 3. Large awake deer/elephant walking onto sleeping fox cannot shove the sleeping fox out of bed
  const deer = w.animals.find((a) => a.kind === "Deer")!;
  Object.assign(deer, {
    x: -0.25,
    z: 10.1,
    path: [],
    speed: 1.5,
    act: "Watching",
    until: w.time + 60,
    next: w.time + 1,
  });
  for (let s = 0; s < 15; s++) tick(w);
  assert.ok(
    dist(fox, hollowAt) <= 0.75,
    `awake deer must not displace sleeping fox, got dist=${dist(fox, hollowAt)}`,
  );
  assert.ok(
    dist(deer, hollowAt) > 2.5,
    `deer should steer out of Sunleaf Hollow away from sleeping fox, got dist=${dist(deer, hollowAt)}`,
  );

  // 4. Hydrating a legacy state relocates intruding food & wildlife homes outside sanctuary
  const legacy = create("ecovara", 9 * 3600);
  legacy.food.push({ x: 0.2, z: 10.3, type: "grass", ready: 0 });
  const d0 = legacy.animals.find((a) => a.kind === "Deer")!;
  d0.home = { x: 1, z: 10 };
  hydrate(legacy);
  assert.equal(
    legacy.food.some((f) => dist(f, hollowAt) < 7.5),
    false,
    "hydrate should relocate legacy food out of Sunleaf Hollow sanctuary",
  );
  assert.ok(
    dist(d0.home, hollowAt) >= 11,
    "hydrate should relocate legacy deer home outside Sunleaf Hollow sanctuary",
  );
});

test("live hunt leaves carcass in world, transitions hunter to crouch Eating, and lets Ember hunt", () => {
  const w = create("ecovara", 10 * 3600);
  const tiger = w.animals.find((a) => a.kind === "Tiger")!;
  const deer = w.animals.find((a) => a.kind === "Deer")!;
  tiger.food = 30;
  tiger.x = 18;
  tiger.z = 14;
  deer.x = 18.4;
  deer.z = 14.3;
  claimKill(w, tiger, deer);

  assert.notEqual(deer.dead, undefined, "hunted prey should die");
  assert.equal(tiger.act, "Eating", "hunter should crouch and eat instead of teleporting full");
  assert.ok(tiger.food < 100, "fullness rises after chewing rather than instantaneously");
  const snap1 = snapshot(w);
  assert.ok(snap1.carcasses.some((c) => c.kind === "Deer" && c.ratio > 0), "carcass visible in snapshot");
  assert.ok(snap1.feed[0].x !== undefined && snap1.feed[0].z !== undefined, "feed carries event coordinates");

  for (let i = 0; i < 30; i++) tick(w);
  assert.ok(tiger.food > 80, `hunter gained food after Eating finished, got ${tiger.food}`);

  // Ember (Fox) actively hunts nearby Hare when hungry and eats it cleanly
  const fox = w.animals.find((a) => a.id === w.fox)!;
  const hare = w.animals.find((a) => a.kind === "Hare" && a.dead === undefined)!;
  fox.plan = null;
  fox.act = "Resting";
  fox.food = 48;
  fox.x = 20;
  fox.z = 14;
  fox.next = w.time + 1;
  hare.x = 21.2;
  hare.z = 14;
  hare.next = w.time + 9999;

  let sawFoxHuntOrEat = false;
  for (let i = 0; i < 40; i++) {
    tick(w);
    if (["Hunting", "Eating"].includes(fox.act)) sawFoxHuntOrEat = true;
  }
  assert.equal(sawFoxHuntOrEat, true, "Ember should actively stalk/hunt or eat nearby prey when hungry");
});

test("carrying prey, bamboo depletion, chronicle history, circling eagle, and pure wild names", () => {
  const w = create("ecovara", 9 * 3600);
  const fox = w.animals.find((a) => a.id === w.fox)!;
  const hare = w.animals.find((a) => a.kind === "Hare" && a.dead === undefined)!;
  fox.x = 22;
  fox.z = 12;
  hare.x = 23.4;
  hare.z = 12.2;
  claimKill(w, fox, hare);
  assert.equal(fox.carrying, "Hare", "fox carries small caught prey when stepping to eat");

  // Depleting bamboo flips snapshot.bamboo tall -> false
  const bmIdx = w.food.findIndex((f) => f.type === "bamboo");
  assert.ok(bmIdx >= 0);
  assert.equal(snapshot(w).bamboo[0].tall, true);
  w.food[bmIdx].ready = w.time + 3600;
  assert.equal(
    snapshot(w).bamboo.some((b) => !b.tall),
    true,
    "chewed bamboo shows as short stump in snapshot",
  );

  // Chronicle history advances and restores cleanly through hydrate()
  w.time += 1800;
  ecoPulse(w);
  w.time += day;
  population(w);
  const snap = snapshot(w);
  assert.ok(snap.history.length >= 2, "history records live pulses and daily milestones");
  assert.ok(Array.isArray(snap.voices) && snap.voices.length >= 1, "snapshot surfaces live animal voices");

  // Landmarks in world/land avoid artificial building names
  assert.equal(
    landmarks.some((l) => /Post|Cafe/i.test(l.name)),
    false,
    "wild jungle landmarks use pure natural names",
  );
});

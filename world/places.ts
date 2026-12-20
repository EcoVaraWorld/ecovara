import { p, type Point } from "./land";
import type { Need } from "./feelings";
import type { FoodType } from "./species";

// ECOVARA's fox layer: nine places, twelve tracks,
// activities with a cost and a rest, and seven landmarks off the tracks. All of this is
// plain data read by the simulation, the viewer and the almanac API.

export type PlaceId =
  | "hollow"
  | "leafy"
  | "lookout"
  | "soak"
  | "shed"
  | "cafe"
  | "jetty"
  | "cove"
  | "post";

export type Place = {
  id: PlaceId;
  name: string;
  does: string;
  /** Present-tense slip shown under the clock while the place is in use. */
  doing: string;
  /** Past-tense phrase for the diary line when the use ends. */
  done: string;
  good: Partial<Record<Need, number>>;
  /** Food at this place; the Belly gain only feeds species whose eats list matches. */
  food?: FoodType[];
  takes: number;
  rest: number;
  shelter: boolean;
  neighbours: string[];
  at: Point;
  look: string[];
};

const m = (n: number) => n * 60;

export const places: Record<PlaceId, Place> = {
  hollow: {
    id: "hollow",
    name: "Sunleaf Hollow",
    does: "have a nap",
    doing: "Napping at Sunleaf Hollow",
    done: "had a nap",
    good: { Rest: 35, Comfort: 10 },
    takes: m(30),
    rest: m(120),
    shelter: true,
    neighbours: ["frogs"],
    at: p(0, 10),
    look: [
      "A snug hollow under the tea-trees, with a tarp stretched over the bed.",
      "Two shelves stand ready for whatever is made at the workbench.",
      "Small frogs call from the damp leaves at the edge of the clearing.",
    ],
  },
  leafy: {
    id: "leafy",
    name: "Bamboo Bend",
    does: "have a feed",
    doing: "Feeding at Bamboo Bend",
    done: "had a feed",
    good: { Belly: 48 },
    food: ["bamboo", "fruit", "insects"],
    takes: m(10),
    rest: m(45),
    shelter: false,
    neighbours: ["rabbits"],
    at: p(-36, 17),
    look: [
      "Soft green leaves and berry bushes crowd the bend in the track.",
      "A pot hangs over a small fire, and a wooden bowl waits beside it.",
      "Rabbits move under the bamboo shoots, wary and quick.",
    ],
  },
  lookout: {
    id: "lookout",
    name: "Hilltop Lookout",
    does: "take in the view",
    doing: "Taking in the view at Hilltop Lookout",
    done: "took in the view",
    good: { Curiosity: 30 },
    takes: m(8),
    rest: m(60),
    shelter: true,
    neighbours: ["birds"],
    at: p(-38, 55),
    look: [
      "The hilltop opens out: forest to the north, the river shining below, sea beyond.",
      "A low shelter of timber and thatch stands a little down the slope.",
      "Birds wheel overhead and call across the canopy.",
    ],
  },
  soak: {
    id: "soak",
    name: "Lotus Pool",
    does: "have a drink",
    doing: "Drinking at Lotus Pool",
    done: "had a drink",
    good: { Comfort: 28, Belly: 8 },
    food: ["grass", "insects"],
    takes: m(3),
    rest: m(20),
    shelter: false,
    neighbours: ["frogs"],
    at: p(10, 7),
    look: [
      "Clear freshwater gathers at the edge of the Lotus Pool, cool under the bank.",
      "Lotus leaves turn slowly on the surface; frogs sit among them.",
      "Reeds whisper at the margin where the water meets the sand.",
    ],
  },
  shed: {
    id: "shed",
    name: "Falls Shed",
    does: "tinker",
    doing: "Tinkering at the Falls Shed",
    done: "tinkered for a while",
    good: { Curiosity: 30 },
    takes: m(15),
    rest: m(60),
    shelter: true,
    neighbours: ["rabbits"],
    at: p(-10, -4),
    look: [
      "A tiled roof on timber posts, open at the front and full of odds and ends.",
      "A workbench runs along one side beneath a pegboard of small tools.",
      "Rabbits shelter in the cool shade under the roof.",
    ],
  },
  cafe: {
    id: "cafe",
    name: "Salt Lick Cafe",
    does: "listen to the radio",
    doing: "Listening to the radio at Salt Lick Cafe",
    done: "listened to the radio",
    good: { Social: 28, Curiosity: 10 },
    takes: m(10),
    rest: m(45),
    shelter: true,
    neighbours: ["birds"],
    at: p(46, 25),
    look: [
      "A table stands out the front of a small cafe, with a parasol and a radio on the counter.",
      "An old computer hums round the side of the building.",
      "Birds gather on the fence, hoping for crumbs.",
    ],
  },
  jetty: {
    id: "jetty",
    name: "Lotus Jetty",
    does: "watch the jetty",
    doing: "Watching the jetty at Lotus Jetty",
    done: "watched the jetty",
    good: { Social: 28 },
    takes: m(10),
    rest: m(60),
    shelter: false,
    neighbours: [],
    at: p(20, 6),
    look: [
      "A timber jetty reaches out into the shallow water.",
      "Ropes knock softly against the posts as the water moves.",
      "The far shore is a thin green line beyond the river mouth.",
    ],
  },
  cove: {
    id: "cove",
    name: "Turtle Cove",
    does: "paddle",
    doing: "Paddling at Turtle Cove",
    done: "paddled in the shallows",
    good: { Comfort: 24, Curiosity: 10 },
    takes: m(10),
    rest: m(45),
    shelter: true,
    neighbours: ["fish"],
    at: p(-20, 4),
    look: [
      "A quiet curve of sand with shallow, clear water.",
      "A little parasol stands on the sand, and an old blue boat is pulled up nearby.",
      "Fish flicker in the shallows and turtles graze beyond the rocks.",
    ],
  },
  post: {
    id: "post",
    name: "The Post Office",
    does: "sort the post",
    doing: "Sorting the post at The Post Office",
    done: "sorted the post",
    good: { Social: 24, Curiosity: 8 },
    takes: m(8),
    rest: m(45),
    shelter: true,
    neighbours: [],
    at: p(6, 15),
    look: [
      "A little post office above the south shore, with a wide counter under its porch.",
      "A writing desk sits beside the counter, with paper and a pot of ink.",
      "A red letterbox stands on a post out the front, its flag catching the light.",
    ],
  },
};

export const placeIds = Object.keys(places) as PlaceId[];
export const placeList = placeIds.map((id) => places[id]);

export const tracks: [PlaceId, PlaceId, number][] = [
  ["hollow", "leafy", 52],
  ["hollow", "cove", 62],
  ["leafy", "lookout", 54],
  ["leafy", "soak", 47],
  ["soak", "cove", 63],
  ["soak", "shed", 56],
  ["soak", "cafe", 67],
  ["shed", "lookout", 48],
  ["shed", "cafe", 41],
  ["cafe", "jetty", 42],
  ["cove", "post", 65],
  ["post", "jetty", 76],
];

// All-pairs shortest walks along the tracks. Stored as a matrix so the planner can ask
// "how far is every other place?" without running a search each second.
const index = Object.fromEntries(
  placeIds.map((id, i) => [id, i]),
) as Record<PlaceId, number>;
const walk: number[][] = placeIds.map((_, i) =>
  placeIds.map((__, j) => (i === j ? 0 : Infinity)),
);
for (const [a, b, sec] of tracks) {
  const i = index[a],
    j = index[b];
  walk[i][j] = Math.min(walk[i][j], sec);
  walk[j][i] = Math.min(walk[j][i], sec);
}
for (let k = 0; k < placeIds.length; k++)
  for (let i = 0; i < placeIds.length; i++)
    for (let j = 0; j < placeIds.length; j++)
      if (walk[i][k] + walk[k][j] < walk[i][j])
        walk[i][j] = walk[i][k] + walk[k][j];

export function walkSeconds(from: PlaceId, to: PlaceId) {
  if (from === to) return 0;
  return walk[index[from]][index[to]];
}

export function formatWait(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return s + " seconds";
  const mins = Math.floor(s / 60),
    rest = s % 60;
  if (!rest) return mins + " minute" + (mins === 1 ? "" : "s");
  return mins + " min " + rest + " s";
}

export type LandmarkKey =
  | "orchard"
  | "hives"
  | "cairn"
  | "boat"
  | "wall"
  | "bench"
  | "pools";

export type OffTrack = {
  key: LandmarkKey;
  name: string;
  base: PlaceId;
  at: Point;
  walk: number;
  description: string;
  /** Only reachable while the tide has uncovered the rocks. */
  tidal?: boolean;
};

export const offTrack: Record<LandmarkKey, OffTrack> = {
  orchard: {
    key: "orchard",
    name: "The old orchard",
    base: "leafy",
    at: p(-45, 11),
    walk: 17,
    description:
      "Orange trees stand in rows, with what was left among them when the picking stopped.",
  },
  hives: {
    key: "hives",
    name: "The beehives",
    base: "soak",
    at: p(16, 9),
    walk: 13,
    description: "Three wooden hives stand together in the grass.",
  },
  cairn: {
    key: "cairn",
    name: "The cairn",
    base: "lookout",
    at: p(-43, 62),
    walk: 12,
    description: "Stones are piled one on another at the top of the hill.",
  },
  boat: {
    key: "boat",
    name: "The beached boat",
    base: "cove",
    at: p(-27, 1),
    walk: 15,
    description: "An old blue boat is pulled up on the sand and left there.",
  },
  wall: {
    key: "wall",
    name: "The old wall",
    base: "hollow",
    at: p(11, 22),
    walk: 16,
    description: "A run of stone wall stands by itself in the grass.",
  },
  bench: {
    key: "bench",
    name: "The bench above the shore",
    base: "jetty",
    at: p(27, 12),
    walk: 10,
    description: "A bench sits on its own, looking out to sea.",
  },
  pools: {
    key: "pools",
    name: "The rock pools",
    base: "cove",
    at: p(-25, 7),
    walk: 16,
    description:
      "Low rocks lie by the water's edge, with the sea left behind in the hollows of them.",
    tidal: true,
  },
};

export const landmarkKeys = Object.keys(offTrack) as LandmarkKey[];

/** Landmarks that can be reached by wandering from a place, given the tide. */
export function landmarksAt(place: PlaceId, poolsShowing: boolean): OffTrack[] {
  return landmarkKeys
    .map((k) => offTrack[k])
    .filter((l) => l.base === place && (!l.tidal || poolsShowing));
}

export function nearestPlaceId(pt: Point): PlaceId {
  let best: PlaceId = "hollow",
    d = Infinity;
  for (const id of placeIds) {
    const q = places[id].at,
      v = Math.hypot(q.x - pt.x, q.z - pt.z);
    if (v < d) {
      d = v;
      best = id;
    }
  }
  return best;
}

export function placeName(id: PlaceId) {
  return places[id].name;
}

import {
  allowed,
  dist,
  grass,
  hash,
  nearest,
  p,
  villageCenter,
  type Point,
} from "./land";

// ECOVARA Phase 2 — Timberedge Village at the eastern forest's edge.
// Pure deterministic state & geometry read by the simulation, viewer, almanac, and tests.

export type VillagePlaceId =
  | "square"
  | "granary"
  | "carpentry"
  | "well"
  | "garden"
  | "watchpost";

export type VillagePlace = {
  id: VillagePlaceId;
  name: string;
  does: string;
  doing: string;
  done: string;
  shelter: boolean;
  at: Point;
  look: string[];
};

export const villagePlaces: Record<VillagePlaceId, VillagePlace> = {
  square: {
    id: "square",
    name: "Hearth Square",
    does: "sit by the hearth",
    doing: "Gathering by Hearth Square",
    done: "sat by the hearth",
    shelter: false,
    at: villageCenter,
    look: [
      "A ring of flat stones holds the village fire at the heart of Timberedge.",
      "Split-log benches face the embers; a timber notice post stands beside the track.",
    ],
  },
  granary: {
    id: "granary",
    name: "Village Granary",
    does: "check the stores",
    doing: "Tending stores at Village Granary",
    done: "checked the stores",
    shelter: true,
    at: p(77, 30),
    look: [
      "A timber-and-thatch storehouse raised on heavy posts to keep damp and mice out.",
      "Woven baskets of fruit, grain, dried herbs, and salted meat line the porch.",
    ],
  },
  carpentry: {
    id: "carpentry",
    name: "Timber Yard",
    does: "work timber",
    doing: "Working at Timber Yard",
    done: "worked at the yard",
    shelter: true,
    at: p(74, 40),
    look: [
      "An open-sided roof shelters sawhorses, stacked logs, bamboo poles, and cut stone.",
      "Wood shavings carpet the ground around a scarred chopping block.",
    ],
  },
  well: {
    id: "well",
    name: "Stone Well",
    does: "draw water",
    doing: "Drawing water at Stone Well",
    done: "drew water",
    shelter: false,
    at: p(88, 25),
    look: [
      "A mossy ring of river stone drops to cool groundwater fed by the stream.",
      "A wooden bucket hangs from a timber crossbeam above a stone trough.",
    ],
  },
  garden: {
    id: "garden",
    name: "Edge Gardens",
    does: "tend the plots",
    doing: "Tending Edge Gardens",
    done: "tended the plots",
    shelter: false,
    at: p(95, 36),
    look: [
      "Split-rail fences guard neat rows of greens, roots, and medicinal herbs.",
      "Beyond the east rails, wild grass meets the sunlit edge of the clearing.",
    ],
  },
  watchpost: {
    id: "watchpost",
    name: "Forest Gate",
    does: "keep watch",
    doing: "Keeping watch at Forest Gate",
    done: "kept watch at the gate",
    shelter: true,
    at: p(68, 31),
    look: [
      "Twin timber posts frame the dirt track leading west toward Salt Lick Cafe.",
      "A hanging oil lantern and raised watch deck overlook the jungle canopy.",
    ],
  },
};

export const villagePlaceIds = Object.keys(villagePlaces) as VillagePlaceId[];
export const villagePlaceList = villagePlaceIds.map((id) => villagePlaces[id]);

export type BuildingKind =
  | "hearth"
  | "granary"
  | "workshop"
  | "well"
  | "gate"
  | "hut"
  | "smokehouse"
  | "watchtower";

export type VillageBuilding = {
  id: string;
  kind: BuildingKind;
  name: string;
  at: Point;
  angle: number;
  built: boolean;
  progress: number;
  hp: number;
  maxHp: number;
  shelter: boolean;
  woodNeed?: number;
  stoneNeed?: number;
  woodDone?: number;
  stoneDone?: number;
};

export type ResourceKind = "wood" | "stone" | "herbs" | "crops";

export type ResourceNode = {
  id: string;
  kind: ResourceKind;
  at: Point;
  amount: number;
  max: number;
  regrowAt: number;
};

export type VillageStock = {
  food: number;
  wood: number;
  stone: number;
  water: number;
  herbs: number;
};

export type VillageInvention = {
  id: string;
  name: string;
  by: string;
  at: number;
  effect: string;
};

export type VillageDemographics = {
  births: number;
  deaths: number;
  marriages: number;
};

export type VillageState = {
  name: string;
  center: Point;
  stock: VillageStock;
  buildings: VillageBuilding[];
  nodes: ResourceNode[];
  lastRaid: number;
  lastGuard: number;
  inventions?: VillageInvention[];
  demographics?: VillageDemographics;
};

export function cropSeasonInfo(season: number) {
  // 0 Summer, 1 Rainy, 2 Autumn, 3 Winter
  if (season === 1)
    return { name: "Monsoon Taro", yieldMult: 2, regrowHours: 3.5, sproutColor: "#4ca64a", ripeColor: "#89cb4b" };
  if (season === 2)
    return { name: "Autumn Squash & Wheat", yieldMult: 3, regrowHours: 6, sproutColor: "#b8963c", ripeColor: "#e28a32" };
  if (season === 3)
    return { name: "Frost Turnips", yieldMult: 1, regrowHours: 12, sproutColor: "#6d9c8d", ripeColor: "#b7ccc1" };
  return { name: "Sun Maize", yieldMult: 2, regrowHours: 5, sproutColor: "#63ab3f", ripeColor: "#e6c347" };
}

export function hasInvention(v: { inventions?: VillageInvention[] }, id: string) {
  return (v.inventions ?? []).some((x) => x.id === id);
}

const NODE_SEEDS: { kind: ResourceKind; pts: [number, number][]; max: number }[] = [
  {
    kind: "crops",
    max: 5,
    pts: [
      [93, 34],
      [96, 34],
      [93, 37],
      [96, 37],
      [94, 39],
      [97, 39],
    ],
  },
  {
    kind: "wood",
    max: 8,
    pts: [
      [69, 21],
      [67, 36],
      [69, 43],
      [79, 51],
      [94, 49],
      [98, 23],
      [85, 17],
      [75, 18],
      [102, 29],
      [104, 38],
    ],
  },
  {
    kind: "stone",
    max: 7,
    pts: [
      [71, 52],
      [98, 48],
      [63, 47],
      [61, 18],
    ],
  },
  {
    kind: "herbs",
    max: 5,
    pts: [
      [66, 24],
      [63, 38],
      [79, 53],
      [91, 42],
      [56, 30],
    ],
  },
];

function landSpot(pt: Point): Point {
  if (allowed(pt, "land")) return pt;
  return nearest(pt, grass) ?? villageCenter;
}

export function createVillage(seed: string): VillageState {
  // Timberedge starts from pioneer roots: only the central Hearth and one shelter
  // are standing initially; the remaining village rises step-by-step on screen.
  const buildings: VillageBuilding[] = [
    {
      id: "hearth",
      kind: "hearth",
      name: "Hearth Square",
      at: p(84, 34),
      angle: 0,
      built: true,
      progress: 100,
      hp: 100,
      maxHp: 100,
      shelter: false,
      woodNeed: 4,
      stoneNeed: 6,
      woodDone: 4,
      stoneDone: 6,
    },
    {
      id: "hut-1",
      kind: "hut",
      name: "North Hearth Hut",
      at: p(80, 22),
      angle: 0.2,
      built: true,
      progress: 100,
      hp: 100,
      maxHp: 100,
      shelter: true,
      woodNeed: 10,
      stoneNeed: 5,
      woodDone: 10,
      stoneDone: 5,
    },
    {
      id: "hut-2",
      kind: "hut",
      name: "East Garden Hut",
      at: p(94, 26),
      angle: -0.45,
      built: false,
      progress: 35,
      hp: 35,
      maxHp: 100,
      shelter: false,
      woodNeed: 10,
      stoneNeed: 5,
      woodDone: 3,
      stoneDone: 2,
    },
    {
      id: "granary",
      kind: "granary",
      name: "Village Granary",
      at: p(77, 30),
      angle: 0.25,
      built: false,
      progress: 45,
      hp: 45,
      maxHp: 100,
      shelter: false,
      woodNeed: 8,
      stoneNeed: 4,
      woodDone: 4,
      stoneDone: 2,
    },
    {
      id: "workshop",
      kind: "workshop",
      name: "Timber Yard",
      at: p(74, 40),
      angle: -0.3,
      built: false,
      progress: 25,
      hp: 25,
      maxHp: 100,
      shelter: false,
      woodNeed: 8,
      stoneNeed: 4,
      woodDone: 2,
      stoneDone: 1,
    },
    {
      id: "well",
      kind: "well",
      name: "Stone Well",
      at: p(88, 25),
      angle: 0.1,
      built: false,
      progress: 20,
      hp: 20,
      maxHp: 100,
      shelter: false,
      woodNeed: 4,
      stoneNeed: 8,
      woodDone: 1,
      stoneDone: 2,
    },
    {
      id: "gate",
      kind: "gate",
      name: "Forest Gate",
      at: p(68, 31),
      angle: 1.32,
      built: false,
      progress: 0,
      hp: 0,
      maxHp: 100,
      shelter: false,
      woodNeed: 8,
      stoneNeed: 4,
      woodDone: 0,
      stoneDone: 0,
    },
    {
      id: "hut-3",
      kind: "hut",
      name: "South Trail Hut",
      at: p(89, 45),
      angle: 2.85,
      built: false,
      progress: 0,
      hp: 0,
      maxHp: 100,
      shelter: false,
      woodNeed: 10,
      stoneNeed: 5,
      woodDone: 0,
      stoneDone: 0,
    },
    {
      id: "hut-4",
      kind: "hut",
      name: "West Edge Hut",
      at: p(75, 47),
      angle: 2.25,
      built: false,
      progress: 0,
      hp: 0,
      maxHp: 100,
      shelter: false,
      woodNeed: 10,
      stoneNeed: 5,
      woodDone: 0,
      stoneDone: 0,
    },
  ];

  const nodes: ResourceNode[] = [];
  for (const group of NODE_SEEDS) {
    group.pts.forEach(([x, z], i) => {
      const at = group.kind === "crops" ? p(x, z) : landSpot(p(x, z));
      const initial =
        group.kind === "crops"
          ? Math.max(1, (i * 2 + Math.floor(hash(seed, "crop", i) * 3)) % (group.max + 1))
          : Math.max(
              3,
              Math.round(group.max * (0.72 + 0.28 * hash(seed, group.kind, i))),
            );
      nodes.push({
        id: `${group.kind}-${i + 1}`,
        kind: group.kind,
        at,
        amount: initial,
        max: group.max,
        regrowAt: initial < group.max ? 2400 * (i + 1) : 0,
      });
    });
  }

  return {
    name: "Timberedge",
    center: villageCenter,
    stock: { food: 38, wood: 18, stone: 12, water: 36, herbs: 10 },
    buildings,
    nodes,
    lastRaid: -99999,
    lastGuard: -99999,
    inventions: [],
    demographics: { births: 0, deaths: 0, marriages: 0 },
  };
}

const EXPANSION_BLUEPRINTS: {
  id: string;
  kind: BuildingKind;
  name: string;
  at: [number, number];
  angle: number;
  woodNeed: number;
  stoneNeed: number;
}[] = [
  { id: "smokehouse", kind: "smokehouse", name: "River Smokehouse", at: [71, 25], angle: 0.6, woodNeed: 10, stoneNeed: 6 },
  { id: "hut-5", kind: "hut", name: "Oakshade Hut", at: [96, 44], angle: -1.1, woodNeed: 12, stoneNeed: 6 },
  { id: "watchtower", kind: "watchtower", name: "East Watchtower", at: [99, 29], angle: -1.5, woodNeed: 14, stoneNeed: 7 },
  { id: "hut-6", kind: "hut", name: "Streamview Hut", at: [69, 49], angle: 1.8, woodNeed: 12, stoneNeed: 6 },
  { id: "hut-7", kind: "hut", name: "Meadowside Hut", at: [90, 19], angle: -0.7, woodNeed: 12, stoneNeed: 6 },
];

export function maybeSurveyNextBuilding(v: VillageState, population: number): VillageBuilding | undefined {
  if (v.buildings.some((b) => !b.built)) return undefined;
  const maxAllowed = Math.min(11 + Math.max(0, population - 6), 14);
  if (v.buildings.length >= maxAllowed) return undefined;
  const next = EXPANSION_BLUEPRINTS.find((bp) => !buildingById(v, bp.id));
  if (!next) return undefined;
  const b: VillageBuilding = {
    id: next.id,
    kind: next.kind,
    name: next.name,
    at: landSpot(p(next.at[0], next.at[1])),
    angle: next.angle,
    built: false,
    progress: 0,
    hp: 0,
    maxHp: 100,
    shelter: false,
    woodNeed: next.woodNeed,
    stoneNeed: next.stoneNeed,
    woodDone: 0,
    stoneDone: 0,
  };
  v.buildings.push(b);
  return b;
}

export function inVillage(pt: Point, margin = 0) {
  return dist(pt, villageCenter) <= 22 + margin;
}

export function nearestVillagePlaceId(pt: Point): VillagePlaceId {
  let best: VillagePlaceId = "square",
    d = Infinity;
  for (const id of villagePlaceIds) {
    const v = dist(pt, villagePlaces[id].at);
    if (v < d) {
      d = v;
      best = id;
    }
  }
  return best;
}

export function buildingById(v: VillageState, id: string) {
  return v.buildings.find((b) => b.id === id);
}

export function villageStockCaps(v: VillageState) {
  const granary = buildingById(v, "granary");
  const workshop = buildingById(v, "workshop");
  const gScale = granary?.built ? 0.65 + 0.35 * (granary.hp / granary.maxHp) : 0.65;
  const wScale = workshop?.built ? 0.65 + 0.35 * (workshop.hp / workshop.maxHp) : 0.65;
  const foodBonus = hasInvention(v, "salted-rations") ? 1.25 : 1;
  return {
    food: Math.round(160 * gScale * foodBonus),
    herbs: Math.round(60 * gScale),
    water: hasInvention(v, "rain-cisterns") ? 160 : 120,
    wood: Math.round(150 * wScale),
    stone: Math.round(110 * wScale),
  };
}

export function addVillageStock(
  v: VillageState,
  kind: keyof VillageStock,
  amount: number,
) {
  const cap = villageStockCaps(v)[kind];
  v.stock[kind] = Math.max(0, Math.min(cap, v.stock[kind] + amount));
}

export function villageEnvTick(
  v: VillageState,
  weather: number,
  season: number,
  time: number,
) {
  // Regrow depleted resource nodes over simulated hours according to season & weather.
  const cropInfo = cropSeasonInfo(season);
  const rainBoost = weather === 3 || weather === 4 ? 0.72 : 1;
  for (const node of v.nodes) {
    if (node.amount < node.max && time >= node.regrowAt) {
      node.amount = Math.min(node.max, node.amount + 1);
      const baseH =
        node.kind === "crops"
          ? cropInfo.regrowHours * (hasInvention(v, "sun-irrigation") ? 0.78 : 1)
          : season === 1 || weather === 3
            ? 5
            : season === 3
              ? 11
              : 8;
      node.regrowAt =
        node.amount < node.max ? time + Math.round(baseH * rainBoost * 3600) : 0;
    }
  }

  // Rain Cisterns invention gathers clean water during rainstorms automatically
  if ((weather === 3 || weather === 4) && hasInvention(v, "rain-cisterns")) {
    addVillageStock(v, "water", 1);
  }

  // Storms wear standing buildings gradually; calm days spare builders from pointless loops.
  const wear = weather === 4 ? 0.04 : weather === 3 ? 0.01 : 0.001;
  for (const b of v.buildings) {
    if (b.built && b.hp > 50) {
      b.hp = Math.max(50, Math.round((b.hp - wear) * 100) / 100);
    }
  }
}

export function builtHuts(v: VillageState) {
  return v.buildings.filter((b) => b.kind === "hut" && b.built);
}

export function isGuarded(v: VillageState, time: number) {
  return time - v.lastGuard < 900;
}

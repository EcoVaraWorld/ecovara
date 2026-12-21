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
  | "hut";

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

export type VillageState = {
  name: string;
  center: Point;
  stock: VillageStock;
  buildings: VillageBuilding[];
  nodes: ResourceNode[];
  lastRaid: number;
  lastGuard: number;
};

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
      [61, 22],
      [59, 28],
      [58, 36],
      [61, 44],
      [65, 50],
      [70, 17],
      [66, 20],
      [73, 55],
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
    },
    {
      id: "granary",
      kind: "granary",
      name: "Village Granary",
      at: p(77, 30),
      angle: 0.25,
      built: true,
      progress: 100,
      hp: 100,
      maxHp: 100,
      shelter: true,
    },
    {
      id: "workshop",
      kind: "workshop",
      name: "Timber Yard",
      at: p(74, 40),
      angle: -0.3,
      built: true,
      progress: 100,
      hp: 100,
      maxHp: 100,
      shelter: true,
    },
    {
      id: "well",
      kind: "well",
      name: "Stone Well",
      at: p(88, 25),
      angle: 0.1,
      built: true,
      progress: 100,
      hp: 100,
      maxHp: 100,
      shelter: false,
    },
    {
      id: "gate",
      kind: "gate",
      name: "Forest Gate",
      at: p(68, 31),
      angle: 1.32,
      built: true,
      progress: 100,
      hp: 100,
      maxHp: 100,
      shelter: true,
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
    },
    {
      id: "hut-2",
      kind: "hut",
      name: "East Garden Hut",
      at: p(94, 26),
      angle: -0.45,
      built: true,
      progress: 100,
      hp: 100,
      maxHp: 100,
      shelter: true,
    },
    {
      id: "hut-3",
      kind: "hut",
      name: "South Trail Hut",
      at: p(89, 45),
      angle: 2.85,
      built: true,
      progress: 100,
      hp: 100,
      maxHp: 100,
      shelter: true,
    },
    {
      id: "hut-4",
      kind: "hut",
      name: "West Edge Hut",
      at: p(75, 47),
      angle: 2.25,
      built: false,
      progress: 30,
      hp: 30,
      maxHp: 100,
      shelter: false,
    },
  ];

  const nodes: ResourceNode[] = [];
  for (const group of NODE_SEEDS) {
    group.pts.forEach(([x, z], i) => {
      const at = group.kind === "crops" ? p(x, z) : landSpot(p(x, z));
      const initial = Math.max(
        2,
        Math.round(group.max * (0.75 + 0.25 * hash(seed, group.kind, i))),
      );
      nodes.push({
        id: `${group.kind}-${i + 1}`,
        kind: group.kind,
        at,
        amount: initial,
        max: group.max,
        regrowAt: 0,
      });
    });
  }

  return {
    name: "Timberedge",
    center: villageCenter,
    stock: { food: 48, wood: 30, stone: 18, water: 44, herbs: 12 },
    buildings,
    nodes,
    lastRaid: -99999,
    lastGuard: -99999,
  };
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
  const gScale = granary?.built ? 0.6 + 0.4 * (granary.hp / granary.maxHp) : 0.4;
  const wScale = workshop?.built ? 0.6 + 0.4 * (workshop.hp / workshop.maxHp) : 0.4;
  return {
    food: Math.round(160 * gScale),
    herbs: Math.round(60 * gScale),
    water: 120,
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
  // Regrow depleted resource nodes over simulated hours.
  const regrowHours =
    season === 2 || weather === 3
      ? 5
      : season === 1
        ? 11
        : 8;
  for (const node of v.nodes) {
    if (node.amount < node.max && time >= node.regrowAt) {
      node.amount = Math.min(node.max, node.amount + 1);
      node.regrowAt =
        node.amount < node.max ? time + regrowHours * 3600 : 0;
    }
  }

  // Storms and rain weather standing buildings slowly; builders keep them sound.
  const wear = weather === 4 ? 0.08 : weather === 3 ? 0.025 : 0.004;
  for (const b of v.buildings) {
    if (b.built && b.hp > 20) {
      b.hp = Math.max(20, Math.round((b.hp - wear) * 100) / 100);
    }
  }
}

export function builtHuts(v: VillageState) {
  return v.buildings.filter((b) => b.kind === "hut" && b.built);
}

export function isGuarded(v: VillageState, time: number) {
  return time - v.lastGuard < 900;
}

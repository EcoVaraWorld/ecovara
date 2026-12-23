export type Point = { x: number; z: number };
export const p = (x: number, z: number) => ({ x, z });
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
export const clamp = (n: number, l = 0, h = 1) => Math.min(h, Math.max(l, n));
export function hash(...s: (number | string)[]) {
  let h = 2166136261;
  for (const c of s.join("|")) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const limit = 110;
export const villageCenter = p(84, 34);
export const villageRadius = 21;
export const villagePlateau = 5.4;
export const townCenter = p(126, 34);
export const townPlateau = 5.0;

/** Shortest distance from point (x, z) to line segment a-b. */
export function segmentDist(x: number, z: number, a: Point, b: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    len2 = dx * dx + dz * dz;
  if (!len2) return Math.hypot(x - a.x, z - a.z);
  const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / len2);
  return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
}

/** Distance from the village dirt paths linking Salt Lick, the village square, and Eastern Trail. */
export function villagePathDist(x: number, z: number) {
  return Math.min(
    segmentDist(x, z, p(46, 25), p(68, 31)),
    segmentDist(x, z, p(68, 31), villageCenter),
    segmentDist(x, z, villageCenter, p(84, 61)),
    segmentDist(x, z, villageCenter, p(88, 25)),
    segmentDist(x, z, villageCenter, p(95, 36)),
    segmentDist(x, z, villageCenter, p(74, 40)),
  );
}

/** Distance from the future eastern road stub toward the surveyed Town clearing. */
export function townRoadDist(x: number, z: number) {
  return segmentDist(x, z, p(97, 36), townCenter);
}
export const river = (x: number) =>
  -3 + 4 * Math.sin(x * 0.089) + 2 * Math.sin(x * 0.16);
export const stream = (z: number) => -10 + 2 * Math.sin((z + 14) * 0.13);
export function shore(x: number, z: number) {
  return Math.min(
    Math.abs(z - river(x)) - 3.6,
    Math.hypot(x - 13, (z + 1) * 1.22) - 9.5,
    Math.hypot(x + 55, (z - 50) * 1.15) - 12,
    Math.max(Math.abs(x - stream(z)) - 1.7, z + 6),
    Math.max(Math.abs(x + 55 + Math.sin(z * 0.19) * 3) - 1, z - 46, -z - 3),
  );
}
export function ground(x: number, z: number) {
  const d = shore(x, z),
    h = clamp((Math.hypot(x, z - 8) - 12) / 38);
  const hills =
    4 +
    2.2 * Math.sin(x * 0.13) * Math.cos(z * 0.11) +
    2 * Math.sin(z * 0.071 + x * 0.055);
  const raw =
    clamp(d / 6) *
      (0.72 +
        0.25 * Math.sin(x * 0.32 + z * 0.18) +
        0.21 * Math.cos(0.4 * z) +
        h * h * hills) +
    Math.min(d * 0.35, 0.22) +
    clamp((-14 - z) / 2) * 7 * clamp((13 - Math.abs(x + 10)) / 5);
  const vr = Math.hypot(x - villageCenter.x, z - villageCenter.z);
  if (vr < 25) {
    const k = clamp((25 - vr) / 9);
    const smooth = k * k * (3 - 2 * k);
    return raw + (villagePlateau - raw) * smooth;
  }
  const tr = Math.hypot(x - townCenter.x, z - townCenter.z);
  if (tr < 24) {
    const k = clamp((24 - tr) / 9);
    const smooth = k * k * (3 - 2 * k);
    return raw + (townPlateau - raw) * smooth;
  }
  return raw;
}
export const landmarks = [
  ["Sunleaf Hollow", 0, 10],
  ["Silver Falls", -10, -12],
  ["Lotus Pool", 13, -1],
  ["Bamboo Bend", -36, 17],
  ["Mineral Salt Lick", 46, 25],
  ["Hilltop Slope", -55, 50],
  ["High Rocks", -12, -37],
  ["Turtle Ridge", 29, -32],
  ["Eastern Trail", 84, 61],
  ["Moonwood", -77, -56],
  ["South Shore", 6, 15],
].map(([name, x, z]) => ({ ...p(+x, +z), name: String(name) }));
// The letterbox stands at The Post; visitors' notes wait here for the fox.
export const postPoint = landmarks[landmarks.length - 1];
export function place(a: Point) {
  return nearest(a, landmarks)!.name;
}
export function nearest<T extends Point>(a: Point, items: T[], max = Infinity) {
  let match: T | undefined;
  for (const i of items) {
    const d = dist(a, i);
    if (d < max) {
      max = d;
      match = i;
    }
  }
  return match;
}
export const trees: (Point & { s: number; kind: number })[] = [];
for (let i = 0; i < 2800; i++) {
  const x = hash("tx", i) * 232 - 116,
    z = hash("tz", i) * 232 - 116;
  if (
    shore(x, z) < 1.4 ||
    Math.hypot(x, z - 9) < 8 ||
    (z > -13 && z < 9 && x > -14 && x < 16) ||
    Math.hypot(x - 46, z - 25) < 12 ||
    Math.hypot(x + 11, z + 14) < 6 ||
    Math.hypot(x - villageCenter.x, z - villageCenter.z) < 22 ||
    villagePathDist(x, z) < 1.9
  )
    continue;
  trees.push({
    x,
    z,
    s: 0.58 + hash("scale", i) * 1.15,
    kind: Math.hypot(x + 36, z - 17) < 16 ? 3 : i % 7,
  });
}
// Dense untouched woodland covering the eastern terrain (future Town grounds before clearing)
for (let i = 2800; i < 3360; i++) {
  const x = 110 + hash("tx", i) * 46,
    z = hash("tz", i) * 210 - 105;
  if (shore(x, z) < 1.4 || Math.hypot(x - villageCenter.x, z - villageCenter.z) < 23) continue;
  trees.push({
    x,
    z,
    s: 0.65 + hash("scale", i) * 1.15,
    kind: i % 7 === 3 ? 1 : i % 7,
  });
}
export const pools: Point[] = [],
  banks: Point[] = [],
  grass: Point[] = [];
const blocked = new Set<number>(),
  key = (x: number, z: number) => Math.round(x) + Math.round(z) * 512;
for (const t of trees) blocked.add(key(t.x, t.z));
export type Mode = "land" | "air" | "water" | "both";
const grid = new Map<number, number>();
for (let x = -limit; x <= limit; x++)
  for (let z = -limit; z <= limit; z++) {
    let d = shore(x, z),
      steep =
        Math.abs(ground(x, z - 0.5) - ground(x, z + 0.5)) > 1.1 ||
        Math.abs(ground(x - 0.5, z) - ground(x + 0.5, z)) > 1.1;
    const cell = steep || blocked.has(key(x, z)) ? 0 : d < 0 ? 1 : 2;
    grid.set(key(x, z), cell);
    if (cell === 1 && d < -0.8) pools.push(p(x, z));
    if (cell === 2 && d < 1.1) banks.push(p(x, z));
    if (cell === 2 && d > 1 && x % 3 === 0 && z % 3 === 0) grass.push(p(x, z));
  }
export function allowed(q: Point, m: Mode) {
  if (Math.max(Math.abs(q.x), Math.abs(q.z)) > limit) return false;
  const v = grid.get(key(q.x, q.z));
  return m === "air" || (!!v && (m === "both" || v === (m === "land" ? 2 : 1)));
}
const regions = {
  land: new Map<number, number>(),
  water: new Map<number, number>(),
  both: new Map<number, number>(),
};
for (const mode of ["land", "water", "both"] as const) {
  const map = regions[mode];
  for (const [start, type] of grid) {
    if (
      map.has(start) ||
      !type ||
      (mode !== "both" && type !== (mode === "water" ? 1 : 2))
    )
      continue;
    const stack = [start];
    map.set(start, start);
    while (stack.length) {
      const pos = stack.pop()!;
      for (const delta of [1, -1, 512, -512]) {
        const k = pos + delta,
          v = grid.get(k);
        if (v && (mode === "both" || v === type) && !map.has(k)) {
          map.set(k, start);
          stack.push(k);
        }
      }
    }
  }
}
export function connected(a: Point, b: Point, m: Mode) {
  return (
    m === "air" ||
    regions[m].get(key(a.x, a.z)) === regions[m].get(key(b.x, b.z))
  );
}
function clear(a: Point, b: Point, m: Mode) {
  let n = Math.ceil(dist(a, b) * 2);
  for (let i = 1; i <= n; i++)
    if (
      !allowed(p(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n), m)
    )
      return false;
  return true;
}
// A bounded A* search. Unreachable destinations are declined by the world.
export function route(a: Point, b: Point, m: Mode): Point[] {
  const end = p(Math.round(b.x), Math.round(b.z));
  if (!allowed(end, m) || !connected(a, end, m)) return [];
  if (m === "air" || clear(a, end, m)) return [end];
  type Node = Point & { g: number; f: number; prev?: Node };
  const start = { ...p(Math.round(a.x), Math.round(a.z)), g: 0, f: 0 },
    open: Node[] = [start],
    cost = new Map<number, number>();
  cost.set(key(start.x, start.z), 0);
  for (let tries = 0; open.length && tries < 1600; tries++) {
    let best = 0;
    for (let i = 1; i < open.length; i++)
      if (open[i].f < open[best].f) best = i;
    const cur = open[best];
    open[best] = open[open.length - 1];
    open.pop();
    if (cur.g > (cost.get(key(cur.x, cur.z)) ?? Infinity)) continue;
    if (cur.x === end.x && cur.z === end.z) {
      let v: Node | undefined = cur;
      const out: Point[] = [];
      while (v?.prev) {
        out.push(p(v.x, v.z));
        v = v.prev;
      }
      return out.reverse();
    }
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        if (!i && !j) continue;
        const x = cur.x + i,
          z = cur.z + j,
          t = p(x, z),
          g = cur.g + (i && j ? 1.415 : 1),
          k = key(x, z);
        if (
          g >= (cost.get(k) ?? Infinity) ||
          !allowed(t, m) ||
          (i && j && (!allowed(p(x, cur.z), m) || !allowed(p(cur.x, z), m)))
        )
          continue;
        cost.set(k, g);
        open.push({ ...t, g, f: g + dist(t, end) * 1.1, prev: cur });
      }
  }
  return [];
}

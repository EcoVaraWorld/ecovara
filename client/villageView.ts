import { Batch, PI, transform } from "./art";
import { ground } from "../world/land";
import { year } from "../world/species";
import { villagePlaces, cropSeasonInfo, hasInvention } from "../world/village";
import type { Snapshot, VisibleHuman } from "../world/sim";
import type { VillageBuilding } from "../world/village";
import type { HumanRole } from "../world/human";

const roleColor: Record<HumanRole, string> = {
  watcher: "#3f6982",
  forager: "#c7783c",
  woodcutter: "#5b7d4c",
  herbalist: "#7d5e88",
  builder: "#b88c43",
  hunter: "#964b3c",
};

const skinTones = ["#d6a074", "#c58d62", "#dfb189", "#b77e56"];
const hairTones = ["#241b18", "#3b2922", "#1a1718", "#4d382d"];
const timberDark = "#5e3c24";
const timberMid = "#7c5233";
const thatchLight = "#c29b57";
const thatchDark = "#9d793e";
const wallClay = "#e1d3b7";
const wallPlaster = "#cfc0a1";
const stoneColor = "#7c8175";
const stoneDark = "#5d645b";

export function drawHuman(
  b: Batch,
  h: VisibleHuman,
  y: number,
  t: number,
  worldTime: number,
  detail: boolean,
) {
  const sleeping = h.act === "Sleeping" && !h.moving;
  const sitting =
    !h.moving &&
    ["Resting", "Socializing", "Eating", "Healing"].includes(h.act);
  const working =
    !h.moving &&
    ["Chopping", "Quarrying", "Building", "Tending", "Foraging"].includes(h.act);
  const guarding = ["Guarding", "Defending", "Hunting"].includes(h.act);

  const tunic = roleColor[h.role] ?? "#c7783c";
  const skin = skinTones[h.id % skinTones.length];
  const hair = hairTones[h.id % hairTones.length];
  const pants = "#3c332e";
  const ageS = Math.max(0, worldTime - h.born);
  const scale = ageS < year ? 0.62 : ageS < 14 * year ? 0.78 : 1.02;
  const elder = ageS >= 55 * year;
  const hairCol = elder ? "#d2d6d4" : hair;
  const shelterPose = h.act === "Sheltering" && !h.moving;

  const phase = t * 7.4 + h.id;
  const swing = h.moving ? Math.sin(phase) : 0;

  if (sleeping) {
    // Resting horizontally at the hut
    const root = transform(h.x, y + 0.14, h.z, 0, h.angle, 0, scale);
    b.parent = root;
    b.add("box", tunic, 0, 0.08, 0, 0.34, 0.18, 0.56);
    b.add("box", pants, 0, 0.06, -0.42, 0.28, 0.14, 0.44);
    b.add("soft", skin, 0, 0.12, 0.42, 0.13, 0.12, 0.13);
    b.add("round", hairCol, 0, 0.15, 0.45, 0.135, 0.11, 0.13);
    return;
  }

  const hipY = sitting ? 0.36 : shelterPose ? 0.64 : 0.74 + (h.moving ? Math.abs(swing) * 0.035 : 0);
  const root = transform(h.x, y, h.z, 0, h.angle, 0, scale);
  const torso = transform(
    0,
    hipY,
    0,
    working ? 0.24 + Math.sin(t * 6 + h.id) * 0.12 : shelterPose ? 0.22 : sitting ? 0.08 : 0,
    0,
    0,
    1,
    root,
  );
  b.parent = torso;

  // Torso (+ female shawl & flared tunic skirt silhouette)
  b.add("box", tunic, 0, 0.24, 0, 0.34, 0.48, 0.2);
  if (h.female) {
    b.add("cone", tunic, 0, 0.02, 0, 0.26, 0.34, 0.2, 0, PI / 4);
    b.add("box", "#e8cf9d", 0, 0.44, 0, 0.36, 0.07, 0.22); // woven shoulder shawl
  }
  b.add("box", "#4c3525", 0, 0.04, 0, 0.35, 0.07, 0.21); // belt

  // Head + hair (+ long bun/braids for women)
  b.parent = transform(
    0,
    0.58,
    0,
    working ? 0.15 : shelterPose ? 0.18 : 0,
    h.moving ? 0 : Math.sin(t * 0.9 + h.id) * 0.16,
    0,
    1,
    torso,
  );
  b.add(detail ? "soft" : "round", skin, 0, 0.07, 0, 0.135, 0.145, 0.135);
  b.add("round", hairCol, 0, 0.12, -0.02, 0.14, 0.11, 0.14);
  if (h.female) {
    b.add("round", hairCol, 0, 0.08, -0.14, 0.085, 0.09, 0.085); // hair bun
    b.add("stem", hairCol, -0.09, -0.02, -0.09, 0.032, 0.16, 0.032);
    b.add("stem", hairCol, 0.09, -0.02, -0.09, 0.032, 0.16, 0.032);
  }
  if (h.role === "forager" || h.role === "builder") {
    b.add("cone", thatchLight, 0, 0.21, 0, 0.24, 0.1, 0.24);
  }
  if (detail) {
    const blink = (t + h.id) % 4.7 < 0.12;
    for (const s of [-1, 1]) {
      b.add("ball", "#201b20", s * 0.052, 0.075, 0.125, 0.017, blink ? 0.005 : 0.017, 0.014);
    }
  }

  // Arms
  for (const s of [-1, 1]) {
    const armSwing = h.carrying
      ? -0.95
      : working
        ? s === 1
          ? -1.1 + Math.sin(t * 7 + h.id) * 0.65
          : -0.45
        : guarding && s === 1
          ? -0.7
          : -swing * s * 0.65;
    b.parent = transform(s * 0.22, 0.43, 0, armSwing, 0, s * 0.06, 1, torso);
    b.add("stem", tunic, 0, -0.1, 0, 0.058, 0.2, 0.058);
    b.add("stem", skin, 0, -0.28, 0, 0.048, 0.22, 0.048);

    // Role-authentic tools (only when empty-handed so carried wood/stone isn't mixed with tools)
    if (s === 1 && guarding) {
      b.line(timberDark, 0, -0.35, -0.05, 0, 0.45, 0.28, 0.024, "rod");
      if (h.act === "Defending") {
        b.add("ball", "#ffaa3b", 0, 0.48, 0.3, 0.07, 0.09, 0.07);
      }
    } else if (s === 1 && !h.carrying && h.act === "Chopping") {
      // Woodcutter steel axe: slim handle + wedge iron axe head & shiny cutting edge
      b.line("#4d311e", 0, -0.31, 0, 0, -0.36, 0.42, 0.019, "rod");
      b.add("box", "#bcc6cf", 0, -0.4, 0.39, 0.035, 0.14, 0.11);
      b.add("box", "#edf3f7", 0, -0.42, 0.44, 0.02, 0.15, 0.03);
    } else if (s === 1 && !h.carrying && h.act === "Quarrying") {
      // Stone miner iron pickaxe: long grip + curved twin-spike steel head
      b.line("#6e533c", 0, -0.32, 0, 0, -0.35, 0.44, 0.019, "rod");
      b.add("box", "#667480", 0, -0.35, 0.42, 0.32, 0.045, 0.05);
      b.add("cone", "#9aa8b4", -0.18, -0.35, 0.4, 0.045, 0.12, 0.045, 0, 0, PI / 2);
      b.add("cone", "#9aa8b4", 0.18, -0.35, 0.4, 0.045, 0.12, 0.045, 0, 0, -PI / 2);
    } else if (s === 1 && !h.carrying && h.act === "Building") {
      // Builder carpenter mallet/hammer
      b.line(timberMid, 0, -0.31, 0, 0, -0.34, 0.32, 0.02, "rod");
      b.add("box", "#8c969f", 0, -0.34, 0.32, 0.055, 0.1, 0.085);
    } else if (s === 1 && !h.carrying && h.act === "Tending") {
      // Farmer garden hoe
      b.line("#6e533c", 0, -0.3, 0, 0, -0.36, 0.4, 0.017, "rod");
      b.add("box", "#8d98a1", 0, -0.4, 0.38, 0.14, 0.06, 0.025, 0.45);
    }
  }

  // Carried goods in front of chest
  if (h.carrying) {
    b.parent = torso;
    const kind = h.carrying.kind;
    if (kind === "wood") {
      b.add("rod", timberMid, 0, 0.24, 0.22, 0.075, 0.42, 0.075, 0, 0, PI / 2);
      b.add("rod", timberDark, 0, 0.33, 0.2, 0.068, 0.4, 0.068, 0, 0, PI / 2);
    } else if (kind === "stone") {
      b.add("round", stoneColor, 0, 0.24, 0.22, 0.14, 0.12, 0.14);
    } else if (kind === "herbs") {
      b.add("ball", "#5c9443", 0, 0.24, 0.22, 0.14, 0.11, 0.14);
    } else {
      b.add("stem", "#be8946", 0, 0.22, 0.22, 0.14, 0.16, 0.14);
      b.add("ball", "#f08134", 0, 0.31, 0.22, 0.09, 0.06, 0.09);
    }
  }

  // Legs
  for (const s of [-1, 1]) {
    const legRot = sitting ? -1.35 : swing * s * 0.68;
    b.parent = transform(s * 0.095, 0, 0, legRot, 0, 0, 1, torso);
    b.add("stem", pants, 0, -0.18, 0, 0.068, 0.36, 0.068);
    b.add("stem", "#533b2a", 0, -0.5, 0, 0.056, 0.32, 0.056);
    b.add("box", "#362519", 0, -0.68, 0.04, 0.09, 0.07, 0.16);
  }
}

function drawConstructionSite(
  b: Batch,
  fx: Batch,
  bld: VillageBuilding,
  t: number,
) {
  const pct = Math.max(0, Math.min(1, bld.progress / 100));
  const wHalf = bld.kind === "gate" ? 0.8 : bld.kind === "well" ? 1.0 : 1.42;
  const zHalf = bld.kind === "gate" ? 2.15 : bld.kind === "well" ? 1.0 : 1.22;

  // Stage 1 (0%+): corner survey stakes & taut builder twine + stacked base stone/timber
  for (let i = 0; i < 4; i++) {
    const sx = i < 2 ? -wHalf - 0.15 : wHalf + 0.15;
    const sz = i === 0 || i === 3 ? -zHalf - 0.15 : zHalf + 0.15;
    b.add("stem", timberDark, sx, 0.36, sz, 0.055, 0.72, 0.055);
    if (pct < 0.25) {
      fx.add("box", "#f2cb66", sx, 0.68, sz, 0.13, 0.09, 0.05);
    }
  }
  b.line("#c2a875", -wHalf - 0.15, 0.52, -zHalf - 0.15, wHalf + 0.15, 0.52, -zHalf - 0.15, 0.02, "rod");
  b.line("#c2a875", wHalf + 0.15, 0.52, -zHalf - 0.15, wHalf + 0.15, 0.52, zHalf + 0.15, 0.02, "rod");
  b.line("#c2a875", wHalf + 0.15, 0.52, zHalf + 0.15, -wHalf - 0.15, 0.52, zHalf + 0.15, 0.02, "rod");
  b.line("#c2a875", -wHalf - 0.15, 0.52, zHalf + 0.15, -wHalf - 0.15, 0.52, -zHalf - 0.15, 0.02, "rod");

  // Material stack on site edge while work is underway
  b.add("rod", timberMid, -wHalf - 0.65, 0.12, 0.2, 0.11, 1.05, 0.11, 0, 0.2, PI / 2);
  b.add("round", stoneColor, wHalf + 0.55, 0.18, -0.3, 0.28, 0.22, 0.26);

  if (pct < 0.14) {
    // Freshly cleared foundation earth & initial border stones
    b.add("box", stoneDark, 0, 0.05, 0, wHalf * 1.85, 0.1, zHalf * 1.85);
    return;
  }

  // Stage 2 (15%+): masonry plinth & timber scaffolding posts + ladder
  b.add("box", stoneDark, 0, 0.11, 0, wHalf * 2.05, 0.22, zHalf * 2.05);
  const frameH = Math.min(1.85, 0.65 + pct * 1.55);
  for (const sx of [-wHalf * 0.94, wHalf * 0.94]) {
    for (const sz of [-zHalf * 0.94, zHalf * 0.94]) {
      b.add("stem", timberDark, sx, frameH * 0.5 + 0.12, sz, 0.1, frameH, 0.1);
    }
  }
  // Scaffold planks & leaning ladder
  b.add("box", timberMid, wHalf + 0.32, Math.min(1.15, frameH * 0.65), 0, 0.36, 0.08, zHalf * 1.7);
  b.line(timberMid, wHalf + 0.72, 0.04, 0.4, wHalf + 0.28, frameH * 0.78, 0.4, 0.03, "rod");
  b.line(timberMid, wHalf + 0.72, 0.04, 0.85, wHalf + 0.28, frameH * 0.78, 0.85, 0.03, "rod");

  // Stage 3 (42%+): rising earthen walls or stone well cylinder inside framing
  if (pct >= 0.4) {
    const wallFrac = Math.min(1, (pct - 0.35) / 0.45);
    if (bld.kind === "well") {
      b.add("stem", stoneColor, 0, 0.35 * wallFrac + 0.1, 0, 0.95, 0.7 * wallFrac, 0.95);
    } else if (bld.kind === "gate") {
      b.add("box", timberDark, 0, 1.9 * wallFrac + 0.5, 0, 0.24, 0.2, 4.4);
    } else {
      const h = (bld.kind === "watchtower" ? 2.6 : 1.5) * wallFrac;
      b.add("box", wallPlaster, 0, 0.22 + h * 0.5, 0, wHalf * 1.85, h, zHalf * 1.8);
    }
  }

  // Stage 3b (55%+): roof rafters framing across top ridge
  if (pct >= 0.55) {
    const beamH = bld.kind === "watchtower" ? 3.05 : bld.kind === "granary" ? 2.4 : 1.95;
    b.line(timberMid, -wHalf * 0.9, beamH, 0, wHalf * 0.9, beamH, 0, 0.06, "rod");
    b.line(timberMid, 0, beamH, -zHalf * 0.85, 0, beamH, zHalf * 0.85, 0.06, "rod");
  }

  // Stage 4 (70%+): visible roof ridge & partial thatching taking shape
  if (pct >= 0.7) {
    const roofFrac = Math.max(0.45, Math.min(1, (pct - 0.6) / 0.4));
    if (bld.kind === "well") {
      b.add("cone", thatchDark, 0, 2.18, 0, 1.38 * roofFrac, 0.78 * roofFrac, 1.38 * roofFrac, 0, PI / 4);
    } else {
      const rY = bld.kind === "watchtower" ? 3.55 : bld.kind === "granary" ? 2.75 : 2.32;
      b.add("cone", thatchDark, 0, rY, 0, wHalf * 1.68 * (0.72 + 0.28 * roofFrac), 1.4 * roofFrac, zHalf * 1.78 * (0.72 + 0.28 * roofFrac), 0, PI / 4);
    }
  }
  // Subtle work gleam on unfinished active plot
  const pulse = 0.06 + 0.02 * Math.sin(t * 3);
  fx.add("ball", "#ffcf6a", -wHalf - 0.65, 0.36, 0.2, pulse, pulse, pulse);
}

export function drawVillage(
  b: Batch,
  fx: Batch,
  village: Snapshot["village"],
  t: number,
  daylight: number,
  season = 0,
  selectedBuildingId?: string | null,
  humans: VisibleHuman[] = [],
) {
  const nightGlow = daylight < 0.55 || season === 3;
  const braziers = hasInvention(village, "hearth-braziers");
  const cropInfo = cropSeasonInfo(season);
  const seasonTreePalette =
    [
      ["#457d32", "#5d993e", "#76b04b"],
      ["#2d692f", "#3e8037", "#529943"],
      ["#c45b22", "#df8a2a", "#ebb83d"],
      ["#648078", "#8ca8a0", "#bccfd0"],
    ][season] ?? ["#457d32", "#5d993e", "#76b04b"];

  // Render village buildings (every non-hearth building rises step-by-step until built)
  for (const bld of village.buildings) {
    const y = ground(bld.at.x, bld.at.z);
    fx.parent = b.parent = transform(bld.at.x, y, bld.at.z, 0, bld.angle, 0, 1);

    if (selectedBuildingId && bld.id === selectedBuildingId) {
      const ringScale = 1 + 0.04 * Math.sin(t * 4);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * PI * 2;
        fx.add(
          "box",
          "#ffd86e",
          bld.at.x + Math.cos(a) * 2.55 * ringScale,
          y + 0.06,
          bld.at.z + Math.sin(a) * 2.55 * ringScale,
          0.32,
          0.05,
          0.11,
          0,
          -a + PI / 2,
        );
      }
    }

    if (bld.kind !== "hearth" && !bld.built) {
      drawConstructionSite(b, fx, bld, t);
      continue;
    }

    if (bld.kind === "hearth") {
      // Stone paving + firepit + benches + notice post
      b.add("stem", stoneDark, 0, 0.03, 0, 2.3, 0.07, 2.3);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * PI * 2;
        b.add("round", stoneColor, Math.cos(a) * 0.85, 0.12, Math.sin(a) * 0.85, 0.24, 0.18, 0.24);
      }
      b.add("rod", timberDark, 0, 0.14, 0, 0.14, 0.9, 0.14, 0.4, 0.4, PI / 2);
      b.add("rod", timberDark, 0, 0.14, 0, 0.14, 0.9, 0.14, 0.4, -0.6, PI / 2);

      // 4 log benches around the square
      for (let i = 0; i < 4; i++) {
        const a = i * (PI / 2) + 0.45;
        const bx = Math.cos(a) * 2.55,
          bz = Math.sin(a) * 2.55;
        b.add("rod", timberMid, bx, 0.28, bz, 0.18, 1.35, 0.18, 0, a, PI / 2);
        b.add("stem", timberDark, bx * 0.95, 0.14, bz * 0.95, 0.1, 0.28, 0.1);
      }

      // Carved village notice post (planks + painted direction arrows + roof cap)
      b.add("stem", timberDark, 2.8, 0.92, -1.6, 0.1, 1.85, 0.1);
      b.add("box", timberMid, 2.8, 1.54, -1.6, 0.84, 0.56, 0.08, 0, -0.35);
      b.add("box", "#6a8f49", 2.82, 1.62, -1.56, 0.66, 0.12, 0.03, 0, -0.35);
      b.add("box", "#d9b05b", 2.82, 1.43, -1.56, 0.62, 0.12, 0.03, 0, -0.35);
      b.add("box", thatchDark, 2.8, 1.88, -1.6, 0.94, 0.1, 0.24, 0, -0.35);

      // Animated fire & rising smoke puffs
      fx.parent = b.parent = transform(bld.at.x, y, bld.at.z, 0, 0, 0, 1);
      const flicker = 1 + 0.22 * Math.sin(t * 9.5);
      fx.add("cone", "#ff6d1f", 0, 0.42, 0, 0.34, 0.6 * flicker, 0.34);
      fx.add("cone", "#ffcf52", 0.04, 0.36, -0.03, 0.22, 0.42 * flicker, 0.22);
      for (let i = 0; i < 4; i++) {
        const life = (t * 0.35 + i * 0.25) % 1;
        const s = 0.16 + life * 0.28;
        fx.add(
          "ball",
          "#c7d2ce",
          Math.sin(t * 1.4 + i) * 0.22 * life,
          1 + life * 3.1,
          Math.cos(t * 1.1 + i) * 0.18 * life,
          s,
          s * 0.85,
          s,
        );
      }
      continue;
    }

    if (bld.kind === "well") {
      // Stone well rim, timber frame, little roof, trough
      b.add("stem", stoneColor, 0, 0.35, 0, 0.95, 0.7, 0.95);
      b.add("stem", "#237f78", 0, 0.65, 0, 0.72, 0.12, 0.72);
      for (const s of [-1, 1]) {
        b.add("stem", timberDark, s * 0.85, 1.05, 0, 0.09, 2.1, 0.09);
      }
      b.add("rod", timberMid, 0, 1.75, 0, 0.07, 1.85, 0.07, 0, 0, PI / 2);
      b.add("cone", thatchDark, 0, 2.28, 0, 1.38, 0.75, 1.38, 0, PI / 4);
      b.add("box", stoneDark, 1.45, 0.22, 0.3, 0.85, 0.34, 0.5);
      b.add("box", "#329a90", 1.45, 0.35, 0.3, 0.7, 0.1, 0.36);
      continue;
    }

    if (bld.kind === "granary") {
      // Raised stilt storehouse + visible stock baskets/crates scaled by village food & herbs
      for (const sx of [-1.25, 1.25])
        for (const sz of [-1, 1])
          b.add("stem", timberDark, sx, 0.35, sz, 0.14, 0.7, 0.14);
      b.add("box", timberMid, 0, 0.72, 0, 3.1, 0.18, 2.6);
      b.add("box", wallPlaster, 0, 1.55, 0, 2.75, 1.5, 2.2);
      b.add("box", timberDark, 0, 1.35, 1.12, 0.72, 1.1, 0.08);
      b.add("cone", thatchLight, 0, 2.95, 0, 2.45, 1.45, 2.45, 0, PI / 4);
      const foodPacks = Math.min(5, Math.ceil((village.stock?.food ?? 0) / 24));
      for (let i = 0; i < foodPacks; i++) {
        b.add("round", i % 2 ? "#b87948" : "#a9603a", -1.45 + (i % 3) * 0.42, 0.23, 1.38 + Math.floor(i / 3) * 0.36, 0.22, 0.3, 0.22);
      }
      if ((village.stock?.herbs ?? 0) > 4) {
        b.add("ball", "#5c9443", 1.15, 0.22, 1.4, 0.24, 0.18, 0.24);
      }
      continue;
    }

    if (bld.kind === "workshop") {
      // Open-sided timber yard + dynamic log stacks & stone blocks scaled to live stock
      for (const sx of [-1.5, 1.5])
        for (const sz of [-1.1, 1.1])
          b.add("stem", timberDark, sx, 1.05, sz, 0.12, 2.1, 0.12);
      b.add("box", thatchDark, 0, 2.2, 0, 3.6, 0.22, 2.8, 0.14, 0, 0);
      b.add("box", timberMid, -0.7, 0.65, 0.4, 1.4, 0.14, 0.65);
      const logs = Math.min(6, Math.max(1, Math.ceil((village.stock?.wood ?? 0) / 14)));
      for (let i = 0; i < logs; i++) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        b.add("rod", row % 2 ? timberMid : timberDark, 0.72 + col * 0.32, 0.16 + row * 0.2, -0.35, 0.12, 1.32, 0.12, 0, 0, PI / 2);
      }
      const stones = Math.min(3, Math.max(1, Math.ceil((village.stock?.stone ?? 0) / 18)));
      for (let i = 0; i < stones; i++) {
        b.add("box", i % 2 ? stoneDark : stoneColor, 0.85 + i * 0.44, 0.24, 0.72, 0.42, 0.38, 0.42);
      }
      continue;
    }

    if (bld.kind === "smokehouse") {
      // Stone plinth, timber smokehouse cabin, chimney pipe + warm smoke drift
      b.add("box", stoneDark, 0, 0.16, 0, 2.6, 0.32, 2.3);
      b.add("box", timberDark, 0, 0.98, 0, 2.25, 1.35, 1.95);
      b.add("cone", thatchDark, 0, 2.25, 0, 1.95, 1.2, 1.95, 0, PI / 4);
      b.add("stem", stoneColor, 0.65, 2.2, -0.5, 0.22, 1.35, 0.22);
      b.add("box", timberMid, 0, 0.82, 1.0, 0.62, 1.15, 0.08);
      fx.parent = b.parent = transform(bld.at.x, y, bld.at.z, 0, 0, 0, 1);
      for (let i = 0; i < 3; i++) {
        const life = (t * 0.28 + i * 0.33) % 1;
        const s = 0.14 + life * 0.24;
        fx.add("ball", "#b7c4c2", 0.5 + Math.sin(t + i) * 0.16, 2.95 + life * 2.1, -0.45, s, s * 0.85, s);
      }
      continue;
    }

    if (bld.kind === "watchtower") {
      // Tall 4-post timber lookout tower with lookout deck & lantern beacon
      for (const sx of [-1.05, 1.05])
        for (const sz of [-1.05, 1.05])
          b.add("stem", timberDark, sx, 2.0, sz, 0.12, 4.0, 0.12);
      b.add("box", timberMid, 0, 2.75, 0, 2.55, 0.16, 2.55);
      b.add("box", wallPlaster, 0, 3.3, 0, 2.35, 0.85, 2.35);
      b.add("cone", thatchDark, 0, 4.55, 0, 2.15, 1.25, 2.15, 0, PI / 4);
      fx.add("ball", nightGlow ? "#ffd268" : "#ffe69e", 0, 3.92, 1.18, 0.14, 0.18, 0.14);
      continue;
    }

    if (bld.kind === "gate") {
      // Twin forest-edge gateposts spanning the track, watch platform beside the gate, and lantern
      for (const sz of [-2.1, 2.1]) {
        b.add("stem", timberDark, 0, 1.55, sz, 0.16, 3.1, 0.16);
      }
      b.add("stem", timberMid, -0.95, 0.9, 2.1, 0.11, 1.8, 0.11);
      b.add("stem", timberMid, -0.95, 0.9, 3.1, 0.11, 1.8, 0.11);
      b.add("stem", timberMid, 0, 0.9, 3.1, 0.11, 1.8, 0.11);
      b.add("box", timberMid, -0.48, 1.8, 2.6, 1.35, 0.14, 1.35); // side watch deck
      b.add("box", timberDark, 0, 3.05, 0, 0.28, 0.24, 4.6); // overhead crossbeam
      b.add("cone", thatchDark, -0.48, 2.82, 2.6, 1.25, 0.72, 1.25, 0, PI / 4);
      if (nightGlow) {
        fx.add("ball", "#ffd268", 0.15, 2.66, 0, 0.17, 0.22, 0.17);
      } else {
        b.add("box", "#4c514f", 0.15, 2.66, 0, 0.16, 0.24, 0.16);
      }
      continue;
    }

    // Huts (hut-1..hut-4): show construction scaffolding if !built
    if (!bld.built) {
      const pct = Math.max(0.15, bld.progress / 100);
      for (const sx of [-1.35, 1.35])
        for (const sz of [-1.15, 1.15])
          b.add("stem", timberDark, sx, 0.9 * pct, sz, 0.11, 1.8 * pct, 0.11);
      if (pct > 0.35) {
        b.add("box", wallPlaster, 0, 0.55 * pct, 0, 2.6, 1.05 * pct, 2.2);
      }
      if (pct > 0.7) {
        b.add("cone", thatchDark, 0, 1.85, 0, 2.1, 0.95, 2.1, 0, PI / 4);
      }
      continue;
    }

    // Standing cottage / hut
    b.add("box", stoneDark, 0, 0.12, 0, 3.15, 0.24, 2.75);
    b.add("box", wallClay, 0, 1.02, 0, 2.85, 1.6, 2.45);
    for (const sx of [-1.42, 1.42])
      for (const sz of [-1.22, 1.22])
        b.add("stem", timberDark, sx, 1.02, sz, 0.1, 1.65, 0.1);
    b.add("cone", thatchLight, 0, 2.58, 0, 2.55, 1.62, 2.55, 0, PI / 4);
    b.add("box", timberDark, 0, 0.85, 1.24, 0.66, 1.25, 0.08);
    const occupied = humans.some(
      (h) =>
        !h.moving &&
        (h.act === "Sheltering" || h.act === "Sleeping") &&
        Math.hypot(h.x - bld.at.x, h.z - bld.at.z) <= 1.65,
    );
    if (nightGlow || braziers || occupied) {
      fx.add("box", "#ffc15a", 0.85, 1.12, 1.24, 0.36, 0.34, 0.06);
      fx.add("box", "#ffc15a", -0.85, 1.12, 1.24, 0.36, 0.34, 0.06);
      if (braziers) {
        fx.add("ball", "#ff842c", 1.7, 0.32, 1.2, 0.16, 0.18, 0.16);
      }
    } else {
      b.add("box", "#5c4a3c", 0.85, 1.12, 1.24, 0.36, 0.34, 0.06);
      b.add("box", "#5c4a3c", -0.85, 1.12, 1.24, 0.36, 0.34, 0.06);
    }
  }
  fx.parent = transform(0, 0, 0);

  // Split-rail garden fence around Edge Gardens
  const gx = villagePlaces.garden.at.x,
    gz = villagePlaces.garden.at.z;
  const gy = ground(gx, gz);
  b.parent = transform(gx, gy, gz, 0, 0, 0, 1);
  for (let i = -2; i <= 2; i++) {
    b.add("stem", timberMid, i * 1.9, 0.34, -3.5, 0.07, 0.68, 0.07);
    b.add("stem", timberMid, i * 1.9, 0.34, 4.5, 0.07, 0.68, 0.07);
  }
  b.add("rod", timberMid, 0, 0.45, -3.5, 0.045, 7.7, 0.045, 0, 0, PI / 2);
  b.add("rod", timberMid, 0, 0.45, 4.5, 0.045, 7.7, 0.045, 0, 0, PI / 2);

  // Resource nodes (crops, timber piles, stone outcrops, herb tufts)
  for (const node of village.nodes) {
    const ny = ground(node.at.x, node.at.z);
    const ratio = node.amount / Math.max(1, node.max);
    b.parent = transform(node.at.x, ny, node.at.z, 0, 0, 0, 1);
    if (node.kind === "crops") {
      const cropIdx = Number(node.id.split("-")[1] ?? 1) - 1;
      const isFruit = node.variety === "fruit" || cropIdx >= 4;
      if (isFruit) {
        // Orchard fruit bush / dwarf fruit tree plot inside Edge Gardens (round/ball use radius in units)
        b.add("round", season === 3 ? "#5a534a" : "#4a3622", 0, 0.06, 0, 0.85, 0.08, 0.8);
        for (const [cx, cz] of [[-0.64, -0.56], [0.64, -0.56], [-0.64, 0.56], [0.64, 0.56]]) {
          b.add("stem", timberDark, cx, 0.16, cz, 0.05, 0.32, 0.05);
        }
        if (node.amount === 0 && node.regrowAt > 0) {
          b.add("ball", "#7f9c54", 0, 0.18, 0, 0.1, 0.09, 0.1);
        } else if (node.amount > 0) {
          const trunkH = 0.42 + 0.44 * ratio;
          b.add("stem", timberDark, 0, trunkH * 0.5, 0, 0.11, trunkH, 0.11);
          const sway = Math.sin(t * 1.6 + node.at.x) * 0.025;
          const bushR = 0.34 + 0.24 * ratio;
          const cy = trunkH + bushR * 0.55;
          const rOut = bushR * 1.04;
          const leafC = node.amount >= node.max ? "#3f8737" : cropInfo.sproutColor;
          b.add("round", leafC, sway, cy, 0, bushR * 1.05, bushR * 0.85, bushR * 1.02);
          b.add("ball", "#579e43", -0.14 + sway, cy + bushR * 0.32, 0.1, bushR * 0.65, bushR * 0.58, bushR * 0.65);
          if (node.amount >= 2 && node.amount < 4) {
            for (const [bx, by, bz] of [
              [-rOut * 0.85, cy + bushR * 0.1, rOut * 0.55],
              [rOut * 0.85, cy + bushR * 0.15, -rOut * 0.45],
              [0, cy + bushR * 0.36, rOut * 0.86],
              [rOut * 0.55, cy - bushR * 0.1, rOut * 0.78],
            ]) {
              b.add("ball", "#fff1de", bx + sway, by, bz, 0.075, 0.075, 0.075);
            }
          }
          if (node.amount >= 3) {
            const fruits = node.amount >= node.max ? 6 : node.amount >= 4 ? 5 : 3;
            const spots: [number, number, number][] = [
              [-rOut * 0.92, cy - bushR * 0.1, rOut * 0.48],
              [rOut * 0.92, cy + bushR * 0.06, rOut * 0.46],
              [0, cy + bushR * 0.14, rOut],
              [-rOut * 0.72, cy + bushR * 0.14, -rOut * 0.72],
              [rOut * 0.72, cy - bushR * 0.08, -rOut * 0.72],
              [0, cy - bushR * 0.12, -rOut],
            ];
            for (let f = 0; f < fruits; f++) {
              const [fxp, fyp, fzp] = spots[f]!;
              b.add("ball", cropInfo.fruitColor, fxp + sway, fyp, fzp, 0.11, 0.11, 0.11);
            }
          }
        }
      } else {
        // Raised seasonal vegetable bed (Sun Maize, Monsoon Taro, Autumn Squash, Frost Turnips & Carrots)
        b.add("box", season === 3 ? "#5e574e" : "#4e3924", 0, 0.07, 0, 1.75, 0.14, 1.3);
        for (const r of [-0.36, 0, 0.36]) {
          b.add("box", "#3e2c1b", 0, 0.14, r, 1.6, 0.04, 0.16);
        }
        if (node.amount === 0 && node.regrowAt > 0) {
          for (const ox of [-0.48, 0, 0.48]) {
            b.add("ball", "#7cb356", ox, 0.18, 0, 0.07, 0.06, 0.07);
          }
        } else if (node.amount > 0) {
          const ripe = node.amount >= node.max;
          const h = ripe ? (season === 3 ? 0.44 : 0.72) : 0.2 + 0.42 * ratio;
          const c1 = ripe ? cropInfo.ripeColor : cropInfo.sproutColor;
          for (const ox of [-0.52, 0, 0.52]) {
            const sway = Math.sin(t * 2.1 + ox + node.at.x) * (ripe ? 0.07 : 0.025);
            b.add("leaf", c1, ox, 0.15, -0.26, 0.24, h, 0.25, 0.3 + sway, ox * 2);
            b.add("leaf", cropInfo.sproutColor, ox, 0.15, 0.22, 0.24, h, 0.25, 0.3 + sway, ox * 2 + 1);
            if (node.amount >= 3) {
              if (season === 0) {
                b.add("stem", "#f2c94c", ox, 0.42, 0, 0.08, 0.26, 0.08);
                b.add("ball", "#dc4b34", ox + 0.14, 0.23, 0.18, 0.09, 0.09, 0.09);
              } else if (season === 1) {
                b.add("round", "#68b849", ox, 0.26, 0, 0.18, 0.12, 0.18);
              } else if (season === 2) {
                b.add("ball", "#e37e24", ox, 0.21, 0, 0.16, 0.13, 0.16);
              } else {
                // Winter Frost Turnips, Cabbages & bright root bulbs
                b.add("round", "#92cca4", ox, 0.21, -0.14, 0.16, 0.13, 0.16);
                b.add("ball", ox === 0 ? "#c88ec9" : "#e8782c", ox, 0.19, 0.16, 0.1, 0.11, 0.1);
              }
            }
          }
        }
      }
    } else if (node.kind === "wood") {
      // Standing living seasonal trees when amount >= 4, felled log + stump when chopped low, sprout when 0
      if (node.amount >= 4) {
        const treeScale = 0.88 + 0.24 * ratio;
        b.add("stem", timberDark, 0, 1.45 * treeScale, 0, 0.28, 2.9 * treeScale, 0.28);
        const sway = Math.sin(t * 1.4 + node.at.x) * 0.04;
        b.add("round", seasonTreePalette[0], sway, 3.25 * treeScale, 0, 1.55 * treeScale, 1.15 * treeScale, 1.5 * treeScale);
        b.add("ball", seasonTreePalette[1], -0.42 + sway, 3.75 * treeScale, 0.35, 1.05 * treeScale, 0.9 * treeScale, 1.05 * treeScale);
        b.add("ball", seasonTreePalette[2], 0.38 + sway, 3.85 * treeScale, -0.32, 0.95 * treeScale, 0.82 * treeScale, 0.95 * treeScale);
      } else {
        // Chopped tree stump + pale inner heartwood + felled logs when > 0
        b.add("stem", timberDark, 0, 0.22, 0, 0.32, 0.44, 0.32);
        b.add("stem", "#c8ab7b", 0, 0.44, 0, 0.26, 0.04, 0.26);
        if (node.amount > 0) {
          const logs = Math.max(1, node.amount);
          for (let i = 0; i < logs; i++) {
            b.add("rod", timberMid, 0.72, 0.14 + i * 0.19, (i % 2) * 0.18, 0.13, 1.35, 0.13, 0, 0.45, PI / 2);
          }
        } else {
          // Tiny sapling shoot regrowing beside stump
          b.add("leaf", "#6fae43", 0.32, 0.05, 0.15, 0.16, 0.34, 0.16, 0.3, 0.5);
        }
      }
    } else if (node.kind === "stone") {
      const s = 0.32 + 0.45 * ratio;
      b.add("round", stoneColor, 0, s * 0.5, 0, s * 1.2, s * 0.85, s);
      if (node.amount > 2) {
        b.add("round", stoneDark, 0.55, s * 0.35, 0.3, s * 0.7, s * 0.55, s * 0.65);
      }
    } else if (node.kind === "herbs" && node.amount > 0) {
      const s = 0.25 + 0.35 * ratio;
      for (let i = 0; i < 4; i++) {
        b.add("leaf", "#4d8d4a", 0, 0, 0, s * 0.5, s, s * 0.5, 0.65, i * 1.57);
      }
      b.add("ball", "#e3b8ff", 0, s * 0.65, 0, 0.08, 0.08, 0.08);
    }
  }

  // Always-visible Open Supply Yard beside Timber Yard (log stacks + cut stone pile grow as stock rises!)
  const tyx = villagePlaces.carpentry.at.x + 2.55,
    tyz = villagePlaces.carpentry.at.z + 0.25;
  const tyy = ground(tyx, tyz);
  b.parent = transform(tyx, tyy, tyz, 0, -0.25, 0, 1);
  b.add("box", "#6a5238", 0, 0.04, 0, 2.25, 0.08, 1.65); // timber pallet runners
  const woodStock = village.stock?.wood ?? 0;
  const visibleLogs = Math.min(18, woodStock > 0 ? Math.max(1, Math.ceil(woodStock / 3)) : 0);
  for (let i = 0; i < visibleLogs; i++) {
    const tier = i < 6 ? 0 : i < 11 ? 1 : i < 15 ? 2 : 3;
    const baseIdx = tier === 0 ? i : tier === 1 ? i - 6 : tier === 2 ? i - 11 : i - 15;
    const rowWidth = 6 - tier;
    const ox = (baseIdx - (rowWidth - 1) * 0.5) * 0.24;
    b.add("rod", i % 2 ? timberMid : timberDark, ox, 0.18 + tier * 0.2, -0.15, 0.115, 1.45, 0.115, 0, 0, PI / 2);
  }
  const stoneStock = village.stock?.stone ?? 0;
  const visibleStones = Math.min(9, stoneStock > 0 ? Math.max(1, Math.ceil(stoneStock / 3)) : 0);
  for (let i = 0; i < visibleStones; i++) {
    const col = i % 3;
    const row = Math.floor(i / 3);
    b.add("box", i % 2 ? stoneColor : stoneDark, -0.48 + col * 0.44, 0.2 + row * 0.28, 0.58, 0.36, 0.28, 0.34);
  }

  // Always-visible Food & Herb Store Pallet outside Village Granary (even before roof finishes)
  const grx = villagePlaces.granary.at.x + 2.35,
    grz = villagePlaces.granary.at.z + 0.35;
  const gry = ground(grx, grz);
  b.parent = transform(grx, gry, grz, 0, 0.2, 0, 1);
  b.add("box", timberMid, 0, 0.05, 0, 1.4, 0.1, 1.1);
  const foodStock = village.stock?.food ?? 0;
  const visibleCrates = Math.min(6, foodStock > 0 ? Math.max(1, Math.ceil(foodStock / 12)) : 0);
  for (let i = 0; i < visibleCrates; i++) {
    b.add("round", i % 2 ? "#b87948" : "#a9603a", -0.38 + (i % 3) * 0.38, 0.24 + Math.floor(i / 3) * 0.26, -0.18 + Math.floor(i / 3) * 0.24, 0.22, 0.28, 0.22);
  }
  if ((village.stock?.herbs ?? 0) > 1) {
    b.add("ball", "#5c9443", 0.35, 0.2, 0.32, 0.22, 0.16, 0.22);
  }
}

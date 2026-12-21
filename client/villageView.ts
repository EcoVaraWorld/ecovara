import { Batch, PI, transform } from "./art";
import { ground, townCenter } from "../world/land";
import { year } from "../world/species";
import { villagePlaces } from "../world/village";
import type { Snapshot, VisibleHuman } from "../world/sim";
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
  const young = worldTime - h.born < 14 * year;
  const scale = young ? 0.78 : 1.02;

  const phase = t * 7.4 + h.id;
  const swing = h.moving ? Math.sin(phase) : 0;

  if (sleeping) {
    // Resting horizontally at the hut
    const root = transform(h.x, y + 0.14, h.z, 0, h.angle, 0, scale);
    b.parent = root;
    b.add("box", tunic, 0, 0.08, 0, 0.34, 0.18, 0.56);
    b.add("box", pants, 0, 0.06, -0.42, 0.28, 0.14, 0.44);
    b.add("soft", skin, 0, 0.12, 0.42, 0.13, 0.12, 0.13);
    b.add("round", hair, 0, 0.15, 0.45, 0.135, 0.11, 0.13);
    return;
  }

  const hipY = sitting ? 0.36 : 0.74 + (h.moving ? Math.abs(swing) * 0.035 : 0);
  const root = transform(h.x, y, h.z, 0, h.angle, 0, scale);
  const torso = transform(
    0,
    hipY,
    0,
    working ? 0.24 + Math.sin(t * 6 + h.id) * 0.12 : sitting ? 0.08 : 0,
    0,
    0,
    1,
    root,
  );
  b.parent = torso;

  // Torso
  b.add("box", tunic, 0, 0.24, 0, 0.34, 0.48, 0.2);
  b.add("box", "#4c3525", 0, 0.04, 0, 0.35, 0.07, 0.21); // belt

  // Head + hair
  b.parent = transform(
    0,
    0.58,
    0,
    working ? 0.15 : 0,
    h.moving ? 0 : Math.sin(t * 0.9 + h.id) * 0.16,
    0,
    1,
    torso,
  );
  b.add(detail ? "soft" : "round", skin, 0, 0.07, 0, 0.135, 0.145, 0.135);
  b.add("round", hair, 0, 0.12, -0.02, 0.14, 0.11, 0.14);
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

    // Tool or staff
    if (s === 1 && guarding) {
      b.line(timberDark, 0, -0.35, -0.05, 0, 0.45, 0.28, 0.024, "rod");
      if (h.act === "Defending") {
        b.add("ball", "#ffaa3b", 0, 0.48, 0.3, 0.07, 0.09, 0.07);
      }
    } else if (s === 1 && (h.act === "Chopping" || h.act === "Building" || h.act === "Quarrying")) {
      b.line(timberMid, 0, -0.32, 0, 0, -0.35, 0.34, 0.022, "rod");
      b.add("box", "#9ea6ad", 0, -0.35, 0.35, 0.06, 0.11, 0.09);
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

export function drawVillage(
  b: Batch,
  fx: Batch,
  village: Snapshot["village"],
  t: number,
  daylight: number,
) {
  const nightGlow = daylight < 0.55;

  // Render village buildings
  for (const bld of village.buildings) {
    const y = ground(bld.at.x, bld.at.z);
    b.parent = transform(bld.at.x, y, bld.at.z, 0, bld.angle, 0, 1);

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

      // Notice post
      b.add("stem", timberDark, 2.8, 0.9, -1.6, 0.1, 1.8, 0.1);
      b.add("box", thatchLight, 2.8, 1.5, -1.6, 0.72, 0.46, 0.08, 0, -0.35);

      // Animated fire & rising smoke puffs
      b.parent = transform(bld.at.x, y, bld.at.z, 0, 0, 0, 1);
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
      // Raised stilt storehouse + steps + jars
      for (const sx of [-1.25, 1.25])
        for (const sz of [-1, 1])
          b.add("stem", timberDark, sx, 0.35, sz, 0.14, 0.7, 0.14);
      b.add("box", timberMid, 0, 0.72, 0, 3.1, 0.18, 2.6);
      b.add("box", wallPlaster, 0, 1.55, 0, 2.75, 1.5, 2.2);
      b.add("box", timberDark, 0, 1.35, 1.12, 0.72, 1.1, 0.08); // door
      b.add("cone", thatchLight, 0, 2.95, 0, 2.45, 1.45, 2.45, 0, PI / 4);
      b.add("round", "#a9603a", -1.45, 0.24, 1.35, 0.24, 0.34, 0.24);
      b.add("round", "#b87948", -1.05, 0.2, 1.5, 0.2, 0.28, 0.2);
      continue;
    }

    if (bld.kind === "workshop") {
      // Open-sided timber yard + stacked logs + stone blocks
      for (const sx of [-1.5, 1.5])
        for (const sz of [-1.1, 1.1])
          b.add("stem", timberDark, sx, 1.05, sz, 0.12, 2.1, 0.12);
      b.add("box", thatchDark, 0, 2.2, 0, 3.6, 0.22, 2.8, 0.14, 0, 0);
      b.add("box", timberMid, -0.7, 0.65, 0.4, 1.4, 0.14, 0.65); // workbench
      for (let i = 0; i < 3; i++)
        b.add("rod", timberMid, 0.9, 0.2 + i * 0.22, -0.35, 0.14, 1.35, 0.14, 0, 0, PI / 2);
      b.add("box", stoneColor, 1.1, 0.25, 0.7, 0.55, 0.45, 0.5);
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
    if (nightGlow) {
      fx.add("box", "#ffc15a", 0.85, 1.12, 1.24, 0.36, 0.34, 0.06);
      fx.add("box", "#ffc15a", -0.85, 1.12, 1.24, 0.36, 0.34, 0.06);
    } else {
      b.add("box", "#5c4a3c", 0.85, 1.12, 1.24, 0.36, 0.34, 0.06);
      b.add("box", "#5c4a3c", -0.85, 1.12, 1.24, 0.36, 0.34, 0.06);
    }
  }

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
      b.add("box", "#4e3924", 0, 0.07, 0, 1.65, 0.14, 1.2);
      if (node.amount > 0) {
        const h = 0.25 + 0.4 * ratio;
        for (const ox of [-0.45, 0, 0.45]) {
          b.add("leaf", "#76aa3b", ox, 0.12, -0.2, 0.22, h, 0.25, 0.4, ox * 2);
          b.add("leaf", "#92bf49", ox, 0.12, 0.22, 0.22, h, 0.25, 0.4, ox * 2 + 1);
        }
      }
    } else if (node.kind === "wood") {
      b.add("stem", timberDark, 0, 0.2, 0, 0.34, 0.4, 0.34);
      if (node.amount > 0) {
        const logs = Math.max(1, Math.ceil(ratio * 3));
        for (let i = 0; i < logs; i++) {
          b.add("rod", timberMid, 0.65, 0.14 + i * 0.2, 0, 0.13, 1.15, 0.13, 0, 0.4, PI / 2);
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

  // Future Town frontier survey clearing (Coming Soon) east of Timberedge
  const ty = ground(townCenter.x, townCenter.z);
  b.parent = transform(townCenter.x, ty, townCenter.z, 0, 0, 0, 1);
  b.add("stem", stoneDark, 0, 0.22, 0, 0.85, 0.44, 0.85);
  b.add("cone", stoneColor, 0, 0.72, 0, 0.55, 0.65, 0.55);
  b.add("stem", timberDark, 2.2, 0.85, -1.6, 0.09, 1.7, 0.09);
  b.add("box", thatchLight, 2.2, 1.45, -1.6, 0.9, 0.5, 0.09, 0, -0.35);
  const corners: [number, number][] = [
    [-7.5, -5.5],
    [7.5, -5.5],
    [7.5, 5.5],
    [-7.5, 5.5],
  ];
  for (let i = 0; i < corners.length; i++) {
    const [cx, cz] = corners[i];
    const [nx, nz] = corners[(i + 1) % corners.length];
    b.add("stem", timberMid, cx, 0.45, cz, 0.08, 0.9, 0.08);
    b.add("box", "#e8c468", cx, 0.86, cz, 0.22, 0.14, 0.06);
    b.line("#b79b68", cx, 0.68, cz, nx, 0.68, nz, 0.025, "rod");
  }
  const glow = 0.09 + 0.03 * Math.sin(t * 2.5);
  fx.add("ball", "#ffdf88", 0, 1.28, 0, glow, glow, glow);
}

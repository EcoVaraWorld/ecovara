import { Batch, PI, transform } from "./art";
import { ground, shore } from "../world/land";
import { kinds } from "../world/species";
import type { Carcass, Visible } from "../world/sim";
const ink = "#201b20",
  cream = "#fff4d2",
  dark = "#433336";
export function altitude(a: Visible, t: number, level: number) {
  const h = ground(a.x, a.z),
    s = kinds[a.kind];
  if (s.mode === "air")
    return (
      (a.kind === "Peafowl"
        ? 0.08
        : a.act === "Flying"
          ? 6.7 + Math.sin(t + a.id)
          : a.act === "Sleeping"
            ? 5
            : 1.7 + 0.18 * Math.sin(t + a.id)) + Math.max(h, level)
    );
  if (a.act === "Climbing") return h + 2.9;
  if (shore(a.x, a.z) < 0)
    return level - (a.kind === "Fish" ? 0.005 : 0.28 * s.size);
  return h;
}
export function drawAnimal(
  b: Batch,
  a: Visible,
  y: number,
  t: number,
  scale: number,
  detail: boolean,
) {
  const k = a.kind,
    s = kinds[k],
    color = s.color,
    fox = k === "Fox",
    cat = k === "Tiger" || k === "Leopard",
    deer = k === "Deer",
    elephant = k === "Elephant",
    bird = s.mode === "air",
    low = ["Crocodile", "Otter", "Mongoose", "Turtle", "Frog"].includes(k);
  const sleeping = a.act === "Sleeping" && !a.moving,
    hunting = a.act === "Hunting",
    eating = a.act === "Eating" && !a.moving,
    move = a.moving,
    phase = (t * (a.speed > 2 ? 13 : 7)) / Math.sqrt(s.size) + a.id;
  const height = (bird
    ? 0.33
    : low
      ? 0.19
      : elephant
        ? 0.58
        : deer
          ? 0.7
          : fox
            ? 0.49
            : 0.43) * (hunting ? 0.78 : 1);
  const swing = move ? Math.sin(phase) : 0;
  const lift =
    height * (sleeping ? 0.57 : eating ? 0.78 : 1) +
    (move ? 0.035 * Math.abs(swing) : Math.sin(t * 2.6 + a.id) * 0.008);
  const root = transform(a.x, y, a.z, 0, a.angle, 0, scale);
  const body = transform(
    0,
    lift,
    0,
    move ? Math.sin(phase * 2) * 0.03 : hunting ? 0.12 : 0,
    0,
    0,
    1,
    root,
  );
  b.parent = body;
  const add = b.add.bind(b),
    line = b.line.bind(b);
  const oval = (
    c: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => add(detail ? "soft" : "round", c, x, y, z, w, h, d, rx, ry, rz);
  const sides = [-1, 1];
  if (k === "Snake") {
    for (let i = 0; i < 12; i++)
      oval(
        i % 3 ? color : "#c2b658",
        Math.sin(i * 0.76 + t * 2) * 0.19,
        -0.34,
        0.7 - i * 0.14,
        0.115 - i * 0.004,
        0.09,
        0.17,
      );
    for (const i of sides)
      oval(
        ink,
        Math.sin(t * 2) * 0.19 + i * 0.074,
        -0.31,
        0.82,
        0.018,
        0.02,
        0.02,
      );
    return;
  }
  if (k === "Fish") {
    oval(color, 0, -0.36, 0, 0.14, 0.22, 0.48);
    for (const i of sides) {
      add(
        "wing",
        "#ffba50",
        0,
        -0.36 + i * 0.085,
        -0.45,
        0.07,
        0.15,
        0.2,
        0.5 * i,
      );
      oval(ink, i * 0.105, -0.305, 0.26, 0.032, 0.035, 0.035);
    }
    return;
  }
  if (bird) {
    const long = k === "Egret",
      neck = long ? 0.53 : 0.26;
    oval(color, 0, 0, 0, 0.18, 0.18, 0.34, 0.22);
    line(color, 0, 0, 0.16, 0, neck, 0.23, 0.088);
    oval(k === "Eagle" ? cream : color, 0, neck, 0.24, 0.155, 0.16, 0.17);
    line(
      k === "Hornbill" ? "#ffc442" : "#e6a638",
      0,
      neck,
      0.35,
      0,
      neck - 0.02,
      k === "Owl" ? 0.46 : 0.66,
      0.07,
      "cone",
    );
    for (const i of sides) {
      oval(ink, i * 0.107, neck + 0.023, 0.34, 0.034, 0.043, 0.039);
      const angle = (move ? Math.sin(t * 9 + a.id) * 0.94 : -1.2) * i;
      b.parent = transform(0.09 * i, 0.1, 0, 0, 0, angle, 1, body);
      add(
        "wing",
        k === "Kingfisher" ? "#28c0d5" : color,
        i * 0.36,
        0,
        0,
        0.45,
        0.065,
        0.32,
      );
      for (let j = 0; j < 4; j++)
        add(
          "wing",
          k === "Egret" ? cream : "#303342",
          i * (0.8 - j * 0.1),
          0,
          -j * 0.103,
          0.33,
          0.037,
          0.085,
          0,
          i * 0.34,
        );
      b.parent = body;
      line("#8b5521", 0.065 * i, -0.08, 0, 0.07 * i, -0.32, -0.12, 0.018);
    }
    for (let i = -2; i <= 2; i++)
      add(
        "wing",
        k === "Peafowl" ? "#16a380" : color,
        0.065 * i,
        0,
        -0.36,
        0.064,
        k === "Peafowl" ? 0.13 : 0.025,
        k === "Peafowl" ? 0.74 : 0.24,
        0.16,
        -0.13 * i,
      );
    if (a.carrying) {
      drawCarried(b, a.carrying, 0, neck - 0.05, k === "Owl" ? 0.44 : 0.58);
    }
    return;
  }
  const thick = elephant || k === "Buffalo" || k === "Boar";
  const w = thick ? 0.31 : cat ? 0.24 : fox ? 0.205 : 0.21;
  oval(
    color,
    0,
    0,
    0,
    w,
    thick ? 0.34 : fox ? 0.236 : 0.234,
    fox ? 0.53 : 0.49,
  );
  if (k === "Squirrel") {
    for (const i of [-1, 0, 1])
      add(
        "round",
        i === 0 ? "#5d3d22" : "#f8cd86",
        i * 0.062,
        0.218 - Math.abs(i) * 0.013,
        0,
        0.024,
        0.021,
        0.35,
      );
  }
  if (k === "Civet")
    for (let i = 0; i < 6; i++)
      oval(ink, 0, -0.05 - i * 0.049, -0.48 - i * 0.13, 0.048, 0.05, 0.04);
  if (k === "Turtle") {
    oval("#455233", 0, 0.093, 0, 0.35, 0.26, 0.47);
    oval("#90a457", 0, 0.18, 0, 0.29, 0.2, 0.4);
  }
  if (k === "Porcupine")
    for (let j = 0; j < 23; j++)
      line(
        j % 2 ? cream : ink,
        0.18 * Math.sin(j * 3),
        0.06,
        0.23 - j * 0.025,
        0.36 * Math.sin(j * 3),
        0.5 - Math.abs(Math.sin(j * 3)) * 0.23,
        -0.1 - j * 0.024,
        0.045,
        "cone",
      );
  if (k === "Crocodile") {
    line(color, 0, 0, -0.22, 0, -0.11, -1.24, 0.24, "cone");
    add("box", color, 0, 0.04, 0.68, 0.42, 0.2, 0.75);
    for (let i = 0; i < 9; i++)
      add(
        "cone",
        "#3d5029",
        0,
        0.2 - i * 0.027,
        0.2 - i * 0.14,
        0.081,
        0.18,
        0.09,
      );
  }
  for (const i of sides) {
    if (detail && cat)
      for (let j = 0; j < 6; j++)
        add(
          k === "Tiger" ? "cone" : "ball",
          dark,
          i * 0.196,
          0.021,
          j * 0.135 - 0.33,
          0.06,
          k === "Tiger" ? 0.34 : 0.049,
          0.04,
          PI + 0.24,
          0,
          -i * 0.2,
        );
    if (detail && deer)
      for (let j = 0; j < 7; j++)
        oval(
          cream,
          i * 0.18,
          0.05 + (j % 2) * 0.051,
          0.22 - j * 0.081,
          0.023,
          0.025,
          0.027,
        );
    for (const j of sides) {
      const stride = swing * i * j * (a.speed > 2 ? 0.92 : 0.58);
      b.parent = transform(i * w * 0.63, 0, 0.302 * j, stride, 0, 0, 1, body);
      const length = height * (sleeping ? 0.48 : 1);
      oval(color, 0, -0.04, 0, w * 0.48, 0.18, 0.127);
      line(
        color,
        0,
        -0.04,
        0,
        0,
        -length * 0.68,
        -0.042 * j,
        thick ? 0.11 : 0.069,
      );
      line(
        fox || deer || k === "Buffalo" ? dark : color,
        0,
        -length * 0.57,
        -0.04 * j,
        0,
        -length + 0.05,
        0.02,
        thick ? 0.094 : 0.05,
      );
      oval(
        elephant ? "#6f7279" : dark,
        0,
        -length + 0.041,
        0.042,
        thick ? 0.081 : 0.054,
        0.05,
        thick ? 0.11 : 0.085,
      );
    }
    b.parent = body;
  }
  const wag = Math.sin(t * 1.8 + a.id) * 0.15;
  if (fox || k === "Squirrel") {
    b.parent = transform(
      0,
      0.03,
      -0.33,
      fox ? (sleeping ? -0.04 : -0.32) + 0.062 * Math.sin(t * 2) : 1.05,
      sleeping ? 1.45 : wag + 0.24,
      0,
      1,
      body,
    );
    line(color, 0, 0, 0, 0, -0.044, -0.53, 0.184, "rod");
    oval(fox ? "#df571c" : color, 0, -0.043, -0.436, 0.205, 0.213, 0.357);
    line(cream, 0, -0.041, -0.633, 0, 0.03, -1.03, 0.168, "cone");
  } else if (!low) {
    const long = ["Macaque", "Langur", "Civet"].includes(k) || cat;
    line(
      deer || k === "Hare" ? cream : color,
      0,
      0,
      -0.38,
      wag,
      long ? -0.32 : -0.16,
      long ? -1.2 : -0.59,
      long ? 0.037 : 0.065,
    );
  }
  b.parent = body;
  const dip =
    ["Drinking", "Grazing", "Foraging", "Eating"].includes(a.act) && !a.moving;
  const h = deer ? 0.52 : elephant ? 0.136 : low ? 0.038 : fox ? 0.312 : 0.217;
  const tilt = dip
    ? (eating ? 1.24 + Math.sin(t * 8 + a.id) * 0.11 : 1.17)
    : sleeping
      ? 0.62
      : hunting
        ? 0.34
        : 0;
  b.parent = transform(0, 0, 0.29, tilt, 0, 0, 1, body);
  oval(
    color,
    0,
    h * 0.53,
    0.086,
    fox ? 0.218 : w * 0.84,
    h * 0.76 + 0.083,
    0.18,
    0.32,
  );
  if (fox) {
    oval(cream, 0, 0.036, 0.213, 0.18, 0.244, 0.126, 0.42);
    add("cone", cream, 0, -0.079, 0.18, 0.147, 0.358, 0.119, PI + 0.38);
  }
  b.parent = transform(
    0,
    h,
    0.19,
    (dip ? 0.3 : Math.sin(t * 1.38) * 0.045) + (eating ? Math.sin(t * 9 + a.id) * 0.16 : 0),
    sleeping ? 1.2 : eating ? Math.sin(t * 4.5 + a.id) * 0.14 : move ? 0 : Math.sin(0.79 * t) * 0.21 - 0.1,
    Math.sin(t * 0.63) * 0.052,
    1,
    b.parent,
  );
  const r = elephant ? 0.31 : fox ? 0.27 : deer ? 0.174 : cat ? 0.225 : 0.2;
  oval(color, 0, 0, 0, r, r * 0.91, r * 0.9);
  if (k === "Macaque" || k === "Langur") {
    oval(
      k === "Macaque" ? "#e4a482" : "#302827",
      0,
      0,
      0.112,
      0.185,
      0.2,
      0.115,
    );
    for (const i of sides)
      oval(
        k === "Macaque" ? "#e8a581" : "#c2b89e",
        i * 0.195,
        0.01,
        0.02,
        0.076,
        0.082,
        0.05,
      );
  } else if (elephant) {
    for (let j = 0; j < 6; j++)
      oval(
        color,
        Math.sin(t + j * 0.51) * j * 0.014,
        -0.08 - j * 0.103,
        0.25 + j * 0.024,
        0.097 - j * 0.006,
        0.11,
        0.099 - j * 0.006,
      );
  } else {
    oval(
      fox ? cream : cat ? "#ffdcaa" : color,
      0,
      -0.087,
      r * 0.74,
      r * 0.63,
      r * 0.42,
      r * 0.78,
    );
    if (fox) add("round", "#f47722", 0, -0.013, 0.22, 0.125, 0.076, 0.16, 0.24);
    oval(
      k === "Boar" ? "#c1836d" : ink,
      0,
      -0.051,
      r * 1.47,
      fox ? 0.06 : 0.05,
      0.047,
      0.047,
    );
  }
  for (const i of sides) {
    if (k === "Boar") {
      line(cream, i * 0.123, -0.11, 0.22, i * 0.161, 0.026, 0.3, 0.04, "cone");
      oval("#bb896c", 0, -0.066, 0.286, 0.105, 0.069, 0.033);
      oval(ink, i * 0.047, -0.062, 0.316, 0.013, 0.019, 0.011);
    }
    if (fox) {
      add(
        "wing",
        cream,
        i * 0.155,
        -0.071,
        0.103,
        0.194,
        0.122,
        0.127,
        0.1,
        i * 0.46,
        0.22 * i,
      );
      add(
        "wing",
        color,
        i * 0.205,
        0.006,
        0.062,
        0.15,
        0.097,
        0.145,
        0,
        i * 0.51,
        0.22 * i,
      );
      add(
        "ear",
        ink,
        i * 0.155,
        0.269,
        -0.038,
        0.165,
        0.371,
        0.143,
        -0.16,
        0.74,
        -0.23 * i,
      );
      add(
        "ear",
        color,
        i * 0.155,
        0.228,
        -0.005,
        0.148,
        0.318,
        0.109,
        -0.16,
        0.74,
        -0.23 * i,
      );
      add(
        "ear",
        "#85392f",
        0.163 * i,
        0.258,
        0.04,
        0.106,
        0.229,
        0.074,
        -0.16,
        0.74,
        -0.23 * i,
      );
    } else if (elephant) {
      oval("#6a7578", i * 0.275, 0, -0.085, 0.206, 0.31, 0.107, 0, i * 0.4);
      line(
        cream,
        i * 0.119,
        -0.136,
        0.18,
        i * 0.142,
        -0.175,
        0.5,
        0.04,
        "cone",
      );
    } else {
      oval(
        color,
        i * r * 0.79,
        r * 0.8,
        0,
        0.073,
        k === "Hare" ? 0.254 : 0.11,
        0.052,
        0,
        0,
        -i * (deer ? 1 : 0.5),
      );
      if (k === "Buffalo" || (deer && !a.female)) {
        line("#6b4a34", i * 0.11, 0.11, 0, i * 0.28, 0.45, -0.16, 0.036);
        line("#674839", i * 0.203, 0.29, -0.085, i * 0.15, 0.44, 0.06, 0.025);
      }
    }
    const ex = i * r * 0.487,
      ey = fox ? 0.031 : 0.023,
      ez = k === "Langur" || k === "Macaque" ? 0.213 : r * 0.768,
      blink = sleeping || (t + a.id) % 5 < 0.14;
    oval(ink, ex, ey, ez, 0.045, blink ? 0.008 : 0.044, 0.036);
    if (!blink && detail) {
      oval("#e3993b", ex, ey - 0.003, ez + 0.022, 0.032, 0.033, 0.018);
      oval(ink, ex, ey, ez + 0.029, 0.021, 0.029, 0.014);
      oval("#fffef1", ex + 0.009, ey + 0.019, ez + 0.044, 0.011, 0.011, 0.007);
    }
  }
  if (a.carrying) {
    drawCarried(b, a.carrying, 0, -0.08, r * 1.48);
  }
}

function drawCarried(
  b: Batch,
  item: string,
  x: number,
  y: number,
  z: number,
) {
  if (item === "fruit" || item === "bamboo") {
    b.add(
      "round",
      item === "fruit" ? "#fd7b27" : "#7ca843",
      x,
      y,
      z,
      0.085,
      0.085,
      0.11,
    );
    return;
  }
  const col =
    (kinds as Record<string, { color: string }>)[item]?.color ?? "#ae8662";
  b.add("round", col, x, y, z, 0.14, 0.095, 0.21, 0, 0.35, 0.2);
  if (item === "Fish") {
    b.add("wing", "#ffba50", x + 0.1, y, z - 0.06, 0.05, 0.08, 0.09, 0, 0.5, 0);
  }
}

export function drawCarcass(b: Batch, c: Carcass, y: number) {
  const s = kinds[c.kind],
    scale = s.size * (0.58 + 0.42 * c.ratio),
    root = transform(c.x, y + 0.08 * scale, c.z, 0, c.angle, PI * 0.48, scale);
  b.parent = root;
  const col = c.ratio > 0.55 ? s.color : "#8c6952";
  b.add("round", col, 0, 0, 0, 0.22, 0.2, 0.48);
  b.add("round", col, 0, 0.08, 0.36, 0.16, 0.15, 0.17);
  for (const sgn of [-1, 1]) {
    b.line(col, sgn * 0.12, -0.02, 0.18, sgn * 0.26, -0.14, 0.28, 0.045);
    b.line(col, sgn * 0.12, -0.02, -0.2, sgn * 0.26, -0.14, -0.28, 0.045);
  }
  b.parent = transform(0, 0, 0);
}

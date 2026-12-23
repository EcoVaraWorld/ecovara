import * as T from "three";
import { Batch, PI } from "./art";
import {
  ground,
  hash,
  shore,
  trees,
  villageCenter,
  villagePathDist,
} from "../world/land";
import { villagePlaces, villagePlaceList } from "../world/village";
const tau = 2 * PI;
const lush = [
  "#1c693f",
  "#358c41",
  "#659f35",
  "#88b843",
  "#306738",
  "#14503b",
  "#6f9b33",
];
const bark = ["#72442d", "#62412e", "#704c34", "#523c2e"];
const rock = ["#747965", "#636956", "#53625c", "#918970"];
const pick = (list: string[], v: number) => list[Math.floor(v * list.length)];
export function forest(scene: T.Scene) {
  const matte = new T.MeshLambertMaterial({
    flatShading: true,
    side: T.DoubleSide,
  });
  const canopy = new T.MeshLambertMaterial({
    flatShading: true,
    side: T.DoubleSide,
  });
  const foliage = new T.MeshLambertMaterial({
    flatShading: true,
    side: T.DoubleSide,
  });
  const wind = { value: 0 },
    power = { value: 1 },
    seasonU = { value: 0 };
  const addSeasonTint = (shader: { uniforms: Record<string, { value: unknown }>; fragmentShader: string }) => {
    shader.uniforms.uSeason = seasonU;
    shader.fragmentShader =
      "uniform float uSeason;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float sLum = dot(diffuseColor.rgb, vec3(0.3, 0.58, 0.12));
if (uSeason > 0.5 && uSeason < 1.5) {
  diffuseColor.rgb *= vec3(0.84, 1.08, 0.88);
} else if (uSeason >= 1.5 && uSeason < 2.5) {
  vec3 aut = mix(vec3(0.78, 0.34, 0.11), vec3(0.96, 0.72, 0.20), clamp(sLum * 1.45, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, aut, 0.86);
} else if (uSeason >= 2.5) {
  vec3 win = mix(vec3(0.35, 0.47, 0.45), vec3(0.84, 0.90, 0.93), clamp(sLum * 1.35, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, win, 0.72);
}`,
      );
  };
  canopy.onBeforeCompile = (shader) => addSeasonTint(shader);
  foliage.onBeforeCompile = (shader) => {
    shader.uniforms.clock = wind;
    shader.uniforms.power = power;
    addSeasonTint(shader);
    shader.vertexShader =
      "uniform float clock;uniform float power;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
float sway = max(position.y, 0.0);
float gx = instanceMatrix[3].x, gz = instanceMatrix[3].z;
float gust = clock + gx * 0.21 + gz * 0.17;
transformed.x += power * sway * (0.07 * sin(gust) + 0.026 * sin(clock * 2.37 + gz * 0.61));
transformed.z += power * sway * 0.042 * sin(clock * 0.83 + gx * 0.31 + gz * 0.14);
transformed.y -= power * sway * 0.016 * abs(sin(gust));`,
      );
  };
  const pos = [],
    tints = [],
    indices = [];
  const col = new T.Color();
  for (let j = -130; j <= 130; j++)
    for (let i = -130; i <= 170; i++) {
      const x = i + (hash(i, j, 1) - 0.5) * 0.6,
        z = j + (hash(i, j, 2) - 0.5) * 0.6;
      const h = ground(x, z),
        d = shore(x, z),
        trail = Math.abs(x - 3 * Math.sin(z * 0.224) - 0.4),
        vp = villagePathDist(x, z),
        vr = Math.hypot(x - villageCenter.x, z - villageCenter.z),
        gardenD = Math.hypot(x - villagePlaces.garden.at.x, z - villagePlaces.garden.at.z);
      pos.push(x, h, z);
      const base =
        d < -0.1
          ? "#297768"
          : d < 1
            ? "#d7b479"
            : gardenD < 4.4
              ? "#5e462d"
              : vr < 6.2 || vp < 1.25
                ? "#b88c53"
                : trail < 1.05
                  ? "#bb8b50"
                  : vr < 22
                    ? "#7ca042"
                    : Math.sin(0.31 * x) + Math.cos(0.21 * z) > 0
                      ? "#779632"
                      : "#50842e";
      col.set(base).multiplyScalar(0.74 + hash(i, j, 3) * 0.38);
      tints.push(col.r, col.g, col.b);
      const n = (j + 130) * 301 + i + 130;
      if (j < 130 && i < 170)
        indices.push(n, n + 301, n + 1, n + 301, n + 302, n + 1);
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(tints, 3));
  geo.setIndex(indices);
  const terrainMat = new T.MeshLambertMaterial({
    flatShading: true,
    vertexColors: true,
  });
  const land = new T.Mesh(geo, terrainMat);
  land.receiveShadow = true;
  scene.add(land);
  const chunks = new Map<
    number,
    { b: Batch; c: Batch; f: Batch; x: number; z: number }
  >();
  function chunk(x: number, z: number) {
    const i = Math.floor(x / 18),
      j = Math.floor(z / 18),
      key = i + j * 32;
    if (!chunks.has(key))
      chunks.set(key, {
        b: new Batch(matte),
        c: new Batch(canopy),
        f: new Batch(foliage),
        x: i * 18 + 9,
        z: j * 18 + 9,
      });
    return chunks.get(key)!;
  }
  function plant(
    f: Batch,
    x: number,
    y: number,
    z: number,
    r: number,
    n: number,
    flower = false,
  ) {
    const phase = hash(x, z);
    for (let j = 0; j < n; j++) {
      const rot = tau * (j / n + phase),
        tilt = 0.32 + 1.15 * hash(j, z),
        len = r * (0.56 + hash(x, j) * 0.57);
      f.add(
        "leaf",
        pick(lush, hash(j, x)),
        x,
        y,
        z,
        len * (n === 5 ? 0.12 : 0.32),
        len,
        len * 0.34,
        tilt,
        rot,
      );
    }
    if (flower) {
      const c = pick(
        ["#ff862c", "#ffcb48", "#ff674f", "#fff1ce", "#f6a3bb"],
        phase,
      );
      for (let j = 0; j < 5; j++)
        f.add(
          "ball",
          c,
          x + 0.044 * Math.sin(j * 1.257),
          y + r * 0.78,
          z + 0.044 * Math.cos(j * 1.257),
          0.052,
          0.036,
          0.052,
        );
      f.add("ball", "#ffd842", x, y + r * 0.78 + 0.026, z, 0.038, 0.03, 0.038);
    }
  }
  function tree(x: number, z: number, k: number, s: number) {
    const { b, c, f } = chunk(x, z),
      y = ground(x, z),
      h = s * (k === 3 ? 6 : 7.4),
      wood = pick(bark, hash(x, z)),
      lean = (hash(z, x) - 0.5) * 1.6;
    const r = s * (k === 3 ? 0.09 : 0.37);
    if (k === 3) {
      for (let j = 0; j < 4; j++) {
        const dx = hash(x, j) - 0.5,
          dz = hash(z, j) - 0.5;
        b.line(
          "#8a963f",
          x + dx,
          y - 0.4,
          z + dz,
          x + dx * 3,
          y + h,
          z + dz * 3,
          r,
          "rod",
        );
        for (let i = 1; i < 7; i++)
          b.add(
            "rod",
            "#586426",
            x + dx * (1 + i / 3),
            y + (h * i) / 7,
            z + dz * (1 + i / 3),
            r * 1.2,
            0.056,
            r * 1.2,
          );
        plant(f, x + dx * 3, y + h, z + dz * 3, 1.3, 6);
      }
      return;
    }
    b.line(wood, x, y - 0.56, z, x + lean, y + h, z, r);
    for (let i = 0; i < 4; i++) {
      const dx = Math.cos(i * 1.57 + x),
        dz = Math.sin(i * 1.57 + x);
      b.line(
        wood,
        x,
        y + 1.26 * s,
        z,
        x + dx * 1.16 * s,
        y - 0.16,
        z + dz * 1.16 * s,
        r * 0.77,
        "cone",
      );
    }
    if (k === 1) {
      for (let i = 0; i < 13; i++) {
        const angle = i * 2.4;
        f.add(
          "leaf",
          pick(lush, hash(x, i)),
          x + lean,
          y + h,
          z,
          s * 1.22,
          3.6 * s,
          3.5 * s,
          0.66 + i * 0.079,
          angle,
        );
      }
      return;
    }
    for (let j = 0; j < 4; j++) {
      const angle = j * 2.2 + z,
        dx = Math.sin(angle) * 1.56 * s,
        dz = Math.cos(angle) * 1.56 * s,
        top = y + h * (0.65 + j * 0.109);
      if (j !== 3)
        b.line(
          wood,
          x + lean * 0.5,
          y + h * 0.45,
          z,
          x + dx + lean,
          top,
          z + dz,
          r * 0.56,
        );
      const cx = x + dx + lean,
        cz = z + dz;
      c.add(
        "round",
        pick(lush, hash(j, x, z)),
        cx,
        top,
        cz,
        2.48 * s,
        1.48 * s,
        2.36 * s,
        0.15,
        angle,
        0.06,
      );
      for (let i = 0; i < 3; i++)
        c.add(
          "ball",
          pick(lush, hash(j, z, i)),
          cx + s * Math.sin(i * 2.1),
          top + 0.69 * s,
          cz + s * Math.cos(i * 2.1),
          1.56 * s,
          1.22 * s,
          1.73 * s,
          0.2,
          i,
          0.4,
        );
      if (j === 0 && k === 4) {
        for (let i = 0; i < 4; i++) {
          const xx = cx + 0.36 * i,
            l = h * hash(i, x) * 0.62;
          b.line("#385025", xx, top, cz, xx, top - l, cz, 0.027);
          for (let n = 0; n < l * 2; n++)
            f.add(
              "leaf",
              "#80ad3c",
              xx,
              top - n * 0.5,
              cz,
              0.21,
              0.4,
              0.23,
              2.16,
              n * 3,
            );
        }
      }
    }
  }
  for (const t of trees) tree(t.x, t.z, t.kind, t.s);
  for (const [x, z, k, s] of [
    [-5.2, 6, 4, 1.34],
    [5.5, 5, 1, 1.16],
    [-7, 2, 1, 0.93],
    [7, 4, 4, 1.6],
    [-4, 13, 2, 1.33],
    [4, 15, 2, 1.2],
  ])
    tree(x, z, k, s);
  for (let i = 0; i < 24000; i++) {
    const x = hash(i, 17) * 228 - 114,
      z = hash(i, 32) * 228 - 114,
      d = shore(x, z);
    if (
      d < 0.6 ||
      Math.abs(x - 3 * Math.sin(z * 0.224) - 0.4) < 1 ||
      Math.hypot(x, z - 10) < 2 ||
      Math.hypot(x - villageCenter.x, z - villageCenter.z) < 6.5 ||
      Math.hypot(x - villagePlaces.garden.at.x, z - villagePlaces.garden.at.z) < 5 ||
      villagePathDist(x, z) < 1.6 ||
      villagePlaceList.some((vp) => Math.hypot(x - vp.at.x, z - vp.at.z) < 3.2) ||
      [
        [80, 22],
        [94, 26],
        [89, 45],
        [75, 47],
        [71, 25],
        [96, 44],
        [99, 29],
        [69, 49],
        [90, 19],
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
      ].some(([hx, hz]) => Math.hypot(x - hx, z - hz) < 3.4)
    )
      continue;
    const { f, b } = chunk(x, z),
      y = ground(x, z),
      r = hash(i, 46);
    if (r < 0.12)
      b.add("round", pick(rock, hash(i, 8)), x, y, z, 0.58, 0.43, 0.58, 0.3, z);
    else
      plant(
        f,
        x,
        y - 0.036,
        z,
        0.21 + 0.85 * r * r,
        r > 0.64 ? 8 : 5,
        i % 16 === 0,
      );
  }
  // Low ferns, flowers, and pebble beds around clearings and riverbanks.
  for (let i = 0; i < 3800; i++) {
    const x = hash(i, "x") * 42 - 21,
      z = hash(i, "z") * 28 - 12,
      y = ground(x, z),
      d = shore(x, z),
      r = hash(i, "s");
    const { f, b } = chunk(x, z);
    if (d < -0.28) continue;
    if (d < 0.7 || Math.abs(x - 3 * Math.sin(z * 0.224) - 0.4) < 0.91) {
      const a = d < 0.7 ? 0.04 + 0.43 * r * r : 0.021 + 0.064 * r;
      b.add("round", pick(rock, r), x, y, z, a * 1.3, a * 0.72, a, 0.1, x);
    } else if (Math.hypot(x, z - 10) > 0.8)
      plant(f, x, y - 0.04, z, 0.13 + r * 0.21, 5, i % 11 === 0);
  }
  for (let i = 0; i < 80; i++) {
    const a = i * 2.4,
      r = 1.35 + hash(i, 12) * 3.1,
      x = r * Math.sin(a),
      z = 10 + r * Math.cos(a);
    if (Math.abs(x) < 1.34 && z > 10) continue;
    const { f } = chunk(x, z);
    plant(
      f,
      x,
      ground(x, z) - 0.04,
      z,
      0.28 + 0.44 * hash(99, i),
      10,
      i % 4 === 0,
    );
  }
  for (let i = 0; i < 1160; i++) {
    const x = hash("blade", i) * 8 - 4,
      z = hash("blade2", i) * 6 + 7;
    if (Math.hypot(x, z - 10) < 0.78) continue;
    const { f, b } = chunk(x, z),
      y = ground(x, z),
      l = 0.034 + 0.135 * hash("length", i);
    if (i % 6 === 0)
      b.add(
        "round",
        pick(["#bba46a", "#d7af66", "#968556"], hash(i, 5)),
        x,
        y + 0.009,
        z,
        0.044,
        0.018,
        0.033,
        0.08,
        i,
      );
    else
      for (let j = 0; j < 3; j++)
        f.add(
          "leaf",
          pick(lush, hash(j, i, 4)),
          x,
          y - 0.015,
          z,
          l * 0.23,
          l,
          l * 0.5,
          0.3 + j * 0.3,
          i + j * 2.1,
        );
  }
  for (let i = 0; i < 170; i++) {
    const x = hash(i, "log") * 207 - 103,
      z = hash(i, "b") * 202 - 101;
    if (
      shore(x, z) < 3 ||
      Math.hypot(x, z - 10) < 7 ||
      Math.hypot(x - villageCenter.x, z - villageCenter.z) < 23 ||
      villagePathDist(x, z) < 2.2
    )
      continue;
    const { b } = chunk(x, z),
      y = ground(x, z);
    b.line(
      "#59452c",
      x - 1.9,
      y + 0.2,
      z,
      x + 1.9,
      ground(x + 1.9, z + 0.6) + 0.12,
      z + 0.6,
      0.29,
      "rod",
    );
    b.line("#4a3726", x, y + 0.1, z, x + 0.42, y + 0.9, z + 0.33, 0.088);
  }
  // The ledge at the mouth of the home den faces the open meadow.
  const den = chunk(-5, 13).b,
    base = ground(-5, 13);
  for (let n = 0; n < 9; n++) {
    const angle = (n * PI) / 8,
      x = -5 + Math.cos(angle) * 1.09,
      y = base + Math.sin(angle) * 1.13;
    den.add("round", rock[n % 4], x, y, 12.08, 0.69, 0.63, 0.89, 0, n, 0.07);
    if (n > 1 && n < 7)
      den.add("ball", "#608838", x, y + 0.46, 12.08, 0.57, 0.29, 0.74);
  }
  den.add("round", "#1a1712", -5, base + 0.13, 12.14, 0.93, 1, 0.61);
  for (let i = 0; i < 55; i++) {
    const x = 13 + Math.sin(i * 5.2) * (3 + (i % 5)),
      z = -1 + Math.cos(i * 5.2) * (3 + (i % 4));
    const { b } = chunk(x, z);
    b.add("rod", "#568342", x, 0.085, z, 0.27, 0.018, 0.28);
    if (i % 4 === 0)
      for (let j = 0; j < 7; j++)
        b.add(
          "wing",
          "#f4b8cb",
          x + 0.08 * Math.cos(j),
          0.173,
          z + 0.08 * Math.sin(j),
          0.053,
          0.107,
          0.049,
          0.33,
          -j,
          0.29,
        );
  }
  const cliff = chunk(-10, -14).b;
  for (let i = 0; i < 47; i++) {
    const x = -10 + ((i % 16) - 7.5) * 1.52,
      z = -15 + Math.sin(i) * 0.81;
    if (Math.abs(x + 10) < 2) continue;
    const y = 1 + Math.floor(i / 16) * 2.16,
      r = 1.55 + hash("cliff", i) * 0.72;
    cliff.add("round", pick(rock, hash(i, 45)), x, y, z, r, 2.21, r, 0.17, i);
    cliff.add("ball", "#578331", x, y + 1.5, z + 0.34, r, 0.68, r);
  }
  for (const { b, c, f } of chunks.values()) {
    b.flush();
    c.flush();
    f.flush();
    scene.add(b.root, c.root, f.root);
  }
  const horizon = new Batch(matte);
  for (let i = 0; i < 82; i++) {
    const a = i * 2.4,
      x = 20 + Math.cos(a) * 195,
      z = Math.sin(a) * 185,
      h = 20 + hash(i, "h") * 52;
    horizon.add("round", "#376456", x, 0, z, 30, h, 30, 0.1, i, 0.12);
  }
  horizon.flush();
  scene.add(horizon.root);
  return (
    t: number,
    camera: T.Camera,
    weather: number,
    season: number,
    compact: boolean,
  ) => {
    // 0 clear, 1 breezy, 2 mist, 3 rain, 4 storm, 5 heat | seasons: 0 Summer, 1 Rainy, 2 Autumn, 3 Winter
    wind.value = t * ([1.2, 2.6, 0.7, 2.7, 4.1, 0.55][weather] ?? 1.2);
    power.value = [0.85, 2.1, 0.45, 2.4, 4.2, 0.35][weather] ?? 0.85;
    seasonU.value = season;
    terrainMat.color.set(
      ["#ffffff", "#c2e8cd", "#f2cb94", "#cde0ec"][season] ?? "#ffffff",
    );
    for (const { b, c, f, x, z } of chunks.values()) {
      const d = Math.hypot(camera.position.x - x, camera.position.z - z);
      f.root.visible = d < (compact ? 25 : 49) && camera.position.y < 55;
      b.root.visible = d < (compact ? 72 : 145) + camera.position.y * 1.65;
      c.root.visible = b.root.visible;
    }
  };
}
export function water(scene: T.Scene) {
  const uni = {
    time: { value: 0 },
    tint: { value: new T.Color() },
    sky: { value: new T.Color() },
  };
  const surface = new T.Mesh(
    new T.PlaneGeometry(340, 300),
    new T.ShaderMaterial({
      transparent: true,
      uniforms: uni,
      vertexShader: `varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
      fragmentShader: `uniform float time;uniform vec3 tint,sky; varying vec3 w;
 void main(){
 float v=sin(18.*w.z+sin(3.*w.x+time)+time*2.)+.5*sin(31.*w.z+w.x*2.-time);
 float shine=smoothstep(1.24,1.5,v)*(.35+.3*sin(1.2*w.x+w.z));
 float f=1.-max(0.,normalize(cameraPosition-w).y);
 gl_FragColor=vec4(mix(tint,sky,.12+.28*f+.11*v+shine),.85);
 #include <colorspace_fragment>
 }`,
    }),
  );
  surface.rotation.x = -PI / 2;
  surface.position.x = 20;
  scene.add(surface);
  const spray = new Batch(new T.MeshBasicMaterial());
  scene.add(spray.root);
  return (t: number, level: number, light: number) => {
    uni.time.value = t;
    uni.tint.value.set("#10978a").multiplyScalar(light);
    uni.sky.value.set("#b2fff6").multiplyScalar(light);
    surface.position.y = level;
    spray.reset();
    for (let i = 0; i < 23; i++) {
      const x = -11.65 + 3.3 * hash(i, "x"),
        z = -13.64 + hash(i, "spray") * 0.56;
      spray.add(
        "box",
        new T.Color(i % 3 ? "#98dcd9" : "#daf7e4").multiplyScalar(light),
        x,
        3.42,
        z,
        0.36,
        7.1,
        0.33,
        -0.066,
      );
      const v = (hash(i, "foam") + t * 0.8) % 1;
      spray.add(
        "box",
        new T.Color("#dcfff6").multiplyScalar(light),
        x,
        6.86 - v * v * 6.8,
        z + 0.06 + 0.5 * v,
        0.2,
        1.51,
        0.34,
      );
      spray.add(
        "ball",
        new T.Color("#c7fff8").multiplyScalar(light),
        x,
        level + 0.15 + Math.sin(t * 4 + i) * 0.12,
        z + 1,
        0.65,
        0.5,
        0.78,
      );
    }
    spray.flush();
  };
}

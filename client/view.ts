import * as T from "three";
import { Batch, PI } from "./art";
import { altitude, drawAnimal, drawCarcass } from "./animals";
import { drawHuman, drawVillage } from "./villageView";
import { forest, water } from "./forest";
import { clamp, ground, hash, p, shore, dist, villageCenter, type Point } from "../world/land";
import { day, kinds, year } from "../world/species";
import { worldHour } from "../world/cycle";
import { places, type PlaceId } from "../world/places";
import type { Snapshot, Visible, VisibleHuman } from "../world/sim";

export type OverviewMarker = {
  id: "jungle" | "village" | "town";
  label: string;
  sub: string;
  x: number;
  y: number;
  visible: boolean;
};
export type ProjectedBubble = {
  id: number;
  name: string;
  kind: string;
  text: string;
  x: number;
  y: number;
  drama?: "hunt" | "eat" | "alarm";
};
export type ProjectedPlace = {
  id: PlaceId;
  name: string;
  x: number;
  y: number;
};
export type WorldOverlay = {
  bubbles: ProjectedBubble[];
  places: ProjectedPlace[];
  zoom: number;
};

export function mount(
  canvas: HTMLCanvasElement,
  select: (id: number) => void,
  release: () => void,
  onOverview?: (markers: OverviewMarker[] | null) => void,
  onOverlay?: (overlay: WorldOverlay) => void,
  onSelectBuilding?: (id: string) => void,
) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(45, 1, 0.04, 900);
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const sun = new T.DirectionalLight(0xffebc2, 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, {
    left: -13,
    right: 13,
    top: 13,
    bottom: -13,
    near: 1,
    far: 90,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  const hemi = new T.HemisphereLight(0xe3f7ff, 0xc3ce9b, 1.58),
    rim = new T.DirectionalLight(0xffedcf, 1.1);
  const fill = new T.PointLight("#fff1cf", 4.2, 8, 1.8);
  const hearthLight = new T.PointLight("#ffad54", 1.2, 28, 1.4);
  hearthLight.position.set(84, ground(84, 34) + 1.8, 34);
  scene.add(fill, hearthLight);
  const fog = new T.FogExp2(0xa3cad3, 0.028);
  scene.fog = fog;
  scene.add(sun, sun.target, hemi, rim);
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      base: { value: new T.Color() },
      top: { value: new T.Color() },
      sunDir: { value: new T.Vector3(-0.4, 0.35, -0.85).normalize() },
      moonDir: { value: new T.Vector3(0.42, 0.46, 0.78).normalize() },
      night: { value: 0 },
      sun: { value: 0 },
      cloud: { value: 0.42 },
      storm: { value: 0 },
      flash: { value: 0 },
      clock: { value: 0 },
    },
    vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 dir;uniform vec3 base,top,sunDir,moonDir;uniform float night,sun,cloud,storm,flash,clock;
float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n2(p);p=p*2.03+17.;a*=.5;}return v;}
void main(){
 vec3 v=normalize(dir);
 float h=smoothstep(-.08,.65,v.y);
 vec3 col=mix(base,top,h);
 vec2 sc=floor(v.xy*520.);
 float star=fract(sin(dot(sc,vec2(127.1,311.7)))*43758.54);
 col+=night*step(.9985,star)*h*vec3(.82,.9,1.);
 float sd=distance(v,sunDir);
 col+=vec3(1.,.92,.65)*sun*(1.-smoothstep(.044,.048,sd)+.32*exp(-sd*8.));
 float md=distance(v,moonDir);
 col+=vec3(.8,.88,1.)*night*(1.-smoothstep(.024,.029,md)+.1*exp(-md*15.));
 float cover=smoothstep(-.02,.22,v.y);
 vec2 uv=v.xz/max(v.y+.38,.12)*.85;
 float drift=clock*.016;
 float c=fbm(uv*1.35+vec2(drift,drift*.37))+.35*fbm(uv*2.7-vec2(drift*1.9,drift*.5));
 float lo=.99-cloud*.58;
 float dens=smoothstep(lo,lo+.36,c)*cover;
 vec3 lit=mix(vec3(.11,.15,.26),vec3(.97,.97,.96),clamp(sun+.22-storm*.6,0.,1.));
 lit=mix(lit,vec3(.3,.34,.4),storm*.72);
 col=mix(col,lit,dens*(.42+cloud*.5));
 col+=vec3(.72,.8,1.)*flash*(.22+dens*.9);
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
}`,
  });
  const sky = new T.Mesh(new T.SphereGeometry(480, 32, 16), skyMat);
  scene.add(sky);

  // Rain streaks and drifting leaves — plain JS buffers wrapped around the view.
  const RAIN_MAX = 1100,
    rainPos = new Float32Array(RAIN_MAX * 6),
    rainSeed = new Float32Array(RAIN_MAX * 4);
  for (let i = 0; i < RAIN_MAX; i++) {
    const k = i * 4;
    rainSeed[k] = hash(i, "rx");
    rainSeed[k + 1] = hash(i, "rz");
    rainSeed[k + 2] = hash(i, "rs");
    rainSeed[k + 3] = hash(i, "rl");
  }
  const rainGeo = new T.BufferGeometry(),
    rainAttr = new T.BufferAttribute(rainPos, 3),
    rainMat = new T.LineBasicMaterial({
      color: 0xdcefff,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
    rain = new T.LineSegments(rainGeo, rainMat);
  rainAttr.setUsage(T.DynamicDrawUsage);
  rainGeo.setAttribute("position", rainAttr);
  rain.frustumCulled = false;
  rain.visible = false;
  scene.add(rain);
  function updateRain(
    t: number,
    weather: number,
    at: T.Vector3,
    flash: number,
  ) {
    const on = weather === 3 || weather === 4;
    rain.visible = on;
    if (!on) return;
    const storm = weather === 4,
      n = storm ? RAIN_MAX : Math.floor(RAIN_MAX * 0.52),
      box = 38,
      hgt = 24,
      slant = storm ? 0.5 : 0.22,
      fall = storm ? 1.32 : 1;
    for (let i = 0; i < n; i++) {
      const k = i * 4,
        o = i * 6,
        x0 = rainSeed[k],
        z0 = rainSeed[k + 1],
        speed = 17 + rainSeed[k + 2] * 10,
        len = (0.45 + rainSeed[k + 3] * 0.6) * (storm ? 1.3 : 1),
        y = at.y + 13 - ((x0 * hgt + t * speed * fall) % hgt),
        x = at.x + ((z0 * box + t * slant * 9 * fall) % box) - box / 2,
        z =
          at.z +
          ((rainSeed[k + 2] * box + t * slant * 3.4 * fall) % box) -
          box / 2;
      rainPos[o] = x;
      rainPos[o + 1] = y;
      rainPos[o + 2] = z;
      rainPos[o + 3] = x + slant * len;
      rainPos[o + 4] = y - len;
      rainPos[o + 5] = z + slant * 0.35 * len;
    }
    rainGeo.setDrawRange(0, n * 2);
    rainAttr.needsUpdate = true;
    rainMat.opacity = (storm ? 0.66 : 0.48) + clamp(flash) * 0.25;
    rainMat.color
      .set(storm ? "#c3dcff" : "#e4f2ff")
      .lerp(new T.Color("#ffffff"), clamp(flash));
  }
  const LEAF_MAX = 90,
    leafPos = new Float32Array(LEAF_MAX * 3),
    leafSeed = new Float32Array(LEAF_MAX * 4);
  for (let i = 0; i < LEAF_MAX; i++) {
    const k = i * 4;
    leafSeed[k] = hash(i, "lx");
    leafSeed[k + 1] = hash(i, "lz");
    leafSeed[k + 2] = hash(i, "ly");
    leafSeed[k + 3] = hash(i, "lp");
  }
  const leafGeo = new T.BufferGeometry(),
    leafAttr = new T.BufferAttribute(leafPos, 3),
    leafMat = new T.PointsMaterial({
      color: 0x9bc653,
      size: 0.14,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
    leaves = new T.Points(leafGeo, leafMat);
  leafAttr.setUsage(T.DynamicDrawUsage);
  leafGeo.setAttribute("position", leafAttr);
  leaves.frustumCulled = false;
  leaves.visible = false;
  scene.add(leaves);
  function updateLeaves(t: number, weather: number, season: number, at: T.Vector3) {
    const autumn = season === 2;
    const winter = season === 3;
    const force =
      weather === 4
        ? 1
        : weather === 3
          ? 0.62
          : weather === 1
            ? 0.55
            : autumn
              ? 0.45
              : winter
                ? 0.38
                : 0;
    leaves.visible = force > 0;
    if (!force) return;
    leafMat.color.set(winter ? "#e6f2fa" : autumn ? "#dd8428" : "#9bc653");
    const n = weather === 4 || autumn ? LEAF_MAX : Math.floor(LEAF_MAX * 0.62),
      box = 32,
      speed = (winter ? 0.9 : 1.8) + force * (winter ? 2.1 : 5.2);
    for (let i = 0; i < n; i++) {
      const k = i * 4,
        o = i * 3,
        x = at.x + ((leafSeed[k] * box + t * speed * 0.94) % box) - box / 2,
        z = at.z + ((leafSeed[k + 1] * box + t * speed * 0.34) % box) - box / 2;
      leafPos[o] = x;
      leafPos[o + 1] = winter
        ? at.y + 6 - ((t * 1.15 + leafSeed[k + 2] * 7) % 7.2)
        : at.y -
          0.8 +
          leafSeed[k + 2] * 7 +
          Math.sin(t * (1.4 + leafSeed[k + 3] * 2) + i) * 0.9;
      leafPos[o + 2] = z;
    }
    leafGeo.setDrawRange(0, n);
    leafAttr.needsUpdate = true;
    leafMat.size = (winter ? 0.14 : 0.11) + force * 0.06;
  }
  const updateForest = forest(scene),
    updateWater = water(scene);
  const animalMat = new T.MeshStandardMaterial({
    roughness: 0.92,
    flatShading: true,
  });
  const animals = new Batch(animalMat, true),
    humans = new Batch(animalMat, true),
    villageBatch = new Batch(animalMat, true),
    fx = new Batch(new T.MeshBasicMaterial({ side: T.DoubleSide }), true),
    fruit = new Batch(animalMat, true);
  const shade = new Batch(
    new T.MeshBasicMaterial({
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
    true,
  );
  scene.add(animals.root, humans.root, villageBatch.root, fx.root, shade.root, fruit.root);
  let snapshot: Snapshot,
    focus = 1,
    follow = true,
    yaw = 0.34,
    pitch = 0.206,
    zoom = 3.66,
    targetZoom = zoom,
    drag = false,
    px = 0,
    py = 0,
    traveled = 0,
    prev = 0,
    quality = 1.35,
    lastQuality = 0,
    slow = 0,
    compact = false;
  const look = new T.Vector3(),
    center = new T.Vector3(),
    desired = new T.Vector3(),
    overviewAnchor = new T.Vector3(44, ground(44, 22) + 2, 22);
  let lastOverviewEmit = 0,
    wasOverview = false;
  const current = new Map<number, Visible>(),
    currentHumans = new Map<number, VisibleHuman>();
  const hits: { id: number; x: number; y: number; r: number; d: number }[] = [];
  const buildingHits: { id: string; x: number; y: number; r: number; d: number }[] = [];
  let selectedBuildingId: string | null = null;
  function resize() {
    camera.aspect = canvas.clientWidth / canvas.clientHeight;
    camera.fov = camera.aspect < 0.85 ? 59 : 45;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, quality));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  }
  window.addEventListener("resize", resize);
  resize();
  function pan(x: number, y: number) {
    if (follow) {
      follow = false;
      release();
    }
    const speed = zoom * 0.0016;
    center.x = clamp(
      center.x + speed * (-x * Math.cos(yaw) - y * Math.sin(yaw)),
      -108,
      144,
    );
    center.z = clamp(
      center.z + speed * (x * Math.sin(yaw) - y * Math.cos(yaw)),
      -108,
      108,
    );
    center.y = ground(center.x, center.z) + 0.55;
  }
  const contacts = new Map<number, Point>();
  let pinch = 0;
  canvas.onpointerdown = (e) => {
    contacts.set(e.pointerId, p(e.clientX, e.clientY));
    drag = true;
    canvas.setPointerCapture(e.pointerId);
    px = e.clientX;
    py = e.clientY;
    traveled = 0;
  };
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onpointermove = (e) => {
    if (!drag) return;
    contacts.set(e.pointerId, p(e.clientX, e.clientY));
    let dx = e.clientX - px,
      dy = e.clientY - py;
    traveled += Math.abs(dx) + Math.abs(dy);
    if (contacts.size > 1) {
      const [a, b] = Array.from(contacts.values()),
        d = dist(a, b);
      if (pinch) adjust(pinch / d);
      pinch = d;
    } else if (e.buttons === 2 || e.shiftKey || (!follow && e.buttons === 1))
      pan(dx, dy);
    else {
      yaw -= dx * 0.006;
      pitch = clamp(pitch + dy * 0.005, 0.028, 1.53);
    }
    px = e.clientX;
    py = e.clientY;
  };
  canvas.onpointerup = (e) => {
    contacts.delete(e.pointerId);
    drag = false;
    pinch = 0;
    if (traveled < 6 && e.button === 0) {
      const a = hits
        .filter((h) => Math.hypot(h.x - e.clientX, h.y - e.clientY) < h.r)
        .sort((a, b) => a.d - b.d)[0];
      if (a) {
        select(a.id);
      } else if (onSelectBuilding) {
        const b = buildingHits
          .filter((h) => Math.hypot(h.x - e.clientX, h.y - e.clientY) < h.r)
          .sort((a, b) => a.d - b.d)[0];
        if (b) onSelectBuilding(b.id);
      }
    }
  };
  canvas.onpointercancel = () => {
    drag = false;
    contacts.clear();
    pinch = 0;
  };
  function adjust(factor: number) {
    targetZoom = clamp(targetZoom * factor, 1.95, 240);
  }
  canvas.onwheel = (e) => {
    e.preventDefault();
    adjust(Math.exp(clamp(e.deltaY * 0.0015, -1, 1)));
  };
  function key(e: KeyboardEvent) {
    if ((e.target as Element)?.closest("input,dialog")) return;
    if (e.key === "=" || e.key === "+") adjust(0.75);
    if (e.key === "-") adjust(1.33);
    if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      pan(
        e.key === "ArrowLeft" ? 32 : e.key === "ArrowRight" ? -32 : 0,
        e.key === "ArrowUp" ? 32 : e.key === "ArrowDown" ? -32 : 0,
      );
    }
  }
  window.addEventListener("keydown", key);
  const cameraFocus = new T.Vector3();
  // Clip foreground foliage around the sight line while keeping the canopy intact elsewhere.
  const handled = new Set<T.Material>();
  scene.traverse((o) => {
    if (
      !(o instanceof T.InstancedMesh) ||
      o.parent === animals.root ||
      !(o.material instanceof T.MeshLambertMaterial) ||
      handled.has(o.material)
    )
      return;
    const mat = o.material;
    handled.add(mat);
    const original = mat.onBeforeCompile.bind(mat);
    mat.onBeforeCompile = (shader, ren) => {
      original(shader, ren);
      shader.uniforms.subject = { value: cameraFocus };
      shader.vertexShader =
        "uniform vec3 subject;\n" +
        shader.vertexShader.replace(
          "#include <project_vertex>",
          `
 vec3 delta=subject-cameraPosition;float fraction=dot(instanceMatrix[3].xyz-cameraPosition,delta)/max(dot(delta,delta),0.01);
 vec3 nearest=cameraPosition+delta*clamp(fraction,0.,1.);
 if(length(delta)<45. && fraction<1.08 && distance(nearest.xz,instanceMatrix[3].xz)<min(3.0,0.48+0.17*length(delta)) && instanceMatrix[3].y>subject.y-1.2 && (instanceMatrix[1].y>0.35 || instanceMatrix[3].y>subject.y-.3))transformed=vec3(0.);
 #include <project_vertex>`,
        );
    };
    mat.customProgramCacheKey = () => String(handled.size) + "-" + mat.uuid;
  });
  let ready = false,
    received = 0,
    lastOverlay = 0;
  const previous = new Map<number, Point>(),
    previousHumans = new Map<number, Point>();
  const naturalPlaces = new Set<PlaceId>(["hollow", "leafy", "lookout", "soak", "cove"]);
  const placeList = Object.values(places).filter((pl) => naturalPlaces.has(pl.id));
  function frame(ms: number) {
    requestAnimationFrame(frame);
    if (!snapshot || document.hidden) return;
    const dt = clamp((ms - prev) / 1000, 0.001, 0.48);
    prev = ms;
    const t = ms * 0.001;
    const blend = 1 - Math.exp(-dt * 3.3);
    for (const a of snapshot.animals) {
      const v = current.get(a.id);
      if (!v) {
        current.set(a.id, { ...a });
        continue;
      }
      const from = previous.get(a.id) ?? a,
        progress = clamp((ms - received) / 1000);
      const x = from.x + (a.x - from.x) * progress,
        z = from.z + (a.z - from.z) * progress,
        angle =
          v.angle +
          Math.atan2(Math.sin(a.angle - v.angle), Math.cos(a.angle - v.angle)) *
            blend;
      Object.assign(v, a, {
        x,
        z,
        angle,
        moving: a.moving || Math.hypot(a.x - x, a.z - z) > 0.035,
      });
    }
    for (const h of snapshot.humans ?? []) {
      const v = currentHumans.get(h.id);
      if (!v) {
        currentHumans.set(h.id, { ...h });
        continue;
      }
      const from = previousHumans.get(h.id) ?? h,
        progress = clamp((ms - received) / 1000);
      const x = from.x + (h.x - from.x) * progress,
        z = from.z + (h.z - from.z) * progress,
        angle =
          v.angle +
          Math.atan2(Math.sin(h.angle - v.angle), Math.cos(h.angle - v.angle)) *
            blend;
      Object.assign(v, h, {
        x,
        z,
        angle,
        moving: h.moving || Math.hypot(h.x - x, h.z - z) > 0.035,
      });
    }
    const heroAnimal = current.get(focus),
      heroHuman = heroAnimal ? undefined : currentHumans.get(focus),
      hero =
        heroAnimal ??
        heroHuman ??
        current.get(snapshot.fox) ??
        current.values().next().value;
    if (!hero) return;
    const size = (a: Visible) =>
      kinds[a.kind].size *
      (0.56 +
        0.44 *
          clamp((snapshot.time - a.born) / Math.min(year * 4, a.life * 0.12)));
    const isHumanHero = hero === heroHuman;
    const s = isHumanHero ? 1.25 : size(hero as Visible),
      level = snapshot.level;
    const hour = worldHour(snapshot.origin + snapshot.time),
      weather = snapshot.weather,
      elev = Math.sin(((hour - 6) * PI) / 12),
      daylight = clamp(elev * 2 + 0.17),
      stormW = weather === 4,
      rainW = weather === 3,
      mistW = weather === 2,
      heatW = weather === 5,
      dim = stormW ? 0.32 : rainW ? 0.5 : mistW ? 0.78 : heatW ? 0.88 : 1,
      light = daylight * dim,
      warm =
        clamp(1 - Math.min(Math.abs(hour - 6.5), Math.abs(hour - 17.5)) * 0.7) *
        (rainW || stormW ? 0.25 : 1);
    let flash = 0;
    if (stormW) {
      const w = t * 0.62,
        seg = Math.floor(w),
        u = w - seg;
      if (hash(seg, "bolt") < 0.22)
        flash =
          Math.max(0, 1 - u * 10) +
          0.6 * Math.max(0, 1 - Math.abs(u - 0.17) * 16);
    }
    if (follow)
      center.set(
        hero.x,
        isHumanHero
          ? ground(hero.x, hero.z) + (hero.act === "Sleeping" ? 0.35 : 0.96)
          : altitude(hero as Visible, t, level) +
              s * (hero.act === "Sleeping" ? 0.37 : 0.59),
        hero.z,
      );
    zoom += (targetZoom - zoom) * blend;
    const overviewBlend = clamp((zoom - 68) / 56);
    const targetLook =
      overviewBlend > 0
        ? center.clone().lerp(overviewAnchor, overviewBlend * 0.92)
        : center;
    if (!ready) {
      look.copy(targetLook);
      ready = true;
    }
    look.lerp(targetLook, 1 - Math.exp(-dt * 6));
    const d =
      zoom *
      (1 + (Math.max(0.52, s) - 1) * clamp((14 - zoom) / 10)) *
      (camera.aspect < 0.85 ? 1.33 : 1);
    const autoAngle =
      zoom <= 42
        ? 0.17 + Math.max(0, zoom - 5) * 0.015
        : Math.min(0.84, 0.725 + (zoom - 42) * 0.0008);
    const angle = Math.max(pitch, autoAngle),
      reach = Math.cos(angle) * d;
    if (!drag && overviewBlend > 0.25) {
      const targetYaw = 0.08;
      yaw += Math.atan2(Math.sin(targetYaw - yaw), Math.cos(targetYaw - yaw)) * (1 - Math.exp(-dt * 2.2)) * overviewBlend;
    }
    desired.set(
      look.x + reach * Math.sin(yaw),
      look.y + Math.sin(angle) * d,
      look.z + reach * Math.cos(yaw),
    );
    desired.y = Math.max(
      desired.y,
      ground(desired.x, desired.z) + 0.45,
      level + 0.32,
    );
    fill.position
      .copy(look)
      .add(new T.Vector3(1.1, 1.7, 1.55).multiplyScalar(Math.max(0.7, s)));
    fill.color.set("#8fb0ff").lerp(new T.Color("#fff1cf"), clamp(light));
    fill.intensity =
      zoom < 14 ? (0.5 + light * 5.3) * Math.max(0.7, s) ** 1.8 : 0;
    camera.position.copy(desired);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    cameraFocus.copy(look);
    const dayFog = [
      "#b2dfd9",
      "#9db7bf",
      "#e2c8a2",
      "#cfe0ec",
    ][snapshot.season] ?? "#b2dfd9";
    const weatherFog = [
      dayFog,
      "#b6dde2",
      "#d6e8e3",
      "#8ea5b0",
      "#5e6c7a",
      "#f1d5a4",
    ][weather] ?? dayFog;
    fog.color
      .set("#070f1e")
      .lerp(new T.Color(weather === 0 ? dayFog : weatherFog), clamp(light * 1.2))
      .lerp(new T.Color(snapshot.season === 2 ? "#ffa55e" : "#ffb178"), warm * 0.42 + (snapshot.season === 2 ? 0.08 : 0))
      .lerp(new T.Color("#dbe8ff"), clamp(flash * 0.5));
    fog.density =
      ((stormW ? 0.047 : rainW ? 0.04 : mistW ? 0.064 : heatW ? 0.02 : 0.022) +
        (1 - daylight) * 0.006) /
      (1 + zoom * 0.036);
    sky.position.copy(camera.position);
    skyMat.uniforms.base.value.copy(fog.color);
    skyMat.uniforms.top.value
      .set("#040a16")
      .lerp(
        new T.Color(
          stormW
            ? "#3a4552"
            : rainW
              ? "#687f90"
              : mistW
                ? "#aac3c7"
                : heatW
                  ? "#8ac4ef"
                  : "#58baf1",
        ),
        light,
      );
    skyMat.uniforms.night.value = clamp(1 - daylight * 3.2);
    skyMat.uniforms.sun.value = clamp(
      daylight * (stormW ? 0.12 : rainW ? 0.3 : mistW ? 0.4 : 1),
    );
    skyMat.uniforms.cloud.value =
      [0.42, 0.62, 0.58, 0.9, 1.0, 0.3][weather] ?? 0.42;
    skyMat.uniforms.storm.value = stormW ? 1 : rainW ? 0.45 : mistW ? 0.18 : 0;
    skyMat.uniforms.flash.value = flash;
    skyMat.uniforms.clock.value = t;
    const sunOff = new T.Vector3(
      -10 + 16 * Math.cos((hour * PI) / 12),
      18 + light * 12,
      -9,
    );
    sun.color
      .set("#7f9fe0")
      .lerp(
        new T.Color(
          snapshot.season === 3
            ? "#ddeeff"
            : snapshot.season === 2
              ? "#ffdb9c"
              : "#fff3ca",
        ),
        clamp(light * 1.15 + warm * 0.5),
      );
    sun.position.copy(look).add(sunOff);
    sun.target.position.copy(look);
    sun.intensity = (snapshot.season === 3 ? 0.85 : 1) * (0.16 + light * 2.5 + warm * 0.4) + flash * 3.2;
    sun.castShadow = zoom < 30 && !compact;
    skyMat.uniforms.sunDir.value.copy(sunOff).normalize();
    hemi.intensity = 0.24 + light * 1.58 + flash * 1.8;
    hemi.color
      .set("#263a63")
      .lerp(new T.Color("#e0f4ff"), light)
      .lerp(new T.Color("#eef4ff"), clamp(flash));
    hemi.groundColor.set("#10161b").lerp(new T.Color("#c0bc8b"), light);
    rim.position.set(5, 4, 6);
    rim.intensity = 0.1 + light * 0.72 + warm * 0.34 + flash * 0.6;
    updateForest(t, camera, weather, snapshot.season, compact);
    updateWater(t, level, 0.1 + 0.9 * light + flash * 0.25);
    updateRain(t, weather, look, flash);
    updateLeaves(t, weather, snapshot.season, look);
    hearthLight.intensity = 0.6 + (1 - daylight) * 5.2;
    animals.reset();
    humans.reset();
    villageBatch.reset();
    fx.reset();
    shade.reset();
    fruit.reset();
    hits.length = 0;
    buildingHits.length = 0;
    const screen = new T.Vector3();
    if (snapshot.village) {
      drawVillage(villageBatch, fx, snapshot.village, t, daylight, snapshot.season, selectedBuildingId, snapshot.humans ?? []);
      for (const bld of snapshot.village.buildings) {
        const by = ground(bld.at.x, bld.at.z);
        const distance = screen.set(bld.at.x, by + 1.1, bld.at.z).distanceTo(camera.position);
        screen.project(camera);
        if (distance < 95 && screen.z < 1 && Math.abs(screen.x) <= 1.2 && Math.abs(screen.y) <= 1.2) {
          buildingHits.push({
            id: bld.id,
            x: (screen.x + 1) * innerWidth * 0.5,
            y: (1 - screen.y) * innerHeight * 0.5,
            r: clamp((innerHeight * 1.9) / Math.max(4, distance), 20, 145),
            d: distance,
          });
        }
      }
    }
    const wantOverlay = !!onOverlay && ms - lastOverlay > 90;
    const bubbles: (ProjectedBubble & { d: number })[] = [];
    for (const c of snapshot.carcasses ?? [])
      if (dist(look, c) < 42) {
        const cy = ground(c.x, c.z);
        drawCarcass(animals, c, cy);
        if (c.ratio > 0.5)
          shade.add("round", "#5b1e18", c.x, cy + 0.015, c.z, 0.34, 0.03, 0.34);
      }
    for (const data of snapshot.animals) {
      const a = current.get(data.id)!,
        r = size(a),
        y = altitude(a, t, level),
        distance = screen
          .set(a.x, y + r * 0.5, a.z)
          .distanceTo(camera.position);
      screen.project(camera);
      if (
        Math.abs(screen.x) > 1.5 ||
        Math.abs(screen.y) > 1.5 ||
        screen.z > 1 ||
        distance > 110 + zoom
      )
        continue;
      if (zoom > 24)
        screen
          .set(a.x, Math.max(y + 1, ground(a.x, a.z) + 13), a.z)
          .project(camera);
      const x = (screen.x + 1) * innerWidth * 0.5,
        sy = (1 - screen.y) * innerHeight * 0.5;
      hits.push({
        id: a.id,
        x,
        y: sy,
        r: clamp((innerHeight * r * 0.74) / distance, 12, 154),
        d: distance,
      });
      drawAnimal(animals, a, y, t, r, distance < 17);
      if (shore(a.x, a.z) > 0)
        shade.add(
          "round",
          "#202817",
          a.x,
          ground(a.x, a.z) + 0.017,
          a.z,
          r * 0.42,
          0.054 * r,
          r * 0.67,
          0,
          a.angle,
        );
      if (distance < 34) {
        if (a.act === "Hunting" && a.moving) {
          for (let k = 0; k < 2; k++) {
            const age = (t * 2.5 + k * 0.5 + a.id) % 1;
            fx.add(
              "ball",
              "#b99867",
              a.x - Math.sin(a.angle) * (0.3 + age * 0.6),
              y + 0.06 + age * 0.25,
              a.z - Math.cos(a.angle) * (0.3 + age * 0.6),
              0.08 * (1 - age * 0.6),
              0.06 * (1 - age * 0.6),
              0.08 * (1 - age * 0.6),
            );
          }
        } else if (a.act === "Eating" && !a.moving) {
          const hop = (t * 3 + a.id) % 1;
          fx.add(
            "ball",
            "#9b3a2c",
            a.x + Math.sin(a.angle) * 0.45 * r + Math.sin(t * 7) * 0.06,
            y + 0.08 + Math.sin(hop * PI) * 0.16,
            a.z + Math.cos(a.angle) * 0.45 * r + Math.cos(t * 6) * 0.06,
            0.045,
            0.045,
            0.045,
          );
        } else if (
          a.act === "Drinking" ||
          a.act === "Bathing" ||
          a.act === "Fishing"
        ) {
          const ring = (t * 1.4 + a.id) % 1;
          fx.add(
            "rod",
            "#c9f5ff",
            a.x + Math.sin(a.angle) * 0.35 * r,
            Math.max(y, level) + 0.03,
            a.z + Math.cos(a.angle) * 0.35 * r,
            0.16 + ring * 0.55,
            0.014,
            0.16 + ring * 0.55,
          );
        }
      }
      if (
        wantOverlay &&
        distance < 36 &&
        Math.abs(screen.x) < 0.92 &&
        Math.abs(screen.y) < 0.88 &&
        screen.z < 1 &&
        !(follow && a.id === focus)
      ) {
        const recentThought =
          a.thought &&
          a.thoughtAt != null &&
          snapshot.time - a.thoughtAt < 12
            ? a.thought
            : a.act === "Hunting"
              ? "Stalking prey"
              : a.act === "Eating"
                ? a.doing || "Eating fresh catch"
                : a.act === "Fleeing"
                  ? "Danger! Fleeing"
                  : a.act === "Calling"
                    ? "Warning call!"
                    : "";
        if (recentThought) {
          const headScreen = new T.Vector3(
            a.x,
            y + Math.max(0.7, r * 0.95) + 0.38,
            a.z,
          ).project(camera);
          const bx = (headScreen.x + 1) * innerWidth * 0.5,
            by = (1 - headScreen.y) * innerHeight * 0.5;
          const inHudMargin =
            by < 118 ||
            by > innerHeight - 110 ||
            bx < 95 ||
            bx > innerWidth - 95 ||
            (bx < 425 && by < 155);
          if (!inHudMargin && headScreen.z < 1) {
            bubbles.push({
              id: a.id,
              name: a.name,
              kind: a.kind,
              text: recentThought,
              x: bx,
              y: by,
              drama:
                a.act === "Hunting"
                  ? "hunt"
                  : a.act === "Eating"
                    ? "eat"
                    : a.act === "Fleeing" || a.act === "Calling"
                      ? "alarm"
                      : undefined,
              d: distance,
            });
          }
        }
      }
      if (zoom > 24)
        fx.add(
          "ball",
          a.id === focus ? "#ffbd4c" : "#fff2c1",
          a.x,
          Math.max(y + 1, ground(a.x, a.z) + 13),
          a.z,
          zoom * 0.004,
          zoom * 0.004,
          zoom * 0.004,
        );
    }
    for (const data of snapshot.humans ?? []) {
      const h = currentHumans.get(data.id)!;
      if (!h) continue;
      const y = ground(h.x, h.z),
        distance = screen
          .set(h.x, y + 0.95, h.z)
          .distanceTo(camera.position);
      screen.project(camera);
      if (
        Math.abs(screen.x) > 1.5 ||
        Math.abs(screen.y) > 1.5 ||
        screen.z > 1 ||
        distance > 110 + zoom
      )
        continue;
      if (zoom > 24)
        screen.set(h.x, Math.max(y + 1, ground(h.x, h.z) + 13), h.z).project(camera);
      const x = (screen.x + 1) * innerWidth * 0.5,
        sy = (1 - screen.y) * innerHeight * 0.5;
      hits.push({
        id: h.id,
        x,
        y: sy,
        r: clamp((innerHeight * 1.15 * 0.74) / distance, 14, 154),
        d: distance,
      });
      const tuckedIndoors =
        !h.moving &&
        (h.act === "Sheltering" || h.act === "Sleeping") &&
        (snapshot.village?.buildings ?? []).some(
          (bld) =>
            bld.built &&
            (bld.kind === "hut" || bld.kind === "granary" || bld.kind === "smokehouse") &&
            Math.hypot(h.x - bld.at.x, h.z - bld.at.z) <= 1.65,
        );
      if (!tuckedIndoors) {
        drawHuman(humans, h, y, t, snapshot.time, distance < 19);
        shade.add("round", "#202817", h.x, y + 0.017, h.z, 0.36, 0.05, 0.42, 0, h.angle);
      }
      if (distance < 34) {
        if ((h.act === "Chopping" || h.act === "Building" || h.act === "Quarrying") && !h.moving) {
          const swingBeat = Math.max(0, Math.sin(t * 7 + h.id));
          if (swingBeat > 0.35) {
            const chipColor =
              h.act === "Chopping"
                ? "#d6a45e"
                : h.act === "Quarrying"
                  ? "#a8ada6"
                  : "#eed49a";
            for (let k = 0; k < 3; k++) {
              const burst = ((t * 3.5 + k * 0.33 + h.id) % 1);
              fx.add(
                "box",
                chipColor,
                h.x + Math.sin(h.angle + k - 1) * (0.45 + burst * 0.45),
                y + 0.72 + Math.sin(burst * PI) * 0.35,
                h.z + Math.cos(h.angle + k - 1) * (0.45 + burst * 0.45),
                0.06,
                0.04,
                0.04,
                burst * 3,
                k,
              );
            }
          }
        } else if (h.act === "Tending" && !h.moving) {
          const drop = (t * 2.2 + h.id) % 1;
          fx.add(
            "ball",
            "#a4de77",
            h.x + Math.sin(h.angle) * 0.45,
            y + 0.35 + drop * 0.35,
            h.z + Math.cos(h.angle) * 0.45,
            0.05,
            0.05,
            0.05,
          );
          fx.add(
            "ball",
            "#76cfff",
            h.x + Math.sin(h.angle + 0.35) * 0.55,
            y + 0.58 - drop * 0.4,
            h.z + Math.cos(h.angle + 0.35) * 0.55,
            0.045,
            0.06,
            0.045,
          );
        } else if (h.act === "Hunting" && h.moving) {
          const dash = (t * 2.5 + h.id) % 1;
          fx.add(
            "ball",
            "#b99867",
            h.x - Math.sin(h.angle) * (0.3 + dash * 0.5),
            y + 0.06 + dash * 0.2,
            h.z - Math.cos(h.angle) * (0.3 + dash * 0.5),
            0.07,
            0.05,
            0.07,
          );
        }
      }
      if (
        wantOverlay &&
        distance < 38 &&
        Math.abs(screen.x) < 0.92 &&
        Math.abs(screen.y) < 0.88 &&
        screen.z < 1 &&
        !(follow && h.id === focus)
      ) {
        const recentHumanText =
          h.thought &&
          h.thoughtAt != null &&
          snapshot.time - h.thoughtAt < 14
            ? h.thought
            : ["Chopping", "Quarrying", "Building", "Tending", "Hunting", "Carrying", "Defending"].includes(h.act)
              ? h.doing || h.act
              : "";
        if (recentHumanText) {
          const headScreen = new T.Vector3(h.x, y + 1.9, h.z).project(camera);
          const bx = (headScreen.x + 1) * innerWidth * 0.5,
            by = (1 - headScreen.y) * innerHeight * 0.5;
          const inHudMargin =
            by < 118 ||
            by > innerHeight - 110 ||
            bx < 95 ||
            bx > innerWidth - 95 ||
            (bx < 425 && by < 155);
          if (!inHudMargin && headScreen.z < 1) {
            bubbles.push({
              id: h.id,
              name: h.name,
              kind: h.role,
              text: recentHumanText,
              x: bx,
              y: by,
              drama:
                h.act === "Hunting" || h.act === "Chopping"
                  ? "hunt"
                  : h.act === "Defending"
                    ? "alarm"
                    : h.act === "Building" || h.act === "Tending"
                      ? "eat"
                      : undefined,
              d: distance,
            });
          }
        }
      }
      if (zoom > 24)
        fx.add(
          "ball",
          h.id === focus ? "#ffbd4c" : "#8fd6a8",
          h.x,
          Math.max(y + 1, ground(h.x, h.z) + 13),
          h.z,
          zoom * 0.0045,
          zoom * 0.0045,
          zoom * 0.0045,
        );
    }
    for (const pt of snapshot.fruit)
      if (dist(look, pt) < 28) {
        const y0 = ground(pt.x, pt.z);
        fruit.add("round", "#fd7b27", pt.x, y0 + 0.11, pt.z, 0.11, 0.11, 0.11);
        fruit.add("leaf", "#3e7834", pt.x - 0.08, y0 + 0.02, pt.z, 0.13, 0.22, 0.12, 0.65, 0.4, 0);
        fruit.add("leaf", "#4c8a3d", pt.x + 0.08, y0 + 0.02, pt.z, 0.12, 0.2, 0.12, 0.65, -1.9, 0);
      }
    for (const bm of snapshot.bamboo ?? [])
      if (dist(look, bm) < 34) {
        const y0 = ground(bm.x, bm.z);
        if (bm.tall) {
          fruit.add("stem", "#6a9536", bm.x, y0 + 1.05, bm.z, 0.075, 2.2, 0.075, 0.04, bm.x);
          fruit.add("leaf", "#8cb943", bm.x + 0.09, y0 + 1.9, bm.z, 0.18, 0.46, 0.14, 0.9, bm.z);
        } else {
          fruit.add("stem", "#7a7344", bm.x, y0 + 0.14, bm.z, 0.068, 0.3, 0.068);
        }
      }
    for (const ch of snapshot.caches ?? [])
      if (dist(look, ch) < 28)
        fruit.add(
          "round",
          "#785233",
          ch.x,
          ground(ch.x, ch.z) + 0.07,
          ch.z,
          0.22,
          0.12,
          0.22,
        );
    for (const dp of snapshot.depleted ?? [])
      if (dist(look, dp) < 28)
        shade.add(
          "round",
          "#5a5230",
          dp.x,
          ground(dp.x, dp.z) + 0.018,
          dp.z,
          0.32,
          0.025,
          0.32,
        );
    for (let i = 0; i < 176 && zoom < 40; i++) {
      const x = look.x + ((hash(i, 2) * 32 - (look.x % 32) + 48) % 32) - 16,
        z = look.z + ((hash(i, 3) * 32 - (look.z % 32) + 48) % 32) - 16;
      const y =
        Math.max(level, ground(x, z)) + 1.15 + 0.82 * Math.sin(t * 0.78 + i);
      if (Math.hypot(camera.position.x - x, camera.position.z - z) < 2.6)
        continue;
      if (i % 4 === 0 && daylight > 0.1 && !rainW && !stormW) {
        const z1 = z + Math.sin(t + i) * 0.72,
          x1 = x + Math.cos(t + i) * 0.76;
        if (Math.abs(shore(x, z)) < 3) {
          fx.add("stem", "#1598ae", x1, y, z1, 0.012, 0.21, 0.012, 1.57);
          for (const sign of [-1, 1])
            fx.add(
              "wing",
              "#c4e0e0",
              x1 + sign * 0.065,
              y,
              z1,
              0.112,
              0.009,
              0.031,
              0,
              0.37 * sign,
              Math.sin(t * 27) * 0.5,
            );
        } else {
          fx.add(
            "round",
            "#f8ba20",
            x1,
            Math.max(ground(x, z), level) + 0.38,
            z1,
            0.028,
            0.026,
            0.052,
          );
          fx.add(
            "rod",
            "#211814",
            x1,
            Math.max(ground(x, z), level) + 0.38,
            z1,
            0.027,
            0.023,
            0.027,
            1.57,
          );
        }
      } else if (i % 3 === 0 && daylight > 0.1 && !rainW && !stormW) {
        for (const j of [-1, 1])
          fx.add(
            "wing",
            i % 2 ? "#ff981a" : "#58d6fa",
            x + Math.sin(t + i) + 0.052 * j,
            y,
            z,
            0.061,
            0.013,
            0.074,
            0,
            0,
            j * Math.sin(t * 16 + i),
          );
      } else if (daylight < 0.6 && !rainW && !stormW) {
        const r = 0.014 + 0.011 * Math.sin(t * 2 + i);
        fx.add("ball", "#dcff77", x + Math.sin(t + i), y, z, r, r, r);
      }
    }
    if (zoom < 10)
      for (let i = 0; i < 24; i++) {
        const x = 1.64 + Math.sin(t * 0.22 + i * 0.4) * 0.09,
          z = 9 + ((i * 0.12 + t * 0.19) % 3);
        fx.add(
          "ball",
          "#392825",
          x,
          ground(x, z) + 0.014,
          z,
          0.01,
          0.013,
          0.023,
        );
      }
    animals.flush();
    humans.flush();
    villageBatch.flush();
    shade.flush();
    fx.flush();
    fruit.flush();
    renderer.render(scene, camera);
    canvas.dataset.ready = "true";
    if (onOverview) {
      const inOverview = zoom >= 68;
      if (inOverview && ms - lastOverviewEmit > 50) {
        lastOverviewEmit = ms;
        wasOverview = true;
        const proj = new T.Vector3();
        const structures = (snapshot.village?.buildings ?? []).filter((b) => b.kind !== "hearth");
        const builtCount = structures.filter((b) => b.built).length;
        const totalBuildings = structures.length;
        const regionPts: [OverviewMarker["id"], string, string, number, number][] = [
          ["jungle", "Jungle", "26 species · Ember", 0, 10],
          [
            "village",
            "Timberedge Village",
            `${builtCount}/${totalBuildings} built · ${snapshot.village?.population ?? 8} villagers`,
            villageCenter.x,
            villageCenter.z,
          ],
        ];
        onOverview(
          regionPts.map(([id, label, sub, rx, rz]) => {
            proj.set(rx, ground(rx, rz) + 8, rz).project(camera);
            return {
              id,
              label,
              sub,
              x: clamp((proj.x + 1) * innerWidth * 0.5, 75, innerWidth - 130),
              y: clamp((1 - proj.y) * innerHeight * 0.5, 95, innerHeight - 105),
              visible: proj.z < 1 && Math.abs(proj.x) <= 1.08 && Math.abs(proj.y) <= 1.08,
            };
          }),
        );
      } else if (!inOverview && wasOverview) {
        wasOverview = false;
        onOverview(null);
      }
    }
    if (wantOverlay) {
      lastOverlay = ms;
      const projectedPlaces: ProjectedPlace[] = [];
      if (zoom > 6 && zoom < 68) {
        for (const pl of placeList) {
          const d = Math.hypot(pl.at.x - camera.position.x, pl.at.z - camera.position.z);
          if (d > 95 && zoom < 45) continue;
          const v = new T.Vector3(
            pl.at.x,
            Math.max(level, ground(pl.at.x, pl.at.z)) + 1.4,
            pl.at.z,
          ).project(camera);
          const sx = (v.x + 1) * innerWidth * 0.5,
            sy = (1 - v.y) * innerHeight * 0.5;
          const inHudMargin =
            sy < 115 ||
            sy > innerHeight - 108 ||
            sx < 95 ||
            sx > innerWidth - 95 ||
            (sx < 425 && sy < 155);
          if (v.z < 1 && !inHudMargin) {
            projectedPlaces.push({
              id: pl.id,
              name: pl.name,
              x: sx,
              y: sy,
            });
          }
        }
      }
      bubbles.sort((u, v) => u.d - v.d);
      const shownBubbles = bubbles.slice(0, 4).map(({ d: _d, ...b }) => b);
      for (let i = 0; i < shownBubbles.length; i++) {
        for (let j = 0; j < i; j++) {
          const prev = shownBubbles[j],
            cur = shownBubbles[i];
          if (Math.abs(prev.x - cur.x) < 165 && Math.abs(prev.y - cur.y) < 54) {
            cur.y = Math.max(120, prev.y - 58);
          }
        }
      }
      onOverlay!({
        bubbles: shownBubbles,
        places: projectedPlaces.slice(0, 6),
        zoom,
      });
    }
    slow = dt > 0.06 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 7 && !compact) {
      compact = true;
      quality = 0.85;
      resize();
    }
    if (ms - lastQuality > 2500) {
      lastQuality = ms;
      if (dt > 0.026 && quality > 1.01) {
        quality = Math.max(1, quality - 0.25);
        resize();
      }
    }
  }
  requestAnimationFrame(frame);
  return {
    update(data: Snapshot) {
      received = performance.now();
      previous.clear();
      for (const a of data.animals) {
        const last = current.get(a.id);
        if (last) previous.set(a.id, p(last.x, last.z));
      }
      for (const id of current.keys())
        if (!previous.has(id)) current.delete(id);
      previousHumans.clear();
      for (const h of data.humans ?? []) {
        const last = currentHumans.get(h.id);
        if (last) previousHumans.set(h.id, p(last.x, last.z));
      }
      for (const id of currentHumans.keys())
        if (!previousHumans.has(id)) currentHumans.delete(id);
      snapshot = data;
    },
    track(id: number, reset = true) {
      focus = id;
      follow = true;
      if (reset) {
        targetZoom = 3.66;
        pitch = 0.206;
        yaw = 0.34;
        ready = false;
      }
    },
    free() {
      follow = false;
    },
    zoom: adjust,
    aerial() {
      follow = false;
      center.copy(overviewAnchor);
      targetZoom = 116;
      pitch = 0.62;
      yaw = 0.08;
    },
    go(pt: Point, nextZoom = 18, nextPitch = 0.44, nextYaw = 0.25) {
      follow = false;
      center.set(pt.x, ground(pt.x, pt.z) + 0.8, pt.z);
      pitch = nextPitch;
      yaw = nextYaw;
      targetZoom = nextZoom;
    },
    overviewMode() {
      return zoom >= 68;
    },
    setSelectedBuilding(id: string | null) {
      selectedBuildingId = id;
    },
  };
}
export type Viewer = ReturnType<typeof mount>;

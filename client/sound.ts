import type { Snapshot, Visible } from "../world/sim";
import { shore, clamp } from "../world/land";
import { names, type Kind } from "../world/species";
type Cue = "alarm" | "flee" | "sing" | "hunt" | "idle";
type Voice = { buffer: AudioBuffer; norm: number };
// Mongoose has no dedicated Pixabay clip (see public/sounds/credits.json) — it borrows otter, pitched up.
const clip = (kind: Kind) =>
  kind === "Mongoose"
    ? { slug: "otter", rate: 1.35 }
    : { slug: kind.toLowerCase(), rate: 1 };
// earshot: world units from the followed animal where the cue is still heard.
const CUES: Record<
  Cue,
  { rate: number; dur: number; gain: number; earshot: number; priority: number }
> = {
  alarm: { rate: 1.12, dur: 1.5, gain: 1.15, earshot: 30, priority: 5 },
  flee: { rate: 1.08, dur: 1.2, gain: 0.95, earshot: 30, priority: 4 },
  sing: { rate: 1.0, dur: 3.0, gain: 0.9, earshot: 26, priority: 3 },
  hunt: { rate: 0.88, dur: 1.7, gain: 0.5, earshot: 24, priority: 2 },
  idle: { rate: 1.0, dur: 2.6, gain: 1.0, earshot: 18, priority: 1 },
};
const MAX_VOICES = 3,
  MIN_GAP = 1.2,
  KIND_GAP = 3.2,
  IDLE_COOLDOWN = 13,
  INTERRUPT_GAP = 0.4,
  ALARM_REPEAT = 6;
const roll = (n: number, salt: number) => {
  const x = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
// RMS of the clip → gain scale so a loud tiger roar and a quiet squirrel chirp sit at a similar level
function loudness(buffer: AudioBuffer) {
  let sum = 0,
    count = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < data.length; i += 64) {
      sum += data[i] * data[i];
      count++;
    }
  }
  const rms = Math.sqrt(sum / Math.max(1, count));
  return clamp(0.105 / Math.max(rms, 1e-4), 0.3, 4);
}
export function ambience() {
  const ctx = new AudioContext(),
    buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate),
    n = buffer.getChannelData(0);
  if (ctx.state === "suspended") void ctx.resume();
  for (let i = 0; i < n.length; i++)
    n[i] = (Math.sin(i * 12.9898) * 43758.5453) % 1;
  const src = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    vol = ctx.createGain(),
    pan = ctx.createStereoPanner(),
    bus = ctx.createGain();
  src.buffer = buffer;
  src.loop = true;
  filter.type = "lowpass";
  filter.frequency.value = 450;
  vol.gain.value = 0.08;
  bus.gain.value = 0.85;
  bus.connect(ctx.destination);
  src.connect(filter).connect(vol).connect(pan).connect(ctx.destination);
  src.start();
  const voices = new Map<string, Voice>(),
    loading = new Set<string>(),
    lastAnimal = new Map<number, number>(),
    lastKindAny = new Map<string, number>(),
    lastEventKind = new Map<string, number>(),
    alarmAt = new Map<number, number>(),
    seen = new Map<number, { act: string; alarm: boolean }>();
  let active = 0,
    lastAny = -10,
    followed = 0,
    wantFollow = 0,
    step = 0,
    live = true;
  const load = (slug: string) => {
    if (voices.has(slug) || loading.has(slug) || !live) return;
    loading.add(slug);
    fetch("/sounds/" + slug + ".mp3")
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((raw) => ctx.decodeAudioData(raw))
      .then((decoded) => {
        if (live) voices.set(slug, { buffer: decoded, norm: loudness(decoded) });
      })
      .catch(() => {})
      .finally(() => loading.delete(slug));
  };
  for (const kind of names) load(clip(kind).slug);
  const play = (kind: Kind, cue: Cue, d: number, panX: number) => {
    const { slug, rate } = clip(kind),
      c = CUES[cue],
      voice = voices.get(slug);
    if (!voice) {
      load(slug);
      return false;
    }
    if (active >= MAX_VOICES) return false;
    const now = ctx.currentTime,
      wall = Math.min(voice.buffer.duration / (rate * c.rate), c.dur);
    if (wall < 0.12) return false;
    const level =
        (0.24 + 0.28 * clamp(1 - d / c.earshot, 0, 1)) * c.gain * voice.norm,
      fadeIn = 0.04,
      fadeOut = Math.min(0.5, wall * 0.35),
      source = ctx.createBufferSource(),
      gain = ctx.createGain(),
      panner = ctx.createStereoPanner();
    source.buffer = voice.buffer;
    source.playbackRate.value = rate * c.rate;
    panner.pan.value = clamp(panX, -0.9, 0.9);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(level, now + fadeIn);
    gain.gain.setValueAtTime(
      level,
      now + Math.max(fadeIn + 0.05, wall - fadeOut),
    );
    gain.gain.linearRampToValueAtTime(0.0001, now + wall);
    source.connect(gain).connect(panner).connect(bus);
    source.start(now);
    source.stop(now + wall + 0.03);
    active++;
    source.onended = () => {
      active--;
      try {
        source.disconnect();
        gain.disconnect();
        panner.disconnect();
      } catch {}
    };
    return true;
  };
  return {
    stop: () => {
      live = false;
      void ctx.close();
    },
    update(w: Snapshot, a: Visible) {
      if (!a || !live) return;
      if (ctx.state === "suspended") void ctx.resume();
      const t = ctx.currentTime,
        rain = w.weather === 4 || w.weather === 3;
      filter.frequency.setTargetAtTime(
        rain ? 2600 : 600 + Math.sin(t * 0.4) * 200,
        t,
        0.55,
      );
      vol.gain.setTargetAtTime(
        0.055 +
          clamp(1 - Math.abs(shore(a.x, a.z)) / 14) * 0.14 +
          (rain ? 0.1 : 0),
        t,
        0.5,
      );
      pan.pan.setTargetAtTime(Math.sin(t * 0.23) * 0.4, t, 0.5);
      if (w.time % 6 === 0 || a.alarm > w.time) {
        const bird =
          w.animals.find((b) => b.act === "Singing" || b.alarm > w.time) ??
          w.animals.find((b) => b.kind === "Owl");
        if (bird) {
          const night =
            (w.origin + w.time) % 86400 > 66700 ||
            (w.origin + w.time) % 86400 < 18900;
          const freq =
            a.alarm > w.time ? 570 : night ? 390 : 2100 + Math.sin(t) * 250;
          for (let i = 0; i < 2; i++) {
            const o = ctx.createOscillator(),
              g = ctx.createGain(),
              p = ctx.createStereoPanner(),
              at = t + i * 0.28;
            p.pan.value = clamp((bird.x - a.x) / 24, -1, 1);
            o.frequency.setValueAtTime(freq, at);
            o.frequency.exponentialRampToValueAtTime(
              freq * (night ? 0.8 : 1.42),
              at + 0.14,
            );
            g.gain.setValueAtTime(0, at);
            g.gain.linearRampToValueAtTime(0.016, at + 0.03);
            g.gain.exponentialRampToValueAtTime(0.0001, at + 0.25);
            o.connect(g).connect(p).connect(ctx.destination);
            o.start(at);
            o.stop(at + 0.29);
          }
        }
      }
      // real animal calls: behavioural cues first, then proximity chatter around the followed animal
      const real = performance.now() / 1000;
      step++;
      if (a.id !== followed) wantFollow = a.id;
      let best: { b: Visible; cue: Cue; d: number; pri: number } | null = null;
      const offer = (b: Visible, cue: Cue) => {
        const c = CUES[cue],
          d = Math.hypot(b.x - a.x, b.z - a.z);
        if (d > c.earshot) return;
        // urgent cues (alarm, flee, sing, hunt) may interrupt recent idle chatter
        const event = cue !== "idle",
          recent = real - (lastAnimal.get(b.id) ?? -99);
        if (event ? recent < INTERRUPT_GAP : recent < IDLE_COOLDOWN) return;
        const kindGap =
          real - ((event ? lastEventKind : lastKindAny).get(b.kind) ?? -99);
        if (event ? kindGap < INTERRUPT_GAP : kindGap < KIND_GAP) return;
        const pri = c.priority * 100 - d;
        if (!best || pri > best.pri) best = { b, cue, d, pri };
      };
      const alive = new Set<number>();
      for (const b of w.animals) {
        alive.add(b.id);
        const prev = seen.get(b.id),
          alarmNow = b.alarm > w.time;
        if (alarmNow) {
          const stamp = alarmAt.get(b.id);
          if (!prev?.alarm || stamp === undefined || w.time - stamp >= ALARM_REPEAT)
            offer(b, "alarm");
        } else if (alarmAt.has(b.id)) alarmAt.delete(b.id);
        if (b.act !== prev?.act) {
          if (b.act === "Fleeing") offer(b, "flee");
          else if (b.act === "Singing") offer(b, "sing");
          else if (b.act === "Hunting" || b.act === "Fishing") offer(b, "hunt");
        }
        seen.set(b.id, { act: b.act, alarm: alarmNow });
      }
      for (const id of seen.keys())
        if (!alive.has(id)) {
          seen.delete(id);
          lastAnimal.delete(id);
          alarmAt.delete(id);
        }
      if (!best && real - lastAny >= MIN_GAP) {
        if (wantFollow === a.id) {
          if (a.act === "Sleeping" || a.act === "Sheltering") {
            followed = a.id;
            wantFollow = 0;
          } else if (voices.has(clip(a.kind).slug)) {
            best = { b: a, cue: "idle", d: 0, pri: 999 };
          }
        }
        if (!best) {
          let pick: { b: Visible; d: number } | null = null;
          for (const b of w.animals) {
            if (b.act === "Sleeping" || b.act === "Sheltering") continue;
            const d = Math.hypot(b.x - a.x, b.z - a.z);
            if (d > CUES.idle.earshot) continue;
            if (real - (lastAnimal.get(b.id) ?? -99) < IDLE_COOLDOWN) continue;
            if (real - (lastKindAny.get(b.kind) ?? -99) < KIND_GAP) continue;
            if (!voices.has(clip(b.kind).slug)) continue;
            const chance =
              b.id === a.id
                ? 0.12
                : 0.06 * Math.pow(1 - d / CUES.idle.earshot, 1.2);
            if (roll(b.id * 7 + step, 3) < chance && (!pick || d < pick.d))
              pick = { b, d };
          }
          if (pick) best = { b: pick.b, cue: "idle", d: pick.d, pri: 0 };
        }
      }
      if (best) {
        const { b, cue, d } = best;
        if (play(b.kind, cue, d, clamp((b.x - a.x) / 18, -0.9, 0.9))) {
          lastAny = real;
          lastAnimal.set(b.id, real);
          lastKindAny.set(b.kind, real);
          if (cue !== "idle") lastEventKind.set(b.kind, real);
          if (cue === "alarm") alarmAt.set(b.id, w.time);
          if (b.id === a.id) {
            followed = a.id;
            wantFollow = 0;
          }
        }
      }
    },
  };
}

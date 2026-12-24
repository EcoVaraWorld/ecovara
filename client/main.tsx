import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  VolumeX,
  Volume2,
  Map,
  Info,
  Sun,
  Moon,
  CloudRain,
  CloudLightning,
  Wind,
  CloudFog,
  Plus,
  Minus,
  ScanEye,
  BookOpen,
  HeartPulse,
  PawPrint,
  GitFork,
  Brain,
  X,
  ChevronRight,
  LocateFixed,
  Feather,
  Utensils,
  Droplet,
  Bed,
  Shield,
  Venus,
  Mars,
  Search,
  Check,
  MapPin,
  Milestone,
  CircleCheck,
  Circle,
  Users,
  Sparkles,
  Armchair,
  Smile,
  Zap,
  Mail,
  CircleDollarSign,
  Bot,
  Home,
  User,
  Trees,
  Activity,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/fraunces/latin-500.css";
import "./style.css";
import { mount, type OverviewMarker, type Viewer, type WorldOverlay } from "./view";
import { landmarks, place, ground, shore, clamp, villageCenter, villagePathDist } from "../world/land";
import {
  day,
  kinds,
  names,
  seasonDays,
  year,
  seasons,
  weatherNames,
} from "../world/species";
import { calendarDate, worldClockSeconds, worldHour } from "../world/cycle";
import type { Animal, Snapshot, Entry, Visible, VisibleHuman } from "../world/sim";
import { places } from "../world/places";
import type { VillageBuilding } from "../world/village";
import { cropSeasonInfo, villagePlaceList, villagePlaces } from "../world/village";
import { ambience } from "./sound";
type AiStatus = {
  active: boolean;
  phase?: string;
  nextInSec?: number;
  intervalMs: number;
  foxTurns: number;
  wildlifeTurns: number;
  villageTurns?: number;
  failures: number;
  lastAt: number;
  cast?: boolean;
  recent: {
    id?: number;
    who: string;
    kind: string;
    summary: string;
    at: number;
  }[];
};
type Data = Snapshot & { voice: string; ai?: AiStatus; gifts?: number };
type Subject = Visible | VisibleHuman;
const isHuman = (a: Subject | Animal): a is VisibleHuman => !("kind" in a);
const tabs: [string, LucideIcon][] = [
  ["Vital signs", HeartPulse],
  ["Diary", BookOpen],
  ["Memories", Brain],
  ["Family", GitFork],
  ["Wildlife", PawPrint],
];
const tokenCA = "2mvndCpRJSCE9tQFjrnwQpnaFzm4TXKu1CrsDwgypump";
const tokenShort = tokenCA.slice(0, 7) + "..." + tokenCA.slice(-4);
const roadmap: { title: string; note: string; done: boolean }[] = [
  {
    title: "Every animal brain",
    note: "Each animal decides, remembers and thinks from its own mind.",
    done: true,
  },
  {
    title: "The fox's own mind",
    note: "Five needs, mood, four short sleeps, nine places, seven landmarks and a stand-in when no model is set.",
    done: true,
  },
  {
    title: "Weathers & seasons",
    note: "Rain, fog, storms, wind and the turning year.",
    done: true,
  },
  {
    title: "Docs & almanac",
    note: "The guide, the API and the almanac pages, all read from the world.",
    done: true,
  },
  {
    title: "X account",
    note: "Animals and humans post their thoughts on X.",
    done: false,
  },
  {
    title: "Village",
    note: "Timberedge rises from a pioneer hearth & hut — woodcutters fell trees, farmers tend crops, builders raise structures & hunters roam the forest edge.",
    done: true,
  },
  {
    title: "Town",
    note: "The village grows into a living town.",
    done: false,
  },
  {
    title: "Ways & economics",
    note: "Paths, trade and an economy linking village and town.",
    done: false,
  },
];
const rings: [string, LucideIcon, string, (a: Subject) => number][] = [
  ["Belly", Utensils, "#f6b65e", (a) => a.needs.Belly],
  ["Rest", Bed, "#9bb7ff", (a) => a.needs.Rest],
  ["Social", Users, "#f08fa8", (a) => a.needs.Social],
  ["Curiosity", Sparkles, "#8fd6a8", (a) => a.needs.Curiosity],
  ["Comfort", Armchair, "#d8b4f2", (a) => a.needs.Comfort],
  ["Mood", Smile, "#ffd86e", (a) => a.mood * 100],
  ["Energy", Zap, "#7be0c8", (a) => a.energy],
];
function Ring({
  name,
  icon: Icon,
  color,
  value,
  click,
}: {
  name: string;
  icon: LucideIcon;
  color: string;
  value: number;
  click: () => void;
}) {
  const r = 17,
    c = 2 * Math.PI * r,
    v = clamp(value, 0, 100);
  return (
    <button
      className="ring"
      style={{ color }}
      aria-label={name + " " + Math.round(v) + "%"}
      onClick={(event) => {
        if (event.detail > 0) event.currentTarget.blur();
        click();
      }}
    >
      <svg className="dial" width="40" height="40" viewBox="0 0 40 40">
        <circle className="ring-track" cx="20" cy="20" r={r} />
        <circle
          className="ring-fill"
          cx="20"
          cy="20"
          r={r}
          strokeDasharray={((c * v) / 100).toFixed(1) + " " + c.toFixed(1)}
        />
      </svg>
      <Icon size={14} strokeWidth={2} />
      <span role="tooltip">
        {name} · {Math.round(v)}%
      </span>
    </button>
  );
}
function waitText(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}
function Button({
  name,
  icon: Icon,
  click,
  active = false,
  className = "",
  children,
}: {
  name: string;
  icon: LucideIcon;
  click: () => void;
  active?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <button
      className={"btn" + (active ? " active" : "") + (className ? " " + className : "")}
      aria-label={name}
      onClick={(event) => {
        if (event.detail > 0) event.currentTarget.blur();
        click();
      }}
    >
      <Icon strokeWidth={1.75} size={21} />
      {children}
      <span role="tooltip">{name}</span>
    </button>
  );
}
function XMark({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}
function GitHubMark({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12" />
    </svg>
  );
}
function Social() {
  return (
    <div className="social" aria-label="ECOVARA elsewhere">
      <a
        className="btn"
        href="https://x.com/EcoVaraWorld"
        target="_blank"
        rel="me noopener noreferrer"
        aria-label="ECOVARA on X"
      >
        <XMark />
        <span role="tooltip">@EcoVaraWorld on X</span>
      </a>
      <a
        className="btn"
        href="https://github.com/EcoVaraWorld/ecovara"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="ECOVARA source on GitHub"
      >
        <GitHubMark />
        <span role="tooltip">Source on GitHub</span>
      </a>
    </div>
  );
}
function subjectKind(a: Subject | (Animal & { role?: string })) {
  if ("kind" in a) return a.kind;
  const r = a.role ?? "villager";
  return "Villager · " + r[0].toUpperCase() + r.slice(1);
}
function Portrait({ a }: { a: Pick<Visible, "kind"> | Pick<VisibleHuman, "role"> }) {
  return (
    <span className="portrait">
      {"role" in a ? (
        <User size={28} />
      ) : a.kind === "Fox" ? (
        <svg viewBox="0 0 60 60" width="100%">
          <path fill="#492816" d="M8 8L24 17H36L52 8L49 30H11Z" />
          <path
            fill="#eb722b"
            d="M9 13L22 21L30 17L38 21L51 13L47 31L53 37L37 45L30 52L23 45L7 37L13 30Z"
          />
          <path
            fill="#ffefca"
            d="M7 37L19 31L26 37L30 46L34 37L41 31L53 37L37 46L30 52L23 46Z"
          />
          <path fill="#ff9e39" d="M30 17L36 31L30 47L24 31Z" />
          <path
            fill="#281e1a"
            d="M16 28L25 32L25 35L19 33ZM44 28L35 32L35 35L41 33ZM25 44H35L30 50Z"
          />
        </svg>
      ) : kinds[a.kind].mode === "air" ? (
        <Feather />
      ) : (
        <PawPrint size={29} />
      )}
    </span>
  );
}
function format(t: number) {
  const d = new Date(worldClockSeconds(t) * 1000);
  return d.toISOString().slice(11, 16);
}
function formatClock(t: number) {
  const d = new Date(worldClockSeconds(t) * 1000);
  return d.toISOString().slice(11, 19);
}
function age(a: Animal | Visible | VisibleHuman, t: number) {
  const n = ((a as Animal).dead ?? t) - a.born;
  return n < year
    ? Math.floor(n / day) + " days"
    : (n / year).toFixed(1) + " years";
}
function lifeStage(a: Animal | Visible, t: number) {
  const elapsed = ((a as Animal).dead ?? t) - a.born;
  if (elapsed < Math.min(year * 4, a.life * 0.12)) return "Young";
  if (elapsed >= a.life * 0.8) return "Elder";
  return "Adult";
}
function MapView({
  data,
  a,
  go,
}: {
  data: Data;
  a: Subject;
  go: (p: { x: number; z: number }) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    for (let x = -110; x <= 110; x++)
      for (let z = -110; z <= 110; z++) {
        const y = ground(x, z),
          vp = villagePathDist(x, z),
          vr = Math.hypot(x - villageCenter.x, z - villageCenter.z),
          gd = Math.hypot(x - villagePlaces.garden.at.x, z - villagePlaces.garden.at.z);
        ctx.fillStyle =
          shore(x, z) < 0
            ? "#70bac0"
            : gd < 4.4
              ? "#6a5034"
              : vr < 6.2 || vp < 1.3
                ? "#c59d63"
                : vr < 21
                  ? "#7fa24b"
                  : y > 5
                    ? "#aab176"
                    : y > 3
                      ? "#628752"
                      : y > 1
                        ? "#396642"
                        : "#88a751";
        ctx.fillRect(220 + x * 2, 220 + z * 2, 2, 2);
      }
    for (const bld of data.village?.buildings ?? []) {
      ctx.fillStyle = bld.built ? "#f6daa3" : "#b9a77e";
      ctx.fillRect(220 + bld.at.x * 2 - 2, 220 + bld.at.z * 2 - 2, 4, 4);
    }
    for (const b of data.animals) {
      if (b === a) continue;
      const predator = kinds[b.kind].diet === "hunter";
      ctx.fillStyle = predator ? "#f08d6c" : "#ffffffc4";
      ctx.beginPath();
      ctx.arc(220 + b.x * 2, 220 + b.z * 2, predator ? 2.8 : 2, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const h of data.humans ?? []) {
      if (h === a) continue;
      ctx.fillStyle = "#8fd6a8";
      ctx.beginPath();
      ctx.arc(220 + h.x * 2, 220 + h.z * 2, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#ffae39";
    ctx.beginPath();
    ctx.arc(220 + a.x * 2, 220 + a.z * 2, 7, 0, Math.PI * 2);
    ctx.fill();
  }, [data, a]);
  return (
    <>
      <canvas
        className="map"
        width="440"
        height="440"
        ref={ref}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          go({
            x: ((e.clientX - r.x) / r.width) * 220 - 110,
            z: ((e.clientY - r.y) / r.height) * 220 - 110,
          });
        }}
      />
      <p>
        Gold is {a.name} · coral marks predators · white marks wildlife · green marks Timberedge villagers. Click map or landmark to fly there.
      </p>
      <h4>Timberedge Village</h4>
      {villagePlaceList.map((vp) => (
        <button className="row" key={vp.id} onClick={() => go(vp.at)}>
          <Home size={17} />
          {vp.name}
          <ChevronRight />
        </button>
      ))}
      <h4>Jungle Landmarks</h4>
      {landmarks
        .filter((l) => l.name !== "The Post")
        .map((l) => (
          <button className="row" key={l.name} onClick={() => go(l)}>
          <MapPin size={17} />
          {l.name}
          <ChevronRight />
        </button>
      ))}
    </>
  );
}
function humanLifeStage(a: VisibleHuman, t: number) {
  if (a.stage) return a.stage;
  const elapsed = Math.max(0, t - a.born);
  if (elapsed < year) return "Newborn";
  if (elapsed < 14 * year) return "Young";
  if (elapsed >= 55 * year) return "Elder";
  return "Adult";
}
function durationText(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}
function buildingStage(b: VillageBuilding) {
  if (b.kind === "hearth") return "Open campfire";
  if (b.built) return `${Math.round(b.hp)}% sound`;
  const pct = Math.round(b.progress);
  if (pct < 15) return `Staked · ${pct}%`;
  if (pct < 45) return `Framing · ${pct}%`;
  if (pct < 75) return `Walls rising · ${pct}%`;
  return `Thatching roof · ${pct}%`;
}
function Details({
  tab,
  a,
  data,
  select,
  go,
  inspectBuilding,
  copyAgentUrl,
  copiedAgent,
  close,
}: {
  tab: string;
  a: Subject;
  data: Data;
  select: (n: number) => void;
  go: (pt: { x: number; z: number }) => void;
  inspectBuilding: (id: string) => void;
  copyAgentUrl: () => void;
  copiedAgent: boolean;
  close: () => void;
}) {
  const foxNow = data.animals.find((b) => b.id === data.fox)?.name ?? "The fox";
  const [history, setHistory] = useState<Entry[]>([]),
    [family, setFamily] = useState<(Animal & { role?: string; partner?: number })[]>([]),
    [query, setQuery] = useState(""),
    [archive, setArchive] = useState<Animal & { role?: string; partner?: number }>(),
    [page, setPage] = useState(0);
  const person = archive ?? a;
  const [past, setPast] = useState<Animal[]>([]);
  const humanSelected = isHuman(a);
  useEffect(() => {
    if (tab === "Diary")
      fetch("/api/archive")
        .then((r) => r.json())
        .then(setPast)
        .catch(() => {});
  }, [tab]);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  useEffect(() => {
    let done = false;
    if (tab === "Diary" || tab === "Family") {
      const base = "/api/entities/" + person.id;
      const update = () =>
        fetch(
          base +
            (tab === "Diary"
              ? "/diary" + (page ? "?before=" + page : "")
              : "/family"),
        )
          .then((r) => r.json())
          .then((r) => {
            if (!done) (tab === "Diary" ? setHistory : setFamily)(r);
          })
          .catch(() => {});
      update();
      const id = setInterval(update, 4000);
      return () => {
        done = true;
        clearInterval(id);
      };
    }
  }, [person.id, tab, page]);
  return (
    <aside
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-label={tab}
      className={tab === "Roadmap" ? "roadmap" : undefined}
    >
      <header>
        <h2>{tab}</h2>
        <Button name="Close" icon={X} click={close} />
      </header>
      <section>
        {tabs.slice(0, 4).some(([t]) => t === tab) && (
          <div className="who">
            <Portrait a={person} />
            <div>
              <h3>{person.name}</h3>
              {isHuman(person) ? `${subjectKind(person)} · ${humanLifeStage(person, data.time)}` : `${person.kind} · ${lifeStage(person, data.time)}`} · {age(person, data.time)}
            </div>
          </div>
        )}
        {tab === "Vital signs" && (
          <>
            {(
              [
                ["Health", HeartPulse, a.health],
                ["Fullness", Utensils, a.food],
                ["Hydration", Droplet, a.water],
                ["Rest", Bed, a.energy],
                ["Safety", Shield, a.safety],
              ] as const
            ).map(([title, Icon, v]) => (
              <div key={title} className="meter">
                <div>
                  <Icon size={17} />
                  {title}
                  <strong>{Math.round(v)}%</strong>
                </div>
                <progress value={v} max="100" />
              </div>
            ))}
            <p>
              {a.doing || a.act}
              {humanSelected
                ? a.here && !(a.doing || "").includes(a.here)
                  ? " · " + a.here
                  : ""
                : a.doing && a.doing.includes(places[(a as Visible).here]?.name ?? "\u0000")
                  ? ""
                  : " · " + (places[(a as Visible).here]?.name ?? place(a))}
              .{" "}
              {a.sick > data.time ? "Recovering from illness." : ""}
              {humanSelected && a.carrying
                ? ` Carrying ${a.carrying.amount} ${a.carrying.kind}.`
                : ""}
            </p>
            <small>
              {a.bold > 0.6 ? "Bold" : "Cautious"} ·{" "}
              {a.curiosity > 0.5 ? "Inquisitive" : "Reserved"}
              {a.id === data.fox || humanSelected
                ? " · Mood " + a.moodWord.toLowerCase() + " · Feeling " + a.energyWord.toLowerCase()
                : ""}
            </small>
            <h4>Mind</h4>
            {(
              [
                ["Belly", Utensils, a.needs.Belly],
                ["Rest", Bed, a.needs.Rest],
                ["Social", Users, a.needs.Social],
                ["Curiosity", Sparkles, a.needs.Curiosity],
                ["Comfort", Armchair, a.needs.Comfort],
                ["Mood", Smile, Math.round(a.mood * 100)],
                ["Energy", Zap, Math.round(a.energy)],
              ] as const
            ).map(([title, Icon, v]) => (
              <div key={title} className="meter">
                <div>
                  <Icon size={17} />
                  {title}
                  <strong>{Math.round(v)}%</strong>
                </div>
                <progress value={v} max="100" />
              </div>
            ))}
            {data.sleepLeft > 0 && a.id === data.fox && (
              <small>Asleep · wakes in {waitText(data.sleepLeft)}</small>
            )}
          </>
        )}
        {tab === "Memories" &&
          (a.memory.length ? (
            a.memory.map((m) => <p key={m}>{m}</p>)
          ) : (
            <p>
              After sleeping, {a.name} can keep a few memories from the day.
            </p>
          ))}
        {tab === "Diary" && (
          <>
            {past.length > 0 && (
              <select
                aria-label="Diary subject"
                value={person.id}
                onChange={(e) => {
                  setHistory([]);
                  setPage(0);
                  setArchive(past.find((b) => b.id === Number(e.target.value)));
                }}
              >
                <option value={a.id}>{a.name} · Current</option>
                {past.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} · {b.kind} †
                  </option>
                ))}
              </select>
            )}
            {history.map((e) => (
              <article key={e.key}>
                <small>
                  {format(data.origin + e.at)} · Day{" "}
                  {calendarDate(data.origin, e.at).seasonDay} ·{" "}
                  {e.type}
                </small>
                <div className={e.type}>{e.text}</div>
              </article>
            ))}
            {page > 0 && (
              <button className="row" onClick={() => setPage(0)}>
                Newest entries
              </button>
            )}
            {history.length === 60 && (
              <button
                className="row"
                onClick={() => setPage(+history.at(-1)!.key)}
              >
                Older entries
              </button>
            )}
          </>
        )}
        {tab === "Family" && (
          <>
            {!person.parents.length && !("partner" in person && person.partner) && (
              <p>
                {isHuman(person)
                  ? `${person.name} settled in Timberedge.`
                  : `${person.name} joined the forest without known parents.`}
              </p>
            )}
            {family
              .filter((b) => b.id !== person.id)
              .map((b) => (
                <button
                  className="row"
                  key={b.id}
                  onClick={() =>
                    b.dead !== undefined ? setArchive(b) : select(b.id)
                  }
                >
                  {b.name} ·{" "}
                  {"partner" in person && person.partner === b.id
                    ? "Partner"
                    : person.parents.includes(b.id)
                      ? "Parent"
                      : b.parents.includes(person.id)
                        ? "Offspring"
                        : "Sibling"}{" "}
                  {b.dead !== undefined ? "†" : ""}
                  <ChevronRight />
                </button>
              ))}
            {archive && (
              <>
                <p>{archive.cause}</p>
                <button onClick={() => setArchive(undefined)} className="row">
                  Return to {a.name}
                </button>
              </>
            )}
          </>
        )}
        {tab === "Wildlife" && (
          <>
            <label className="search">
              <Search size={17} />
              <input
                placeholder="Find an animal or species"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <p>
              {data.animals.length} animals ·{" "}
              {new Set(data.animals.map((b) => b.kind)).size} species
            </p>
            {names.map((k) => {
              const list = data.animals.filter(
                (b) =>
                  b.kind === k &&
                  (b.name + " " + k)
                    .toLowerCase()
                    .includes(query.toLowerCase()),
              );
              return list.length ? (
                <details key={k} open={query.length > 0 || (!isHuman(a) && a.kind === k)}>
                  <summary>
                    {k} <small>{list.length}</small>
                  </summary>
                  {list.map((b) => (
                    <button
                      key={b.id}
                      className="row"
                      onClick={() => select(b.id)}
                    >
                      {b.name}
                      <small>{b.act}</small>
                      {a.id === b.id ? <Check /> : <ChevronRight />}
                    </button>
                  ))}
                </details>
              ) : null;
            })}
          </>
        )}
        {tab === "Village" && data.village && (() => {
          const v = data.village;
          const structures = v.buildings.filter((b) => b.kind !== "hearth");
          const builtCount = structures.filter((b) => b.built).length;
          const totalBuildings = structures.length;
          const crops = v.nodes.filter((n) => n.kind === "crops");
          const ripeCrops = crops.filter((n) => n.amount >= n.max).length;
          const treesStanding = v.nodes.filter((n) => n.kind === "wood" && n.amount >= 4).length;
          const totalTrees = v.nodes.filter((n) => n.kind === "wood").length;
          const sortedBuildings = [...v.buildings].sort((x, y) => Number(x.built) - Number(y.built));
          const stats = v.stats;
          const seasonCrop = cropSeasonInfo(data.season);
          return (
            <>
              <p>
                <strong>{v.name}</strong> at the eastern forest edge ·{" "}
                {v.population} villagers · {builtCount}/{totalBuildings} built ·{" "}
                {v.guarded ? "Gate guarded" : "Gate unguarded"}
              </p>
              <button className="row" onClick={() => go(v.center)}>
                <Home size={17} />
                Visit Hearth Square
                <ChevronRight />
              </button>
              <p className="muted">
                {treesStanding}/{totalTrees} timber trees standing · {ripeCrops}/{crops.length} {seasonCrop.name} plots ripe ({seasons[data.season]})
              </p>
              {stats && (
                <>
                  <h4>Population</h4>
                  <div className="demo-grid">
                    {(
                      [
                        ["Total", stats.total],
                        ["Men", stats.men],
                        ["Women", stats.women],
                        ["Newborn", stats.newborn],
                        ["Young", stats.young],
                        ["Adults", stats.adult],
                        ["Elders", stats.elder],
                        ["Married", stats.married],
                        ["Ill", stats.ill],
                      ] as const
                    ).map(([label, val]) => (
                      <div key={label} className="demo-pill">
                        <span>{label}</span>
                        <strong>{val}</strong>
                      </div>
                    ))}
                  </div>
                  <p className="muted">
                    Lifetime: {stats.births} births · {stats.marriages} marriages · {stats.deaths} passed
                  </p>
                </>
              )}
              <h4>Stores</h4>
              <div className="stock-grid">
                {(
                  [
                    ["Food", v.stock.food, v.caps.food],
                    ["Wood", v.stock.wood, v.caps.wood],
                    ["Stone", v.stock.stone, v.caps.stone],
                    ["Water", v.stock.water, v.caps.water],
                    ["Herbs", v.stock.herbs, v.caps.herbs],
                  ] as const
                ).map(([label, val, cap]) => (
                  <div key={label} className="stock-pill">
                    <span>{label}</span>
                    <strong>
                      {Math.round(val)}/{cap}
                    </strong>
                  </div>
                ))}
              </div>
              {!!v.inventions?.length && (
                <>
                  <h4>Inventions ({v.inventions.length})</h4>
                  <div className="invention-list">
                    {v.inventions.map((inv) => (
                      <div key={inv.id} className="invention-card">
                        <strong>{inv.name}</strong>
                        <small>{inv.effect} · by {inv.by}</small>
                      </div>
                    ))}
                  </div>
                </>
              )}
              <h4>Buildings ({builtCount}/{totalBuildings})</h4>
              {sortedBuildings.map((b) => (
                <button key={b.id} className="row build-row" onClick={() => inspectBuilding(b.id)}>
                  <div className="build-meta">
                    <span>{b.name}</span>
                    {!b.built && (
                      <div className="build-bar" aria-hidden="true">
                        <span style={{ width: `${Math.max(4, Math.min(100, b.progress))}%` }} />
                      </div>
                    )}
                  </div>
                  <small>{buildingStage(b)}</small>
                  <ChevronRight />
                </button>
              ))}
              <h4>Villagers ({v.population})</h4>
              {(data.humans ?? []).map((h) => (
                <button
                  key={h.id}
                  className="row"
                  onClick={() => select(h.id)}
                >
                  <span>
                    {h.name} · <small>{h.female ? "F" : "M"} · {humanLifeStage(h, data.time)} · {h.role}</small>
                  </span>
                  <small>{h.doing || h.act}</small>
                  {a.id === h.id ? <Check /> : <ChevronRight />}
                </button>
              ))}
            </>
          );
        })()}
        {tab === "Roadmap" && (
          <>
            <p className="roadmap-lede">
              Where ECOVARA is headed. Each line is ticked as it goes live in
              the forest.
            </p>
            <ul className="roadmap-list">
              {roadmap.map((item) => (
                <li key={item.title} className={item.done ? "done" : "next"}>
                  {item.done ? (
                    <CircleCheck aria-label="Complete" />
                  ) : (
                    <Circle aria-label="Planned" />
                  )}
                  <div>
                    <strong>
                      {item.title === "The fox's own mind"
                        ? foxNow + "'s own mind"
                        : item.title}
                    </strong>
                    <small>{item.note}</small>
                  </div>
                </li>
              ))}
            </ul>
            <p className="roadmap-count">
              {roadmap.filter((i) => i.done).length} of {roadmap.length} live ·
              the rest is on the way.
            </p>
          </>
        )}
        {tab === "Region map" && <MapView data={data} a={a} go={go} />}
        {tab === "World pulse" && (() => {
          const counts = names.map((k) => {
            const count =
              data.species?.[k] ??
              data.animals.filter((b) => b.kind === k).length;
            const base = kinds[k].count;
            return { kind: k, count, base, delta: count - base };
          });
          counts.sort(
            (x, y) => Math.abs(y.delta) - Math.abs(x.delta) || y.count - x.count,
          );
          const foragePct = data.forage?.total
            ? Math.round((data.forage.ready / data.forage.total) * 100)
            : 100;
          const feed = data.feed ?? [];
          const livingIds = new Set([
            ...data.animals.map((b) => b.id),
            ...(data.humans ?? []).map((h) => h.id),
          ]);
          return (
            <>
              <div className="pulse-grid">
                <div className="pulse-card">
                  <span>Living</span>
                  <strong>{data.animals.length}</strong>
                </div>
                <div className="pulse-card">
                  <span>Births</span>
                  <strong>{data.stats?.births ?? 0}</strong>
                </div>
                <div className="pulse-card">
                  <span>Hunted</span>
                  <strong>{data.stats?.hunted ?? 0}</strong>
                </div>
                <div className="pulse-card">
                  <span>Forage</span>
                  <strong>{foragePct}%</strong>
                </div>
              </div>
              <div className="pulse-ai">
                <div className="pulse-ai-head">
                  <strong>AI minds</strong>
                  <small>
                    {data.ai?.active
                      ? data.ai.phase === "thinking"
                        ? "Thinking…"
                        : data.ai.nextInSec
                          ? `Observing · next in ${data.ai.nextInSec}s`
                          : `Live · every ${Math.round(data.ai.intervalMs / 1000)}s`
                      : data.ai?.cast
                        ? "Waiting for a model"
                        : "Autonomous rules"}
                  </small>
                </div>
                {data.ai?.active ? (
                  <p className="muted">
                    {data.ai.cast
                      ? `${data.ai.foxTurns} fox · ${data.ai.wildlifeTurns} animals · ${data.ai.villageTurns ?? 0} people`
                      : `${data.ai.foxTurns} ${foxNow} turns · ${data.ai.wildlifeTurns} wildlife batches${
                          data.ai.villageTurns ? ` · ${data.ai.villageTurns} village batches` : ""
                        }`}
                  </p>
                ) : (
                  <p className="muted">
                    {data.ai?.cast
                      ? "The seated animals and people are waiting for their own model. Nothing chooses a job for them."
                      : "Running on autonomous ecosystem rules."}
                  </p>
                )}
                {!!data.ai?.recent?.length && (
                  <div className="pulse-ai-list">
                    {data.ai.recent.slice(0, 4).map((r, i) => {
                      const targetId =
                        r.id && livingIds.has(r.id) ? r.id : undefined;
                      return (
                        <button
                          key={i}
                          type="button"
                          className="pulse-ai-row"
                          disabled={!targetId}
                          onClick={() => targetId && select(targetId)}
                        >
                          <span>
                            <b>{r.who}</b> ({r.kind}) · {r.summary}
                          </span>
                          <small>{formatClock(data.origin + r.at)}</small>
                        </button>
                      );
                    })}
                  </div>
                )}
                <div className="pulse-ai-actions">
                  <button type="button" className="pulse-ai-copy" onClick={copyAgentUrl}>
                    {copiedAgent ? <Check size={13} /> : <Bot size={13} />}
                    <span>{copiedAgent ? "Copied agent.md" : "Copy agent.md URL"}</span>
                  </button>
                  <a href="/agent.md" target="_blank" rel="noreferrer">
                    Read guide
                  </a>
                </div>
              </div>
              {!!data.history?.length && (() => {
                const pts = data.history;
                const vals = pts.map((p) => p.living);
                const minV = Math.min(...vals);
                const maxV = Math.max(...vals);
                const span = Math.max(4, maxV - minV);
                const w = 290;
                const h = 44;
                const coords = pts
                  .map((p, idx) => {
                    const x = pts.length === 1 ? w : (idx / (pts.length - 1)) * w;
                    const y = h - 4 - ((p.living - minV) / span) * (h - 8);
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(" ");
                return (
                  <div className="pulse-chronicle">
                    <div className="pulse-ai-head">
                      <strong>Chronicle</strong>
                      <small>
                        Day {pts[0].day} → Day {data.day} · {minV}–{maxV} alive
                      </small>
                    </div>
                    <svg
                      className="chronicle-chart"
                      viewBox={`0 0 ${w} ${h}`}
                      aria-label="Population history curve"
                    >
                      <polyline
                        fill="none"
                        stroke="#8fd6a8"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={coords}
                      />
                    </svg>
                    <div className="chronicle-notes">
                      {pts
                        .filter((p) => p.note)
                        .slice(-3)
                        .reverse()
                        .map((p, i) => (
                          <small key={i}>
                            Day {p.day} · {p.living} alive · {p.hunted} hunted · {p.note}
                          </small>
                        ))}
                    </div>
                  </div>
                );
              })()}
              {!!data.voices?.length && (
                <>
                  <h4>Live voices</h4>
                  <div className="pulse-feed">
                    {data.voices.slice(0, 6).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        className="row pulse-item"
                        onClick={() => select(v.id)}
                      >
                        <div>
                          <div className="pulse-meta">
                            <b>{v.name}</b> · {v.kind} · {v.act}
                          </div>
                          <div>“{v.thought}”</div>
                        </div>
                        <ChevronRight />
                      </button>
                    ))}
                  </div>
                </>
              )}
              <h4>Live ecosystem feed</h4>
              {feed.length ? (
                <div className="pulse-feed">
                  {feed.map((item) => {
                    const alive = livingIds.has(item.id);
                    const hasSpot = item.x != null && item.z != null;
                    return (
                      <button
                        key={item.key}
                        className="row pulse-item"
                        disabled={!alive && !hasSpot}
                        onClick={() =>
                          alive
                            ? select(item.id)
                            : hasSpot && go({ x: item.x!, z: item.z! })
                        }
                      >
                        <div>
                          <div className="pulse-meta">
                            <b>{item.name}</b> · {item.kind} ·{" "}
                            {formatClock(data.origin + item.at)}
                          </div>
                          <div>{item.text}</div>
                        </div>
                        {alive ? (
                          <ChevronRight />
                        ) : (
                          <small>{hasSpot ? "watch site" : "passed"}</small>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="muted">
                  Quiet watch right now — births, hunts, discoveries and alarms
                  appear here as they happen.
                </p>
              )}
              <h4>Species balance</h4>
              {counts.map((c) => {
                const sample = data.animals.find((b) => b.kind === c.kind);
                return (
                  <button
                    key={c.kind}
                    className="row"
                    disabled={!sample}
                    onClick={() => sample && select(sample.id)}
                  >
                    <span>{c.kind}</span>
                    <small>
                      {c.count}
                      {c.delta !== 0 && (
                        <span
                          className={
                            "pulse-delta " + (c.delta > 0 ? "up" : "down")
                          }
                        >
                          {" "}
                          {c.delta > 0 ? "+" + c.delta : c.delta}
                        </span>
                      )}
                    </small>
                    {sample ? <ChevronRight /> : null}
                  </button>
                );
              })}
            </>
          );
        })()}
        {tab === "World clock" && (
          <>
            <h3>{formatClock(data.origin + data.time)}</h3>
            <p>
              {data.part} · {seasons[data.season]} · Day {data.day} of{" "}
              {data.seasonDays ?? seasonDays} · Year {data.year ?? 1} ·{" "}
              {weatherNames[data.weather]}
            </p>
            {data.seasonNextIn != null && (
              <p>
                Next season ({data.seasonNextName ?? seasons[(data.season + 1) % 4]}) in{" "}
                {durationText(data.seasonNextIn)} · resets to Day 1
              </p>
            )}
            <p>
              Moon: {data.moon.name} ·{" "}
              {Math.round(data.moon.illumination * 100)}% lit
            </p>
            <p>
              Tide {data.tide.direction},{" "}
              {data.tide.height >= 0 ? "+" : ""}
              {data.tide.height.toFixed(2)} m
              {data.tide.pools ? " · the rock pools are uncovered" : ""}
            </p>
            {data.sleepLeft > 0 && (
              <p>Asleep at Sunleaf Hollow · wakes in {waitText(data.sleepLeft)}</p>
            )}
            <p>
              Each ECOVARA day spans 10 real minutes (5 min day · 5 min night),
              with 24 days in every 4-hour season.
            </p>
            <p>
              <a href="/almanac" target="_blank" rel="noreferrer">
                The almanac
              </a>{" "}
              ·{" "}
              <a href="/docs" target="_blank" rel="noreferrer">
                Docs
              </a>{" "}
              ·{" "}
              <a href="/gifts" target="_blank" rel="noreferrer">
                Gifts
              </a>
            </p>
          </>
        )}
        {tab === "About" && (
          <>
            <h3>ECOVARA</h3>
            <p>Every entity lives independently.</p>
            <p>
              An autonomous forest and edge village. Every animal and villager
              finds food, reacts to danger and remembers places on its own.
            </p>
            <h4>Explore</h4>
            <p>
              Click an animal to follow it. Drag to orbit. Scroll or pinch to
              zoom. Shift-drag or use the arrow keys to roam. Press Escape to
              close a panel.
            </p>
            <h4>Thoughts & AI</h4>
            <p>
              {data.ai?.active
                ? `Live minds · ${data.ai.foxTurns + data.ai.wildlifeTurns + (data.ai.villageTurns ?? 0)} decisions`
                : data.ai?.cast
                  ? "A fox, an elephant, a tiger, a deer and four people each have their own mind. They act when a model answers. A visitor can bring an agent and live here too."
                  : "Autonomous ecosystem rules · every creature decides independently."}
            </p>
            <div className="pulse-ai-actions">
              <button type="button" className="pulse-ai-copy" onClick={copyAgentUrl}>
                {copiedAgent ? <Check size={13} /> : <Bot size={13} />}
                <span>{copiedAgent ? "Copied agent.md" : "Copy agent.md URL"}</span>
              </button>
              <a href="/agent.md" target="_blank" rel="noreferrer">
                /agent.md
              </a>
            </div>
            <h4>Read</h4>
            <p>
              <a href="/docs" target="_blank" rel="noreferrer">
                Docs
              </a>{" "}
              ·{" "}
              <a href="/almanac" target="_blank" rel="noreferrer">
                Almanac
              </a>{" "}
              ·{" "}
              <a href="/gifts" target="_blank" rel="noreferrer">
                Gifts
              </a>
            </p>
            <p>
              <a href="https://ecovara.world/" target="_blank" rel="noreferrer">
                ecovara.world
              </a>{" "}
              · A world that lives on its own.
            </p>
            <h4>Follow</h4>
            <p className="follow">
              <a
                href="https://x.com/EcoVaraWorld"
                target="_blank"
                rel="me noreferrer"
                aria-label="ECOVARA on X"
              >
                <XMark size={15} /> @EcoVaraWorld
              </a>
              <a
                href="https://github.com/EcoVaraWorld/ecovara"
                target="_blank"
                rel="noreferrer"
                aria-label="ECOVARA source on GitHub"
              >
                <GitHubMark size={15} /> EcoVaraWorld/ecovara
              </a>
            </p>
            <p>
              Inspired by{" "}
              <a href="https://pinos.world/" target="_blank" rel="noreferrer">
                Pino
              </a>{" "}
              by{" "}
              <a href="https://x.com/3eyes_iii" target="_blank" rel="noreferrer">
                @3eyes_iii
              </a>{" "}
              and{" "}
              <a href="https://pikku.world/" target="_blank" rel="noreferrer">
                Pikku
              </a>{" "}
              by Hayden Bleasel.
            </p>
          </>
        )}
      </section>
    </aside>
  );
}
function App() {
  const canvas = useRef<HTMLCanvasElement>(null),
    viewer = useRef<Viewer>(null),
    sound = useRef<ReturnType<typeof ambience>>(null);
  const [data, setData] = useState<Data>(),
    [panel, setPanel] = useState(""),
    [chosen, pick] = useState(0),
    [free, setFree] = useState(false),
    [region, setRegion] = useState<"jungle" | "village">("jungle"),
    [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null),
    [overview, setOverview] = useState<OverviewMarker[] | null>(null),
    [audio, setAudio] = useState(false),
    [offline, disconnect] = useState(false),
    [error, setError] = useState(false),
    [copied, setCopied] = useState(false),
    [copiedAgent, setCopiedAgent] = useState(false),
    [showLabels, setShowLabels] = useState(true),
    [offerOpen, setOfferOpen] = useState(false),
    [offerKind, setOfferKind] = useState<"food" | "seed" | "message">("food"),
    [offerWhere, setOfferWhere] = useState<"jungle" | "village">("jungle"),
    [offerFrom, setOfferFrom] = useState(""),
    [offerFor, setOfferFor] = useState(""),
    [offerText, setOfferText] = useState(""),
    [offerNote, setOfferNote] = useState(""),
    [overlay, setOverlay] = useState<WorldOverlay>({
      bubbles: [],
      places: [],
      zoom: 3.66,
    }),
    [dismissedKey, setDismissedKey] = useState("");
  const topFeed = data?.feed?.[0];
  const toast =
    topFeed && topFeed.key !== dismissedKey
      ? {
          id: topFeed.id,
          key: topFeed.key,
          name: topFeed.name,
          kind: topFeed.kind,
          text: topFeed.text,
          x: topFeed.x,
          z: topFeed.z,
        }
      : null;
  const id = useRef(0),
    lastFox = useRef(0),
    copyTimer = useRef(0),
    agentCopyTimer = useRef(0);
  const agentMdUrl =
    typeof window !== "undefined" ? `${window.location.origin}/agent.md` : "https://ecovara.world/agent.md";
  async function copyWithTimer(
    text: string,
    setDone: (v: boolean) => void,
    timerRef: { current: number },
    ms = 1800,
  ) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const field = document.createElement("textarea");
        field.value = text;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.top = "-1000px";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        document.execCommand("copy");
        field.remove();
      }
      setDone(true);
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setDone(false), ms);
    } catch {
      setDone(false);
    }
  }
  const copyToken = () => copyWithTimer(tokenCA, setCopied, copyTimer);
  const copyAgentUrl = () => copyWithTimer(agentMdUrl, setCopiedAgent, agentCopyTimer, 2800);
  useEffect(
    () => () => {
      window.clearTimeout(copyTimer.current);
      window.clearTimeout(agentCopyTimer.current);
    },
    [],
  );
  const dataRef = useRef<Data | undefined>(undefined);
  dataRef.current = data;
  function select(n: number) {
    id.current = n;
    pick(n);
    viewer.current?.track(n);
    setFree(false);
    setSelectedBuildingId(null);
    if (dataRef.current)
      setRegion(
        (dataRef.current.humans ?? []).some((h) => h.id === n) ? "village" : "jungle",
      );
    setPanel("");
  }
  function inspectBuilding(bid: string) {
    const b = dataRef.current?.village?.buildings.find((x) => x.id === bid);
    setSelectedBuildingId(bid);
    setRegion("village");
    setFree(true);
    setPanel("");
    if (b) viewer.current?.go(b.at, 14, 0.44, 0.25);
  }
  useEffect(() => {
    viewer.current?.setSelectedBuilding(selectedBuildingId);
  }, [selectedBuildingId]);
  function goJungle() {
    setRegion("jungle");
    setSelectedBuildingId(null);
    setPanel("");
    if (data) select(data.fox);
  }
  function goVillage() {
    if (!data?.village) return;
    setRegion("village");
    setSelectedBuildingId(null);
    setFree(true);
    setPanel("");
    viewer.current?.go(data.village.center, 24, 0.44, 0.25);
  }
  function show(t: string) {
    setPanel(panel === t ? "" : t);
  }
  useEffect(() => {
    try {
      viewer.current = mount(
        canvas.current!,
        select,
        () => setFree(true),
        setOverview,
        setOverlay,
        inspectBuilding,
      );
    } catch (e) {
      console.error(e);
      setError(true);
      return;
    }
    const s = new EventSource("/api/events");
    s.onmessage = (e) => {
      const w: Data = JSON.parse(e.data);
      disconnect(false);
      setData(w);
      viewer.current?.update(w);
      const alive =
        w.animals.some((a) => a.id === id.current) ||
        (w.humans ?? []).some((h) => h.id === id.current);
      if (
        !alive ||
        (id.current === lastFox.current && lastFox.current !== w.fox)
      )
        select(w.fox);
      lastFox.current = w.fox;
      const followedAnimal = w.animals.find((a) => a.id === id.current);
      if (followedAnimal) sound.current?.update(w, followedAnimal);
    };
    s.onerror = () => disconnect(true);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPanel("");
        setSelectedBuildingId(null);
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      s.close();
      document.removeEventListener("keydown", key);
    };
  }, []);
  const a: Subject | undefined =
      data?.animals.find((v) => v.id === chosen) ??
      data?.humans?.find((v) => v.id === chosen),
    time = (data?.origin ?? 0) + (data?.time ?? 0),
    clockHr = worldHour(time),
    night = clockHr < 6 || clockHr >= 18;
  const Weather = [
    night ? Moon : Sun,
    Wind,
    CloudFog,
    CloudRain,
    CloudLightning,
    Sun,
  ][data?.weather ?? 0];
  return (
    <>
      <canvas
        id="scene"
        ref={canvas}
        aria-label="Live world. Drag to orbit, scroll to zoom, arrow keys to roam."
      />
      {a && data ? (
        <>
          {showLabels && !panel && (
            <div className="world-overlay">
              {overlay.places.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  className="world-place"
                  style={{ left: pl.x, top: pl.y }}
                  onClick={() => {
                    viewer.current?.go(places[pl.id].at);
                    setFree(true);
                  }}
                >
                  {pl.name}
                </button>
              ))}
              {overlay.bubbles.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className={
                    "world-bubble glass" + (b.drama ? " is-" + b.drama : "")
                  }
                  style={{ left: b.x, top: b.y }}
                  onClick={() => select(b.id)}
                >
                  <small>
                    {b.name} · {b.kind}
                  </small>
                  <span>{b.text}</span>
                </button>
              ))}
            </div>
          )}
          <div className="wash" />
          <div className="brand">
            <svg width="38" height="40" viewBox="0 0 40 42" fill="currentColor">
              <path d="M20 39C16 32 18 24 24 16C18 20 15 24 14 30C7 18 18 9 36 3C34 21 31 27 22 31Q22 34 24 39Z" />
              <path d="M15 39Q2 36 2 17Q13 21 14 30L7 25Z" />
            </svg>
            ECOVARA
          </div>
          <div className="clock glass">
            <Button
              name="World clock"
              icon={Weather}
              click={() => show("World clock")}
            >
              <b>{formatClock(time)}</b>
              <i />
              Day {data.day}
              <i />
              {seasons[data.season]} · {weatherNames[data.weather]}
            </Button>
          </div>
          <div className="daypart glass">
            <Moon size={13} />
            {overview
              ? "Aerial overview · Pinch or scroll to zoom · Select a region"
              : `${data.part} · ${data.moon.name}`}
          </div>
          {region === "village" && !overview && data.village && (
            <button
              className="village-pill glass"
              aria-label="Timberedge details"
              onClick={() => show("Village")}
            >
              <Home size={14} />
              <span>
                {data.village.name} ·{" "}
                {data.village.buildings.filter((b) => b.kind !== "hearth" && b.built).length}/{data.village.buildings.filter((b) => b.kind !== "hearth").length} built ·{" "}
                {data.village.population} villagers
              </span>
            </button>
          )}
          {selectedBuildingId && data.village && (() => {
            const bld = data.village.buildings.find((b) => b.id === selectedBuildingId);
            if (!bld) return null;
            const residents = (data.humans ?? []).filter(
              (h) => h.homeHut === bld.id || (bld.kind === "workshop" && h.role === "builder"),
            );
            return (
              <div className="building-inspector glass" role="region" aria-label={bld.name}>
                <div className="town-soon-head">
                  <Home size={17} />
                  <strong>{bld.name}</strong>
                  <button
                    className="town-close"
                    aria-label="Close building inspector"
                    onClick={() => setSelectedBuildingId(null)}
                  >
                    <X size={15} />
                  </button>
                </div>
                <div className="building-status">
                  <span>{buildingStage(bld)}</span>
                  {bld.woodNeed != null && (
                    <small>
                      Wood {bld.woodDone ?? 0}/{bld.woodNeed} · Stone {bld.stoneDone ?? 0}/{bld.stoneNeed ?? 4}
                    </small>
                  )}
                </div>
                <div className="build-bar" aria-hidden="true">
                  <span style={{ width: `${Math.max(4, Math.min(100, bld.built ? bld.hp : bld.progress))}%` }} />
                </div>
                {residents.length > 0 && (
                  <div className="building-links">
                    {residents.map((r) => (
                      <button key={r.id} className="town-btn" onClick={() => select(r.id)}>
                        {r.name} · {r.doing || r.act}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
          {overview &&
            overview
              .filter((m) => m.visible)
              .map((m) => (
                <button
                  key={m.id}
                  className={`overview-tag glass ${m.id}`}
                  style={{ left: m.x, top: m.y }}
                  onClick={() => (m.id === "jungle" ? goJungle() : goVillage())}
                >
                  <strong>{m.label}</strong>
                  <small>{m.sub}</small>
                </button>
              ))}
          {!!data.gifts && (
            <a className="letterbox glass" href="/gifts">
              <Mail size={15} />
              {data.gifts} in the letterbox
            </a>
          )}
          <div className="tools">
            <Button
              name={copied ? "Copied · " + tokenShort : "Copy token address · " + tokenShort}
              icon={copied ? Check : CircleDollarSign}
              className={"token" + (copied ? " copied" : "")}
              click={copyToken}
            />
            <Button
              name="World pulse"
              icon={Activity}
              active={panel === "World pulse"}
              click={() => show("World pulse")}
            />
            <Button
              name="Region map"
              icon={Map}
              click={() => show("Region map")}
            />
            <Button
              name={audio ? "Mute" : "Sound"}
              icon={audio ? Volume2 : VolumeX}
              click={() => {
                if (sound.current) {
                  sound.current.stop();
                  sound.current = null;
                } else {
                  sound.current = ambience();
                  const fa = data.animals.find((v) => v.id === a.id);
                  if (fa) sound.current.update(data, fa);
                }
                setAudio(!audio);
              }}
            />
            <Button
              name="World labels"
              icon={MapPin}
              active={showLabels}
              click={() => setShowLabels((v) => !v)}
            />
            <Button name="About" icon={Info} click={() => show("About")} />
            <Button
              name="Roadmap"
              icon={Milestone}
              click={() => show("Roadmap")}
            />
          </div>
          {copiedAgent && !panel && (
            <div className="agent-toast glass" role="status">
              <Check size={15} />
              <span>
                Copied <code>{agentMdUrl}</code> — send to your AI agent to join &amp; live here (never share credentials)
              </span>
              <a href="/agent.md" target="_blank" rel="noreferrer">
                Open
              </a>
            </div>
          )}
          {offline && <div className="status">Reconnecting to the forest…</div>}
          {!free &&
            a.thought &&
            a.thoughtAt != null &&
            data.time - a.thoughtAt < 10 && (
              <div className="bubble">{a.thought}</div>
            )}
          <div className="rings glass" aria-label="Needs and mood">
            {rings.map(([name, Icon, color, get]) => (
              <Ring
                key={name}
                name={name}
                icon={Icon}
                color={color}
                value={get(a)}
                click={() => show("Vital signs")}
              />
            ))}
          </div>
          <div className="profile">
            <button
              className="track"
              aria-label={"Follow " + a.name}
              onClick={() => select(a.id)}
            >
              <Portrait a={a} />
              <span>
                <strong>
                  {a.name} {a.female ? <Venus /> : <Mars />}
                </strong>
                <span className="caption">
                  {subjectKind(a)} <i /> {free ? "Free camera" : a.doing || a.act}
                </span>
              </span>
            </button>
          </div>
          {(data.sleepLeft > 0 || a.act === "Sleeping") && (
            <div className="slip glass">
              <Moon size={15} />
              <span>
                Asleep{a.doing && a.act !== "Sleeping" ? " · " + a.doing : ""}
                {data.sleepLeft > 0 && (
                  <>
                    {" · "}
                    <b>Wakes in {waitText(data.sleepLeft)}</b>
                  </>
                )}
              </span>
            </div>
          )}
          {toast && !panel && (
            <div className="live-toast glass" role="status">
              <button
                type="button"
                className="live-toast-go"
                onClick={() => {
                  const alive =
                    data.animals.some((x) => x.id === toast.id) ||
                    (data.humans ?? []).some((x) => x.id === toast.id);
                  if (alive) select(toast.id);
                  else if (toast.x != null && toast.z != null) {
                    viewer.current?.go({ x: toast.x, z: toast.z });
                    setFree(true);
                  } else show("World pulse");
                }}
              >
                <span className="live-dot" />
                <span>
                  <b>{toast.name}</b> ({toast.kind}) · {toast.text}
                </span>
              </button>
              <button
                type="button"
                aria-label="Dismiss event"
                className="live-toast-x"
                onClick={() => setDismissedKey(toast.key)}
              >
                <X size={14} />
              </button>
            </div>
          )}
          <nav className="glass">
            {tabs.map(([name, Icon]) => (
              <Button
                key={name}
                name={name}
                icon={Icon}
                active={panel === name}
                click={() => show(name)}
              />
            ))}
          </nav>
          <div className={"camera" + (panel && panel !== "Roadmap" ? " shifted" : "")}>
            <div className="santa-wrap">
              <button
                type="button"
                className={"btn santa-gift" + (offerOpen ? " active" : "")}
                aria-label="Leave a gift"
                onClick={() => setOfferOpen((v) => !v)}
              >
                <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                  <circle cx="18.2" cy="4.4" r="2.15" fill="#fff" />
                  <path d="M6.2 13.4C7.2 7.2 10 4.2 14.2 4.1c2.4 0 4.3 1.3 5.2 2.6" fill="#e10600" />
                  <path d="M4.2 13.2h15.2c.8 0 1.3.7 1.1 1.4-.4 1.2-1.4 2-2.6 2H6.4c-1.4 0-2.5-.9-2.6-2.1-.1-.7.2-1.3.4-1.3z" fill="#fff" />
                  <path d="M7.1 16.6c.5 3.4 2.4 5.2 4.9 5.2s4.4-1.8 4.9-5.2c-1.5 1.1-3.1 1.7-4.9 1.7s-3.4-.6-4.9-1.7z" fill="#fff" />
                  <circle cx="10.2" cy="15.2" r="0.7" fill="#e10600" />
                  <circle cx="13.8" cy="15.2" r="0.7" fill="#e10600" />
                </svg>
                <span role="tooltip">Leave a gift</span>
              </button>
              {offerOpen && (
                <form
                  className="offer-dock glass"
                  onSubmit={(event) => {
                    event.preventDefault();
                    setOfferNote("Sending…");
                    void fetch("/api/offer", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        kind: offerKind,
                        where: offerWhere,
                        from: offerFrom,
                        for: offerFor,
                        text: offerText,
                      }),
                    })
                      .then(async (res) => {
                        const out = (await res.json()) as { ok?: boolean; why?: string; line?: string };
                        if (out.ok) {
                          setOfferNote(out.line || "It is in the world.");
                          setOfferText("");
                        } else {
                          setOfferNote(out.why || "It was not taken.");
                        }
                      })
                      .catch(() => setOfferNote("The world did not answer."));
                  }}
                >
                  <div className="offer-kinds">
                    {(["food", "seed", "message"] as const).map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        className={offerKind === kind ? "on" : ""}
                        onClick={() => setOfferKind(kind)}
                      >
                        {kind}
                      </button>
                    ))}
                  </div>
                  <div className="offer-kinds">
                    {(["jungle", "village"] as const).map((where) => (
                      <button
                        key={where}
                        type="button"
                        className={offerWhere === where ? "on" : ""}
                        onClick={() => setOfferWhere(where)}
                      >
                        {where}
                      </button>
                    ))}
                  </div>
                  <input
                    value={offerFrom}
                    maxLength={24}
                    placeholder="Your name"
                    onChange={(event) => setOfferFrom(event.target.value)}
                  />
                  <input
                    value={offerFor}
                    maxLength={24}
                    placeholder="For someone (optional)"
                    onChange={(event) => setOfferFor(event.target.value)}
                  />
                  <input
                    value={offerText}
                    maxLength={140}
                    placeholder={offerKind === "message" ? "A short message" : "A line with it (optional)"}
                    onChange={(event) => setOfferText(event.target.value)}
                  />
                  <button type="submit">Send into the world</button>
                  {offerNote && <p>{offerNote}</p>}
                </form>
              )}
            </div>
            <Button
              name={copiedAgent ? "Copied agent.md URL" : "Bring your AI agent · Copy agent.md"}
              icon={copiedAgent ? Check : Bot}
              className={"agent-link" + (copiedAgent ? " copied" : "")}
              click={copyAgentUrl}
            />
            <div className="glass regions" aria-label="World regions">
              <Button
                name="Jungle"
                icon={Trees}
                active={!overview && region === "jungle"}
                click={goJungle}
              />
              <Button
                name="Village"
                icon={Home}
                active={!overview && region === "village"}
                click={goVillage}
              />
            </div>
            <div className="glass zoom">
              <Button
                name="Zoom in"
                icon={Plus}
                click={() => viewer.current?.zoom(0.71)}
              />
              <Button
                name="Zoom out"
                icon={Minus}
                click={() => viewer.current?.zoom(1.4)}
              />
            </div>
            <Button
              name="Aerial view"
              icon={ScanEye}
              active={!!overview}
              click={() => viewer.current?.aerial()}
            />
            <Button
              name={"Center on " + a.name}
              icon={LocateFixed}
              click={() => {
                setRegion(isHuman(a) ? "village" : "jungle");
                select(a.id);
              }}
            />
            {a.id !== data.fox && (
              <Button
                name="Return to fox"
                icon={PawPrint}
                click={goJungle}
              />
            )}
          </div>
          <Social />
          <span className="sr-only" role="status">
            {copied ? "Token address copied" : copiedAgent ? "Agent guide URL copied" : ""}
          </span>
          {panel && (
            <Details
              key={panel + a.id}
              tab={panel}
              data={data}
              a={a}
              select={select}
              inspectBuilding={inspectBuilding}
              copyAgentUrl={copyAgentUrl}
              copiedAgent={copiedAgent}
              go={(pt) => {
                viewer.current?.go(pt);
                setFree(true);
                setPanel("");
              }}
              close={() => setPanel("")}
            />
          )}
        </>
      ) : (
        <div className="status">
          {error
            ? "WebGL 2 is required. Enable hardware acceleration in this browser."
            : offline
              ? "Waiting for the local server…"
              : "Entering ECOVARA…"}
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

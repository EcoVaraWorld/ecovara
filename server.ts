// language: TypeScript, file: server.ts
// *One process, one world, one SQLite file. The viewer, the almanac pages, the gifts door
//  and the admin page all read the same world; only a gift and an admin request write.*
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
import { Store } from "./storage";
import { HostedMinds, Voice, WildMind } from "./mind";
import { feedNote, tick, snapshot, type World } from "./world/sim";
import {
  agentGuideMarkdown,
  agentHelp,
  applyDecision,
  joinVisitor,
  releaseQuiet,
  seatByToken,
  seatCast,
  situation,
} from "./world/agent";
import { leaveOffering } from "./world/offering";
import { day, seasonDays } from "./world/species";
import { humanDemographyStats } from "./world/human";
import { calendarDate, HOUR, part, moon, tide, sleepTime, worldClockSeconds } from "./world/cycle";
import { places, placeIds, offTrack, landmarkKeys } from "./world/places";
import { villagePlaceIds, villagePlaces, villageStockCaps } from "./world/village";
import {
  GIFT,
  POST,
  EVENT,
  giftName,
  checkNote,
  checkPost,
  checkReply,
  checkLetter,
  judgeGift,
  type Gift,
} from "./world/gifts";
import {
  COOKIE,
  newVisitorId,
  unseal,
  cookieHeader,
  parseCookies,
  networkOf,
  utcDay,
  markFor,
  jpegSize,
  stripJpeg,
  clientIp,
} from "./visitors";

if (existsSync(".env")) process.loadEnvFile();
const port = Number(process.env.PORT || 8787),
  host = process.env.HOST || "127.0.0.1",
  prod = process.argv.includes("--prod");
const vite = prod
  ? null
  : await (
      await import("vite")
    ).createServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
mkdirSync("data", { recursive: true });
const file = process.env.JUNGLE_DB || "data/ecovara.db";
// the world was saved as data/aranya.db before the rename — adopt it once so no history is lost
if (!process.env.JUNGLE_DB && !existsSync(file) && existsSync("data/aranya.db"))
  copyFileSync("data/aranya.db", file);
const store = new Store(file);
const origin = 6 * HOUR; // New worlds start on Summer · Day 1 · 06:00 Morning (5m daylight ahead)
const w = store.load(process.env.JUNGLE_SEED || "ecovara", origin);
seatCast(w);
const secret = store.secret();
const adminSecret = process.env.ADMIN_SECRET || "";
const giftsOpen =
  process.env.GIFTS_OPEN === "1" &&
  !!process.env.OPENAI_API_KEY &&
  (!!process.env.TURNSTILE_SECRET || !prod);
const clients = new Set<ServerResponse>();
const voice = new Voice((e, s) => store.replace(w, e, s));
const wildMind = new WildMind();
const hosted = new HostedMinds();
const aiStatus = (castOn: boolean) => {
  const h = hosted.publicStatus(w);
  const wm = wildMind.publicStatus();
  if (!castOn) return wm;
  if (!wildMind.enabled()) return h;
  return {
    active: h.active || wm.active,
    cast: true as const,
    phase: h.phase === "thinking" || wm.phase === "thinking" ? "thinking" : "observing",
    nextInSec: Math.min(h.nextInSec, wm.nextInSec),
    intervalMs: h.intervalMs,
    foxTurns: h.foxTurns + wm.foxTurns,
    wildlifeTurns: h.wildlifeTurns + wm.wildlifeTurns,
    villageTurns: h.villageTurns + wm.villageTurns,
    failures: h.lastAt >= wm.lastAt ? h.failures : wm.failures,
    lastAt: Math.max(h.lastAt, wm.lastAt),
    recent: [...h.recent, ...wm.recent]
      .sort((a, b) => b.at - a.at)
      .slice(0, 10),
  };
};
const frame = () => {
  const castOn = !!w.seats?.some((s) => s.holder === "hosted");
  const ai = aiStatus(castOn);
  return JSON.stringify({
    ...snapshot(w),
    voice: castOn ? (ai.active ? "Live AI" : "Waiting") : ai.active ? "Live AI" : "Local",
    ai,
    gifts: store.waitingCount(),
  });
};
// ---- the watch: one line to a webhook when the loop fails or stalls ----
let watchAt = 0,
  trouble = "";
async function watchSay(line: string) {
  trouble = line;
  const hook = process.env.ALERT_WEBHOOK_URL;
  if (!hook) return;
  const nowMs = Date.now();
  if (nowMs - watchAt < 10 * 60 * 1000) return;
  watchAt = nowMs;
  try {
    const r = await fetch(hook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "ECOVARA · " + line }),
    });
    if (!r.ok) watchAt = 0;
  } catch {
    watchAt = 0;
  }
}

// ---- what a browser is told to do with every answer ----
const worldHeaders = {
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
};
const pageHeaders = {
  "X-Content-Type-Options": "nosniff",
  // static.cloudflareinsights.com / cloudflareinsights.com: the edge proxy injects the
  // Web Analytics beacon into HTML; without these two sources every page logs a CSP error
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://cloudflareinsights.com https://challenges.cloudflare.com; frame-src 'self' https://challenges.cloudflare.com; frame-ancestors 'self'; form-action 'self'; base-uri 'none'",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function send(res: ServerResponse, status: number, type: string, body: string | Buffer, headers: Record<string, string> = {}) {
  res.writeHead(status, { "Content-Type": type, ...headers });
  res.end(body);
}
function json(res: ServerResponse, status: number, data: unknown, cache = "no-store") {
  send(res, status, "application/json; charset=utf-8", JSON.stringify(data), {
    ...worldHeaders,
    "Cache-Control": cache,
  });
}
function page(res: ServerResponse, status: number, html: string) {
  send(res, status, "text/html; charset=utf-8", html, {
    ...pageHeaders,
    "Cache-Control": "no-cache",
  });
}
function fail(res: ServerResponse) {
  res.writeHead(404, { ...worldHeaders, "Cache-Control": "no-store" });
  res.end();
}

// ---- per-address counts: 600 reads and 30 writes a minute ----
const hits = new Map<string, { read: number[]; write: number[] }>();
const offerGap = new Map<string, number>();
function limited(ip: string, write: boolean) {
  const nowMs = Date.now();
  const entry = hits.get(ip) ?? { read: [], write: [] };
  const arr = write ? entry.write : entry.read;
  while (arr.length && nowMs - arr[0] > 60000) arr.shift();
  arr.push(nowMs);
  hits.set(ip, entry);
  if (hits.size > 20000)
    for (const [k, v] of hits)
      if (!v.read.length && !v.write.length) hits.delete(k);
  return arr.length > (write ? 30 : 600);
}

async function body(req: IncomingMessage, limit = 2 * 1024 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw Error("too large");
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

type Part = { filename: string; type: string; data: Buffer };
/** The small multipart reader the gifts door needs: fields and one picture. */
function multipart(buf: Buffer, boundary: string) {
  const out = new Map<string, Part>();
  const mark = Buffer.from("--" + boundary);
  let at = buf.indexOf(mark);
  while (at >= 0) {
    at += mark.length;
    if (buf[at] === 0x2d && buf[at + 1] === 0x2d) break;
    if (buf[at] === 0x0d && buf[at + 1] === 0x0a) at += 2;
    const headEnd = buf.indexOf("\r\n\r\n", at);
    if (headEnd < 0) break;
    const head = buf.subarray(at, headEnd).toString("utf8");
    const next = buf.indexOf(mark, headEnd + 4);
    if (next < 0) break;
    let data = buf.subarray(headEnd + 4, next);
    if (data.length >= 2 && data[data.length - 2] === 0x0d && data[data.length - 1] === 0x0a)
      data = data.subarray(0, data.length - 2);
    const name = /name="([^"]*)"/i.exec(head)?.[1] ?? "";
    const filename = /filename="([^"]*)"/i.exec(head)?.[1] ?? "";
    const type = /content-type:\s*([^\r\n]+)/i.exec(head)?.[1]?.trim() ?? "";
    if (name) out.set(name, { filename, type, data: Buffer.from(data) });
    at = next;
  }
  return out;
}

function adminOk(req: IncomingMessage): "ok" | "none" | "bad" {
  if (adminSecret.length < 16) return "none";
  const header = String(req.headers.authorization || "");
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(token),
    b = Buffer.from(adminSecret);
  if (a.length !== b.length) return "bad";
  return timingSafeEqual(a, b) ? "ok" : "bad";
}
function adminGate(req: IncomingMessage, res: ServerResponse): boolean {
  const state = adminOk(req);
  if (state === "none") {
    res.writeHead(404, { ...worldHeaders, "Cache-Control": "no-store" });
    res.end();
    return false;
  }
  if (state === "bad") {
    json(res, 401, { ok: false, why: "secret" });
    return false;
  }
  return true;
}

function sameOrigin(req: IncomingMessage) {
  const ref = String(req.headers.origin || req.headers.referer || "");
  if (!ref) return false;
  try {
    return new URL(ref).host === String(req.headers.host || "");
  } catch {
    return false;
  }
}

async function person(req: IncomingMessage, token: string, ip: string) {
  const key = process.env.TURNSTILE_SECRET;
  if (!key) return !prod;
  if (!token) return false;
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: key, response: token, remoteip: ip }),
    });
    const data = (await r.json()) as { success?: boolean };
    return !!data.success;
  } catch {
    return false;
  }
}

/** OpenAI's moderation endpoint. null means the check could not be made. */
async function moderated(text: string, who: string): Promise<boolean | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  try {
    const r = await fetch("https://api.openai.com/v1/moderations", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({ model: "omni-moderation-latest", input: text + "\n" + who }),
    });
    if (!r.ok) return null;
    const data = (await r.json()) as { results?: { flagged?: boolean }[] };
    const result = data.results?.[0];
    return result ? !result.flagged : null;
  } catch {
    return null;
  }
}

const startDay = Math.floor((w.dayBase ?? w.origin) / day);
const islandDay = (at = w.time) => calendarDate(w.origin, at, w.dayBase).seasonDay;
const totalIslandDay = (at = w.time) => calendarDate(w.origin, at, w.dayBase).totalDay;
/** How many things this visitor may still leave today, by cookie and by address. */
function roomLeft(visitor: string | null, ip: string, nowMs: number) {
  const today = utcDay(nowMs),
    mark = markFor(secret, ip, today),
    c = store.giftCounts(visitor ?? "", mark, today, nowMs - 24 * 3600 * 1000);
  const allowed =
    c.visitorGifts < GIFT.visitorGifts &&
    c.visitorTries < GIFT.visitorTries &&
    (!mark || (c.addressGifts < GIFT.addressGifts && c.addressTries < GIFT.addressTries));
  return allowed ? GIFT.visitorGifts - c.visitorGifts : 0;
}
const clockText = () => {
  const s = worldClockSeconds(w.origin + w.time);
  return (
    String(Math.floor(s / 3600)).padStart(2, "0") +
    ":" +
    String(Math.floor((s % 3600) / 60)).padStart(2, "0") +
    ":" +
    String(s % 60).padStart(2, "0")
  );
};
const fox = () => w.animals.find((a) => a.id === w.fox);
const foxName = () => fox()?.name || "the fox";
const pausedSince = () => Number(store.meta("paused_since") || 0);

function adminStatus() {
  const f = fox();
  const snap = snapshot(w);
  const kept = store.keptGifts(48);
  return {
    now: Date.now(),
    island: {
      at: w.time,
      day: islandDay(),
      clockScale: 1,
      clock: clockText(),
      part: snap.part,
      weather: w.weather,
      doing: f?.doing || f?.act || "",
      paused: pausedSince() > 0,
    },
    paused: { since: pausedSince() },
    loop: {
      tickedAt: lastTickMs,
      turns: voice.turns + wildMind.foxTurns + wildMind.wildlifeTurns + wildMind.villageTurns,
      nextBeatAt: lastTickMs + 1000,
      failures: voice.failures + wildMind.failures,
      cachedShare: 0,
      standIn: !wildMind.enabled() && voice.label === "Local",
      lastTurn: wildMind.lastAt || voice.lastTurn,
    },
    money: {
      budget: 0,
      spentToday: 0,
      spent: false,
      dayEndsAt: Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate() + 1),
      days: [],
      ever: 0,
    },
    models: {
      mind: process.env.MIND_MODEL || (wildMind.enabled() ? wildMind.status().model : voice.label),
      sleep: "none",
      reader: "none",
      judge: process.env.JUDGE_MODEL || (process.env.OPENAI_API_KEY ? "gpt-4o-mini" : "none"),
      maker: "none",
    },
    watch: { tells: !!process.env.ALERT_WEBHOOK_URL, trouble },
    gifts: { open: giftsOpen, waiting: store.waitingCount(), kept: kept.length, total: store.totalGifts() },
    x: { handle: "", account: null, posts: 0, replies: 0, waiting: 0, read: 0, trouble: null },
    mail: { office: "", domain: "", listed: false, creatures: [], written: 0, waiting: 0, unanswered: 0, read: 0, trouble: null },
  };
}

let lastTickMs = Date.now();
const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost"),
    path = url.pathname;
  const ip = networkOf(clientIp(req.headers, req.socket.remoteAddress));
  const write =
    req.method !== "GET" &&
    (path === "/api/gifts" ||
      path === "/api/x/callback" ||
      path.startsWith("/api/admin") ||
      path === "/api/agent/join" ||
      path === "/api/agent/act" ||
      path === "/api/offer");
  if (path.startsWith("/api/") && limited(ip, write)) {
    res.writeHead(429, {
      ...worldHeaders,
      "Retry-After": "60",
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    });
    return res.end("Too many requests\n");
  }

  // ---- pages that are the island's own ----
  if (!path.startsWith("/api/")) {
    if (path === "/robots.txt")
      return send(
        res,
        200,
        "text/plain; charset=utf-8",
        "User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/admin\n\nSitemap: https://ecovara.world/sitemap.xml\n",
        { "Cache-Control": "public, max-age=3600" },
      );
function requestOrigin(req: IncomingMessage) {
  const hostHeader = String(req.headers.host || "").trim();
  const safeHost = /^[A-Za-z0-9.:-]+$/.test(hostHeader) ? hostHeader : "ecovara.world";
  const protoHeader = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  const proto =
    protoHeader === "http" || protoHeader === "https"
      ? protoHeader
      : safeHost.startsWith("localhost") || safeHost.startsWith("127.0.0.1")
        ? "http"
        : "https";
  return `${proto}://${safeHost}`;
}

    if (path === "/sitemap.xml")
      return send(
        res,
        200,
        "application/xml; charset=utf-8",
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">` +
          ["/", "/agent.md", "/docs", "/almanac", "/gifts"]
            .map((p) => `<url><loc>https://ecovara.world${p}</loc></url>`)
            .join("") +
          "</urlset>\n",
        { "Cache-Control": "public, max-age=3600" },
      );
    if (path === "/favicon.ico") return send(res, 204, "image/x-icon", "");
    if (path === "/.well-known/post-office.json") return fail(res);
    if (path === "/agent.md" || path === "/api/agent.md")
      return send(
        res,
        200,
        "text/markdown; charset=utf-8",
        agentGuideMarkdown(requestOrigin(req)),
        {
          "Cache-Control": "public, max-age=300",
          "Access-Control-Allow-Origin": "*",
        },
      );
    if (path === "/docs") return page(res, 200, docsPage());
    if (path === "/almanac") return page(res, 200, almanacPage());
    if (path === "/gifts") return page(res, 200, giftsPage());
    if (path === "/admin") return adminSecret.length >= 16 ? page(res, 200, adminPage()) : fail(res);
    if (vite) return vite.middlewares(req, res, () => fail(res));
    if (
      path !== "/" &&
      path !== "/og.jpg" &&
      !/^\/(assets|sounds)\/[\w.-]+$/.test(path)
    )
      return fail(res);
    const staticFile = path === "/" ? "dist/index.html" : "dist" + path;
    if (!existsSync(staticFile)) return fail(res);
    const mime: Record<string, string> = {
      js: "text/javascript",
      css: "text/css",
      html: "text/html",
      woff2: "font/woff2",
      woff: "font/woff",
      mp3: "audio/mpeg",
      json: "application/json",
      png: "image/png",
      jpg: "image/jpeg",
      svg: "image/svg+xml",
    };
    return send(
      res,
      200,
      mime[staticFile.split(".").pop()!] || "application/octet-stream",
      readFileSync(staticFile),
      {
        ...pageHeaders,
        "Cache-Control":
          staticFile.endsWith("index.html") ? "no-cache" : "public, max-age=3600",
      },
    );
  }

  // ---- a visitor leaves food, seed, or a message in the living world ----
  if (path === "/api/offer" && req.method === "POST") {
    const nowMs = Date.now();
    const last = offerGap.get(ip) ?? 0;
    if (nowMs - last < 25_000) {
      return json(res, 429, { ok: false, why: "Wait a moment before leaving another gift.", retry_in_seconds: Math.ceil((25_000 - (nowMs - last)) / 1000) });
    }
    let data: { kind?: string; from?: string; text?: string; where?: string; for?: string } = {};
    try {
      data = JSON.parse((await body(req, 16_000)).toString("utf8") || "{}");
    } catch {
      return json(res, 422, { ok: false, why: "Send JSON." });
    }
    const left = leaveOffering(w, data);
    if (!left.ok) return json(res, 422, left);
    offerGap.set(ip, nowMs);
    return json(res, 200, { ok: true, line: left.line, offering: left.offering });
  }

  // ---- minds that come to live here ----
  if (path === "/api/agent" && req.method === "GET")
    return json(res, 200, agentHelp, "no-store");
  if (path === "/api/agent/join" && req.method === "POST") {
    let data: { name?: string; body?: string; nature?: string[]; runs_on?: string; sex?: string } = {};
    try {
      data = JSON.parse((await body(req, 20_000)).toString("utf8") || "{}");
    } catch {
      return json(res, 422, { ok: false, why: "Send JSON." });
    }
    const joined = joinVisitor(w, data);
    if (!joined.ok) return json(res, 422, { ok: false, why: joined.why });
    return json(res, 200, {
      ok: true,
      key: joined.token,
      name: joined.seat.name,
      body: joined.seat.body,
      situation: joined.situation,
      next_in_seconds: 0,
    });
  }
  if (path === "/api/agent/look" || path === "/api/agent/act") {
    const header = String(req.headers.authorization || "");
    const token = /^Bearer\s+(\S+)$/i.exec(header)?.[1] || "";
    const seat = seatByToken(w, token);
    if (!seat) return json(res, 401, { ok: false, why: "That key does not live here." });
    if (path === "/api/agent/look") {
      const view = situation(w, seat);
      return json(res, 200, {
        ok: true,
        name: seat.name,
        situation: view.text,
        open: view.open,
        next_in_seconds: Math.max(0, seat.nextAt - w.time),
      });
    }
    if (req.method !== "POST") return json(res, 405, { ok: false, why: "POST the decision." });
    let data: {
      thought?: string;
      work?: string;
      say?: { to?: string; words?: string };
      feel?: { who?: string; change?: number };
      aim?: string;
      remember?: string;
    } = {};
    try {
      data = JSON.parse((await body(req, 20_000)).toString("utf8") || "{}");
    } catch {
      return json(res, 422, { ok: false, why: "Send JSON." });
    }
    const result = applyDecision(w, seat, {
      thought: data.thought,
      work: data.work,
      say: data.say ? { to: String(data.say.to || ""), words: String(data.say.words || "") } : undefined,
      feel: data.feel ? { who: String(data.feel.who || ""), change: Number(data.feel.change) } : undefined,
      aim: data.aim,
      remember: data.remember,
    });
    return json(res, result.ok ? 200 : 422, result);
  }

  // ---- the gifts door ----
  if (path === "/api/gifts" && req.method === "POST") {
    const cookies = parseCookies(req.headers.cookie);
    let visitor = unseal(secret, cookies[COOKIE]);
    if (!visitor) {
      visitor = newVisitorId();
      res.setHeader("Set-Cookie", cookieHeader(secret, visitor, prod));
    }
    const nowMs = Date.now();
    const today = utcDay(nowMs);
    const mark = markFor(secret, ip, today);
    store.wipeMarks(today);
    const since = nowMs - 24 * 3600 * 1000;
    const counts = store.giftCounts(visitor, mark, today, since);
    store.attempt(visitor, mark, today, nowMs);
    const why = (status: number, reason: string) => json(res, status, { ok: false, why: reason });

    if (!giftsOpen) return why(503, "closed");
    if (!sameOrigin(req)) return why(403, "person");
    if (store.waitingCount() >= GIFT.waiting) return why(429, "full");
    if (
      counts.visitorGifts >= GIFT.visitorGifts ||
      counts.visitorTries >= GIFT.visitorTries ||
      (mark && (counts.addressGifts >= GIFT.addressGifts || counts.addressTries >= GIFT.addressTries))
    )
      return why(429, "limit");

    let kind = "note",
      name = "",
      note = "",
      picture: Buffer | null = null,
      token = "";
    const type = String(req.headers["content-type"] || "");
    try {
      const raw = await body(req);
      if (type.startsWith("multipart/form-data")) {
        const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(type);
        if (!boundary) return why(400, "empty");
        const parts = multipart(raw, boundary[1] || boundary[2]);
        kind = parts.get("kind")?.data.toString("utf8") || "note";
        name = parts.get("name")?.data.toString("utf8") || "";
        note = parts.get("note")?.data.toString("utf8") || "";
        token = parts.get("cf-turnstile-response")?.data.toString("utf8") || "";
        const file = parts.get("picture");
        if (file && file.data.length) {
          if (file.data.length > GIFT.pictureBytes) return why(400, "picture");
          const size = jpegSize(file.data);
          if (!size || size.width > GIFT.pictureSide || size.height > GIFT.pictureSide)
            return why(400, "picture");
          picture = stripJpeg(file.data);
        }
      } else {
        const data = JSON.parse(raw.toString("utf8") || "{}") as Record<string, unknown>;
        kind = String(data.kind || "note");
        name = String(data.name || "");
        note = String(data.note || "");
        token = String(data["cf-turnstile-response"] || "");
      }
    } catch {
      return why(400, "empty");
    }

    if (!(await person(req, token, ip))) return why(403, "person");
    if (kind !== "note" && kind !== "picture") return why(400, "empty");
    if (kind === "picture" && !picture) return why(400, "picture");

    const checked = checkNote(note, name);
    if (kind === "note" && !checked.ok) return why(400, checked.why === "empty" ? "empty" : "empty");
    const from = giftName(name);
    const shown = kind === "note" ? (checked.ok ? checked.text : "") : "";

    const verdict = await moderated(
      kind === "picture" ? "a picture, described only by its sender as a picture" : shown,
      from,
    );
    if (verdict !== true) return why(422, "unfit");

    const gift: Gift = {
      id: crypto.randomUUID(),
      kind: kind as Gift["kind"],
      from,
      note: shown,
      caption: "",
      place: "office",
      leftAt: nowMs,
      state: "waiting",
      shown: true,
      pictured: kind === "picture",
      mark,
      markDay: today,
      visitor,
      day: islandDay(),
      tries: 0,
    };
    store.addGift(gift, picture);
    return json(res, 200, {
      ok: true,
      gift: { id: gift.id, kind: gift.kind, place: gift.place, leftAt: gift.leftAt, fate: null },
    });
  }

  // ---- admin ----
  if (path.startsWith("/api/admin")) {
    if (!adminGate(req, res)) return;
    if (path === "/api/admin" && req.method === "GET")
      return json(res, 200, adminStatus());
    if (path === "/api/admin/gifts" && req.method === "GET") {
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 20)));
      return json(res, 200, {
        gifts: store.listGifts(limit).map((g) => ({
          id: g.id,
          kind: g.kind,
          from: g.state === "refused" || g.state === "removed" ? "" : g.from,
          note: g.state === "refused" || g.state === "removed" ? "" : g.note,
          caption: g.state === "refused" || g.state === "removed" ? "" : g.caption,
          place: g.place,
          leftAt: g.leftAt,
          state: g.state,
          shown: g.shown,
          pictured: g.pictured,
        })),
        total: store.totalGifts(),
      });
    }
    if (path === "/api/admin/pause" && req.method === "POST") {
      if (!pausedSince()) store.setMeta("paused_since", String(Date.now()));
      return json(res, 200, adminStatus());
    }
    if (path === "/api/admin/resume" && req.method === "POST") {
      store.setMeta("paused_since", "");
      return json(res, 200, adminStatus());
    }
    if (path === "/api/admin/event" && req.method === "POST") {
      let text = "";
      try {
        const data = JSON.parse((await body(req)).toString("utf8") || "{}") as { text?: string };
        text = String(data.text || "");
      } catch {
        return json(res, 422, { ok: false, why: "empty" });
      }
      const clean = text.replace(/\s+/g, " ").trim();
      if (!clean || [...clean].length > EVENT.chars)
        return json(res, 422, { ok: false, why: "length" });
      if ((await moderated(clean, "the island's keeper")) !== true)
        return json(res, 422, { ok: false, why: "unfit" });
      w.events.push({ id: w.fox, text: clean, at: w.time, type: "event", key: String(++w.serial) });
      return json(res, 200, { ok: true, text: clean });
    }
    if (path === "/api/admin/gifts/remove" && req.method === "POST") {
      let id = "";
      try {
        id = String((JSON.parse((await body(req)).toString("utf8") || "{}") as { id?: string }).id || "");
      } catch {
        /* an empty id is answered below */
      }
      const gift = id ? store.gift(id) : null;
      if (!gift) return json(res, 404, { ok: false, why: "none" });
      if (gift.state === "refused" || gift.state === "removed")
        return json(res, 409, { ok: false, why: "nothing" });
      const gone = store.removeGift(id);
      return json(res, 200, { ok: true, gift: gone, lines: 0 });
    }
    if (path === "/api/admin/alert" && req.method === "POST") {
      const hook = process.env.ALERT_WEBHOOK_URL;
      if (!hook) return json(res, 409, { ok: false, why: "nowhere" });
      try {
        const r = await fetch(hook, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text:
              "ECOVARA test alert · " + clockText() + " island time. The watch can reach this address.",
          }),
        });
        return json(res, r.ok ? 200 : 502, r.ok ? { ok: true } : { ok: false, why: "refused" });
      } catch {
        return json(res, 502, { ok: false, why: "refused" });
      }
    }
    return json(res, 404, { ok: false, why: "none" });
  }
  if (path === "/api/x/callback") return json(res, 404, { ok: false, why: "no account" });

  if (req.method !== "GET") {
    res.writeHead(405, { ...worldHeaders, "Cache-Control": "no-store" });
    res.end();
    return;
  }

  // ---- reading ----
  if (path === "/api/events") {
    res.writeHead(200, {
      ...worldHeaders,
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    });
    clients.add(res);
    res.write("data: " + frame() + "\n\n");
    res.on("close", () => clients.delete(res));
    return;
  }
  const publicCache = "public, max-age=5";
  if (path === "/api/health")
    return json(res, 200, { ok: true, time: w.time, paused: pausedSince() > 0 });
  if (path === "/api/state") return json(res, 200, JSON.parse(frame()), publicCache);
  if (path === "/api/status") {
    const f = fox();
    return json(
      res,
      200,
      {
        now: w.time,
        clock: clockText(),
        island: {
          day: islandDay(),
          seasonDay: islandDay(),
          seasonDays,
          totalDay: totalIslandDay(),
          year: calendarDate(w.origin, w.time, w.dayBase).yearNum,
          season: w.season,
          part: part(w.origin + w.time),
          weather: w.weather,
        },
        doing: f?.doing || f?.act || "",
        sleepLeft: snapshot(w).sleepLeft,
        paused: pausedSince() > 0,
        gifts: { waiting: store.waitingCount(), open: giftsOpen },
      },
      publicCache,
    );
  }
  if (path === "/api/almanac") {
    const t = tide(w.origin + w.time, w.seed);
    return json(
      res,
      200,
      {
        clock: clockText(),
        day: islandDay(),
        seasonDay: islandDay(),
        seasonDays,
        totalDay: totalIslandDay(),
        year: calendarDate(w.origin, w.time, w.dayBase).yearNum,
        season: w.season,
        part: part(w.origin + w.time),
        moon: moon(w.origin + w.time),
        tide: t,
        weather: w.weather,
        sleepLeft: snapshot(w).sleepLeft,
        places: placeIds.map((id) => ({
          id,
          name: places[id].name,
          does: places[id].does,
          doing: places[id].doing,
          done: places[id].done,
          takes: places[id].takes,
          rest: places[id].rest,
          shelter: !!places[id].shelter,
          neighbours: places[id].neighbours,
          look: places[id].look,
        })),
        landmarks: landmarkKeys.map((k) => ({
          key: k,
          name: offTrack[k].name,
          base: offTrack[k].base,
          walk: offTrack[k].walk,
          tidal: !!offTrack[k].tidal,
          here: k === "pools" ? t.pools : true,
        })),
        villagePlaces: villagePlaceIds.map((id) => ({
          id,
          name: villagePlaces[id].name,
          does: villagePlaces[id].does,
          doing: villagePlaces[id].doing,
          done: villagePlaces[id].done,
          shelter: !!villagePlaces[id].shelter,
          look: villagePlaces[id].look,
        })),
      },
      publicCache,
    );
  }
  if (path === "/api/village") {
    return json(
      res,
      200,
      {
        name: w.village.name,
        center: w.village.center,
        stock: w.village.stock,
        caps: villageStockCaps(w.village),
        buildings: w.village.buildings,
        nodes: w.village.nodes,
        inventions: w.village.inventions ?? [],
        stats: humanDemographyStats(w),
        places: villagePlaceIds.map((id) => villagePlaces[id]),
        humans: w.humans.filter((h) => h.dead === undefined),
      },
      publicCache,
    );
  }
  if (path === "/api/archive")
    return json(
      res,
      200,
      [
        ...w.animals
          .filter((a) => a.dead !== undefined)
          .map(({ id, kind, name, dead, born, cause }) => ({ id, kind, name, dead, born, cause })),
        ...w.humans
          .filter((h) => h.dead !== undefined)
          .map(({ id, role, name, dead, born, cause }) => ({
            id,
            kind: "Villager · " + role,
            name,
            dead,
            born,
            cause,
          })),
      ].sort((a, b) => (b.dead ?? 0) - (a.dead ?? 0)),
      publicCache,
    );
  if (path === "/api/diary") {
    const today = totalIslandDay();
    const asked = Number(url.searchParams.get("day") || today);
    const from = (startDay + asked - 1) * day - w.origin;
    const to = (startDay + asked) * day - w.origin;
    const kept = store.diaryBetween(Math.max(from, 0), Math.max(to, 0));
    const live = w.events.filter((e) => e.at >= from && e.at < to);
    const seen = new Set(kept.map((e) => e.key));
    const entries = [...live.filter((e) => !seen.has(e.key)), ...kept]
      .sort((a, b) => a.at - b.at || +a.key - +b.key)
      .slice(0, 500)
      .map((e) => ({
        at: e.at,
        kind: e.type === "event" ? "event" : e.type,
        text: e.text,
        place: null,
        mood: null,
        link: null,
        errand: null,
      }));
    return json(res, 200, { day: asked, seasonDay: islandDay(), today, entries }, asked === today ? publicCache : "public, max-age=3600");
  }
  if (path === "/api/memories") {
    const f = fox();
    return json(
      res,
      200,
      {
        today: islandDay(),
        slots: { short: 5, long: 0 },
        memories: (f?.memory ?? []).map((text, i) => ({ text, firmness: 1 - i * 0.1 })),
      },
      publicCache,
    );
  }
  if (path === "/api/brain")
    return json(
      res,
      200,
      {
        persona: "Every entity lives independently.",
        curious: [],
        traits: [],
        skills: [],
        wonders: [],
        views: [],
      },
      publicCache,
    );
  if (path === "/api/gifts") {
    const mine = parseCookies(req.headers.cookie)[COOKIE];
    const visitor = unseal(secret, mine);
    return json(
      res,
      200,
      {
        open: giftsOpen,
        siteKey: process.env.TURNSTILE_SITE_KEY || "",
        waiting: store.waitingCount(),
        left: roomLeft(visitor, ip, Date.now()),
        kept: store.keptGifts(48).map((g) => ({
          id: g.id,
          from: g.from,
          kind: g.kind,
          note: g.note,
          caption: g.caption,
          place: g.place,
          day: g.day,
          at: g.leftAt,
        })),
      },
      publicCache,
    );
  }
  if (path === "/api/gifts/mine") {
    const visitor = unseal(secret, parseCookies(req.headers.cookie)[COOKIE]);
    const nowMs = Date.now();
    const since = nowMs - 24 * 3600 * 1000;
    const mine = visitor
      ? store
          .listGifts(100)
          .filter((g) => g.visitor === visitor && g.leftAt > since)
      : [];
    return json(res, 200, {
      left: roomLeft(visitor, ip, nowMs),
      gifts: mine.map((g) => ({
        id: g.id,
        kind: g.kind,
        place: g.place,
        leftAt: g.leftAt,
        fate: g.state === "waiting" || g.state === "judging" ? null : g.state,
      })),
    });
  }
  if (path === "/api/gallery") return json(res, 200, { things: [], total: 0 }, publicCache);
  if (/^\/api\/gallery\/[\w-]+\.png$/.test(path)) return fail(res);
  const picture = path.match(/^\/api\/gifts\/([\w-]+)\.jpg$/);
  if (picture) {
    const gift = store.gift(picture[1]);
    const data = gift && gift.state === "kept" ? store.giftPicture(gift.id) : null;
    if (!data) return fail(res);
    return send(res, 200, "image/jpeg", data, {
      "Cache-Control": "public, max-age=3600",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer",
    });
  }
  const match = path.match(/^\/api\/entities\/(\d+)(?:\/(diary|memories|family))?$/);
  const a = match ? w.animals.find((a) => a.id === +match[1]) : null;
  const h = match && !a ? w.humans.find((hm) => hm.id === +match[1]) : null;
  const target = a ?? h;
  if (!match || !target) return fail(res);
  const data =
    match[2] === "diary"
      ? store.diary(w, target.id, Number(url.searchParams.get("before") || Infinity))
      : match[2] === "memories"
        ? target.memory
        : match[2] === "family"
          ? a
            ? w.animals.filter(
                (b) =>
                  a.parents.includes(b.id) ||
                  b.parents.includes(a.id) ||
                  b.id === a.id ||
                  b.parents.some((id) => a.parents.includes(id)),
              )
            : w.humans.filter(
                (b) =>
                  h!.parents.includes(b.id) ||
                  b.parents.includes(h!.id) ||
                  b.id === h!.id ||
                  b.id === h!.partner ||
                  b.parents.some((id) => h!.parents.includes(id)),
              )
          : target;
  return json(res, 200, data, publicCache);
});

// ---- the pages ----
const paper = `
:root{--paper:#f4ecd8;--ink:#4a2340;--jade:#2f6f5e;--amber:#a86a1f;--red:#9b3a2f}
*{box-sizing:border-box}body{margin:0;background:#1b2a24;color:var(--ink);
font:16px/1.55 Georgia,"Times New Roman",serif}
.wrap{max-width:820px;margin:0 auto;padding:32px 20px 64px}
.sheet{background:var(--paper);border-radius:6px;padding:34px 30px;box-shadow:0 18px 50px #0007}
h1,h2,h3{font-family:"Palatino Linotype",Palatino,Georgia,serif;letter-spacing:.2px}
h1{font-size:30px;margin:0 0 6px}h2{margin:30px 0 8px;font-size:21px}
h3{margin:20px 0 4px;font-size:17px}p{margin:8px 0}
a{color:#6b2f57}code{background:#e9dfc6;padding:1px 5px;border-radius:3px;font-size:14px}
pre{background:#e9dfc6;padding:12px;border-radius:4px;overflow:auto;font-size:13px}
nav a{margin-right:14px;font-size:14px}small{color:#6d5a63}
.tag{display:inline-block;border:1px solid #b9a888;border-radius:999px;padding:1px 9px;font-size:12px;margin-right:6px}
button{font:inherit;background:var(--jade);color:#fff;border:0;border-radius:4px;padding:8px 14px;cursor:pointer}
button.ghost{background:transparent;color:var(--ink);border:1px solid #b9a888}
input,textarea{font:inherit;width:100%;padding:8px;border:1px solid #b9a888;border-radius:4px;background:#fffaf0}
label{display:block;margin:12px 0 4px;font-size:14px}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.card{border-top:1px solid #d8c9a8;padding:12px 0}
.muted{color:#6d5a63;font-size:14px}
.foot{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;margin:28px 0 4px;padding-top:14px;border-top:1px solid #d8c9a8;font-size:14px}
.foot a{display:inline-flex;align-items:center;gap:6px;color:var(--jade);text-decoration:none}
.foot a:hover{color:var(--amber)}
.foot svg{width:15px;height:15px;fill:currentColor}
.foot .sp{margin-left:auto;color:#6d5a63}
`;
const xMark = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>`;
const githubMark = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"/></svg>`;
function shell(title: string, body: string, script = "") {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · ECOVARA</title>
<meta name="description" content="ECOVARA — a world that lives on its own. Every entity lives independently.">
<meta property="og:type" content="website">
<meta property="og:site_name" content="ECOVARA">
<meta property="og:title" content="${title} · ECOVARA">
<meta property="og:description" content="Every entity lives independently. Watch an autonomous forest run itself.">
<meta property="og:image" content="https://ecovara.world/og.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="ECOVARA — a world that lives on its own. Tiger, elephant, deer and fox in a jungle beside a village and town roadmap.">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@EcoVaraWorld">
<meta name="twitter:title" content="${title} · ECOVARA">
<meta name="twitter:description" content="Every entity lives independently. Watch an autonomous forest run itself.">
<meta name="twitter:image" content="https://ecovara.world/og.jpg">
<meta name="twitter:image:alt" content="ECOVARA — a world that lives on its own. Tiger, elephant, deer and fox in a jungle beside a village and town roadmap.">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 42'%3E%3Cpath fill='%23e1ee97' d='M20 39C16 32 18 24 24 16C18 20 15 24 14 30C7 18 18 9 36 3C34 21 31 27 22 31Q22 34 24 39Z'/%3E%3Cpath fill='%23e1ee97' d='M15 39Q2 36 2 17Q13 21 14 30L7 25Z'/%3E%3C/svg%3E">
<style>${paper}</style></head><body><div class="wrap"><div class="sheet">
<nav><a href="/">The island</a><a href="/docs">Docs</a><a href="/almanac">Almanac</a><a href="/gifts">Gifts</a></nav>
${body}
<div class="foot"><a href="https://x.com/EcoVaraWorld" target="_blank" rel="me noreferrer">${xMark} @EcoVaraWorld</a><a href="https://github.com/EcoVaraWorld/ecovara" target="_blank" rel="noreferrer">${githubMark} Source</a><span class="sp">Every entity lives independently.</span></div>
</div></div>${script ? `<script>${script}</script>` : ""}</body></html>`;
}

function docsPage() {
  const who = foxName();
  const joinNames = (items: string[]) =>
    items.length <= 1
      ? items.join("")
      : items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
  const placeNames = joinNames(placeIds.map((id) => places[id].name));
  const landmarkNames = joinNames(landmarkKeys.map((k) => offTrack[k].name));
  return shell(
    "Docs",
    `<h1>ECOVARA</h1><p><em>A world that lives on its own.</em> Every entity lives independently.</p>
<p>This is the working guide to the island: what ${who} does, what the world keeps, and what a visitor may change. The source of truth is the world code in <code>world/</code>; these pages are written from it.</p>

<h2>The island</h2>
<p>The island runs in one process beside one SQLite file. The world is a pure function of its seed and its clock: no wall-clock reads, no random numbers, so the server and every viewer work out the same island separately and agree. A save is the whole world; loading it and ticking forward deep-equals an unsaved run.</p>
<p>Nine places sit on the map: ${placeNames}. Twelve tracks join them, the longest walk a little over three minutes. Seven landmarks lie off the tracks: ${landmarkNames}.</p>

<h2>The village</h2>
<p>At the eastern edge of the forest stands Timberedge, a small settlement of huts, a hearth square, a granary, a timber yard, a stone well, edge gardens and a forest gate. Independent human villagers live here with their own needs, roles, families and diaries: they gather wood, stone, herbs and crops, build huts from scratch, keep watch at night and hunt when stores run low, while wildlife flees or raids the gardens.</p>

<h2>A day &amp; seasons</h2>
<p>Each ECOVARA day spans 10 real minutes: 5 minutes of daylight (06:00–18:00) and 5 minutes of night (18:00–06:00). Every 4 real hours completes a full 24-day season (Summer, Rainy, Autumn, Winter), resetting the calendar cleanly to Day 1; four seasons make one 96-day year.</p>
<p>${who} keeps four scheduled rests across the day (Dawn, Midday, Dusk, and Midnight windows), waking at six. Day parts are Dawn from 05:00, Morning from 07:00, Midday from 11:00, Afternoon from 14:00, Dusk from 17:00 and Night from 19:30. Tide runs high twice each ECOVARA day (~5m 10s cycle) and rock pools uncover at low tide.</p>

<h2>Needs, mood and energy</h2>
<p>Five needs run down while ${who} is awake over multi-day spans and refill through eating, drinking, resting, social company, shelter and curiosity. Walking drains Rest twice as fast; rain and storm drain Comfort 2.5×, heat 3×, a breeze 1.4×, and shelter cuts it to 0.3×.</p>
<p>Mood is worked out from the five needs and lifted or knocked by what happens: a need that was low and is filled lifts it, a refusal knocks it seven times as hard, and either fades over minutes. The rings down the left side of the viewer show all five, mood and energy.</p>

<h2>Actions</h2>
<p>One thing at a time. Every request either starts something or is refused with a reason. A refusal changes nothing but mood and writes one plain diary line. Actions are <code>go_to</code>, <code>use_place</code>, <code>inspect</code>, <code>wander</code>, <code>think</code>, <code>watch</code>, <code>browse</code>, <code>make</code>, <code>arrange</code>, <code>decorate</code>, <code>rummage</code>, <code>say</code>, <code>wait</code>, plus <code>sleep</code> and <code>nap</code>.</p>
<p>Actions rest briefly between turns (4 to 8 minutes depending on action; place cooldowns prevent immediate loops). The same action three times in the last six draws a refusal. Out at a landmark only inspect, think, wait and say are allowed; the tide coming back over the pools walks ${who} home.</p>

<h2>Places and landmarks</h2>
<p>Each place has what it does, what ${who} is doing while there, what is said when it is done, and how long it takes and rests. A landmark is found by wandering; the first find is news and lifts mood, and every find fills Curiosity.</p>

<h2>Weather</h2>
<p>Fronts turn over on the world clock. Six weathers: clear, breezy, mist, rain, storm and heat. The viewer reads the same weights and thresholds the world does, so the sky cannot disagree with the island.</p>

<h2>Gifts</h2>
<p>A visitor may leave a note of up to 140 characters, or a picture. Notes and pictures only, never food. There are no accounts: a visitor is a random id in a signed cookie and a name of up to 24 characters.</p>
<p>Each visitor may leave one thing a day and try three times. Three things a day may be left from one address, and nine tries made. The letterbox holds twelve things ${who} has not looked at. An address is never written down: a gift keeps an HMAC-SHA-256 mark made from the network and the UTC day, signed with the world's own secret, wiped when its day is over.</p>
<p>Before anything is stored the request must come from this site's own page, must come from a person (Turnstile when configured), and must pass OpenAI's moderation endpoint. Notes are tidied first: one line, invisible characters out, double quotation marks made single, and a name loses what ends a sentence. A picture is read end to end, kept as the picture alone with its EXIF and XMP stripped, up to 1 MB and 2,048 pixels a side.</p>
<p>The judge decides, not the mind. A separate session answers three questions — fit to show, food, would ${who} keep it — and writes one line for a picture. The mind is told the outcome as news. Gifts are closed unless an OpenAI key is set; a deployed world also needs a Turnstile widget. This island has neither, so the door says so plainly rather than pretending.</p>

<h2>Letters and X</h2>
<p>Letters between creatures and a name on X are off until they are set up. A world without a post office key or an X account is told nothing of either, and asks for nothing. The API reports them as not set up rather than inventing counts.</p>

<h2>Following the world</h2>
<p><code>GET /api/events</code> is a server-sent stream of the whole snapshot whenever it changes. The viewer also reads <code>/api/state</code> once, then follows. Snapshots carry the clock, the day part, the moon, the tide, sleep left, and for each animal its needs, mood, mood word, energy word and what it is doing.</p>

<h2>Admin</h2>
<p><code>/admin</code> is for whoever runs the island. It is not in the menu and not in the sitemap. Without an admin secret of at least sixteen characters there is no admin page at all: its requests answer as if nothing were there. The page keeps the secret in memory only, never in storage or a cookie.</p>
<p>Pause stops the voice: no new events are offered to the mind and no turn is made, while the world keeps its clock and the stand-in keeps ${who} moving, because the stand-in costs nothing. Resume lets the voice up. A sentence of up to 200 characters can be made to happen: it is checked, written into the diary, and told to ${who} as news at the next turn. A gift can be taken off the island for good; what ${who} already knows stays.</p>

<h2>The API</h2>
<p>Reading: <code>/api/state</code>, <code>/api/status</code>, <code>/api/almanac</code>, <code>/api/diary</code>, <code>/api/memories</code>, <code>/api/brain</code>, <code>/api/archive</code>, <code>/api/entities/:id</code>, <code>/api/gifts</code>, <code>/api/gifts/mine</code>. Connecting an external AI agent: <a href="/agent.md">/agent.md</a>, <code>/api/agent</code>, <code>POST /api/agent/join</code>, <code>/api/agent/look</code>, <code>POST /api/agent/act</code>. Giving: <code>POST /api/gifts</code>. Looking after: <code>/api/admin</code>, <code>/api/admin/pause</code>, <code>/api/admin/resume</code>, <code>/api/admin/event</code>, <code>/api/admin/gifts</code>, <code>/api/admin/gifts/remove</code>, <code>/api/admin/alert</code>.</p>
<p>One address may make 600 reads a minute and 30 writes. Over either, the answer is <code>429</code> with <code>Retry-After: 60</code>. Public pages of data are cached five seconds; a visitor's own gifts and every admin answer are never cached. Every answer carries <code>nosniff</code>, a policy that loads nothing and frames nothing, and <code>no-referrer</code>.</p>`,
  );
}

function almanacPage() {
  return shell(
    "Almanac",
    `<h1>The almanac</h1><p class="muted">Read from the island, not typed by hand.</p>
<div id="out"><p class="muted">Reading…</p></div>`,
    `const out=document.getElementById('out');
async function go(){try{
const r=await fetch('/api/almanac');if(!r.ok)throw 0;const d=await r.json();
out.innerHTML='<h2>'+d.clock+' · Day '+d.day+' of '+(d.seasonDays||24)+' · Year '+(d.year||1)+'</h2><p>'+d.part+' · '+['Summer','Rainy','Autumn','Winter'][d.season||0]+' · '+['Clear','Breezy','Mist','Rain','Storm','Heat'][d.weather||0]+' · moon '+d.moon.name+' ('+Math.round(d.moon.illumination*100)+'% lit)</p>'+
'<p>Tide '+d.tide.direction+', '+d.tide.height.toFixed(2)+' m above mean water'+(d.tide.pools?' · the rock pools are uncovered':'')+'.</p>'+
'<h2>Places</h2>'+d.places.map(p=>'<div class="card"><strong>'+p.name+'</strong> <span class="tag">'+p.takes+' s</span><span class="tag">rests '+p.rest+' s</span><br><span class="muted">'+p.does+' · '+p.doing+'</span></div>').join('')+
'<h2>Landmarks</h2>'+d.landmarks.map(l=>'<div class="card"><strong>'+l.name+'</strong> <span class="tag">'+l.base+'</span>'+(l.tidal?'<span class="tag">tidal</span>':'')+(l.here?'':' <span class="tag">under water</span>')+'</div>').join('')+
'<h2>Village places (Timberedge)</h2>'+(d.villagePlaces||[]).map(p=>'<div class="card"><strong>'+p.name+'</strong>'+(p.shelter?' <span class="tag">shelter</span>':'')+'<br><span class="muted">'+p.does+' · '+p.doing+'</span></div>').join('');
}catch{out.innerHTML='<p>The almanac could not be reached. Try again in a moment.</p>'}}
go();setInterval(go,10000);`,
  );
}

function giftsPage() {
  return shell(
    "Gifts",
    `<h1>Gifts</h1><p>A visitor may leave a note of up to ${GIFT.note} characters, or a picture. Notes and pictures only, never food.</p>
<p class="muted">Each visitor may leave one thing a day, and three things may be left from one address. The letterbox holds twelve.</p>
<div id="state" class="muted">Reading…</div>
<div id="formbox"></div>
<h2>What ${foxName()} kept</h2><div id="kept"></div>`,
    `const state=document.getElementById('state'),box=document.getElementById('formbox'),kept=document.getElementById('kept');
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
let tsLoaded=false;
function mountTurnstile(siteKey){
  if(!siteKey)return;
  const host=document.getElementById('ts');if(!host)return;
  const render=()=>{if(window.turnstile&&host)window.turnstile.render(host,{sitekey:siteKey,theme:'light'})};
  if(tsLoaded){render();return}
  tsLoaded=true;
  const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;
  s.onload=render;document.head.appendChild(s);
}
async function load(){try{
const r=await fetch('/api/gifts');const d=await r.json();
kept.innerHTML=d.kept.length?d.kept.map(g=>'<div class="card"><strong>'+esc(g.from)+'</strong> <span class="tag">'+g.kind+'</span><span class="tag">day '+g.day+'</span><br>'+(g.kind==='picture'?'<img src="/api/gifts/'+esc(g.id)+'.jpg" alt="'+esc(g.caption||'Gift picture')+'" style="max-width:100%;max-height:240px;border-radius:4px;margin-top:8px;display:block">'+(g.caption?'<p class="muted">'+esc(g.caption)+'</p>':''):esc(g.note))+'</div>').join(''):'<p class="muted">Nothing has been kept yet.</p>';
if(!d.open){state.textContent='Gifts are not being taken on this island yet: the check for a person and the check for what is fit are not set up here.';box.innerHTML='';return}
const mine=await (await fetch('/api/gifts/mine')).json();
if(mine.left<1){state.textContent='Nothing more can be left today.';box.innerHTML='';return}
state.textContent='One thing may be left today.';
box.innerHTML='<h2>Leave a gift</h2><form id="g"><label for="n">Your name, up to ${GIFT.name} characters</label><input id="n" maxlength="${GIFT.name}"><div class="row" style="margin-top:10px"><button type="button" id="kn">A note</button><button type="button" id="kp" class="ghost">A JPEG picture</button></div><div id="note-box"><label for="t">Your note, up to ${GIFT.note} characters</label><textarea id="t" maxlength="${GIFT.note}" rows="4"></textarea></div><div id="pic-box" style="display:none"><label for="p">JPEG picture (up to 1 MB, 2048 px max side, EXIF stripped)</label><input id="p" type="file" accept="image/jpeg"></div>'+(d.siteKey?'<div id="ts" style="margin-top:12px"></div>':'')+'<p><button type="submit">Send gift</button></p><p id="msg" class="muted"></p></form>';
mountTurnstile(d.siteKey);
let kind='note';
const kn=document.getElementById('kn'),kp=document.getElementById('kp'),nb=document.getElementById('note-box'),pb=document.getElementById('pic-box');
kn.onclick=()=>{kind='note';nb.style.display='block';pb.style.display='none';kn.classList.remove('ghost');kp.classList.add('ghost')};
kp.onclick=()=>{kind='picture';nb.style.display='none';pb.style.display='block';kp.classList.remove('ghost');kn.classList.add('ghost')};
document.getElementById('g').addEventListener('submit',async e=>{e.preventDefault();
const msg=document.getElementById('msg');msg.textContent='Sending…';
const fd=new FormData();fd.set('kind',kind);fd.set('name',document.getElementById('n').value);
if(kind==='note'){fd.set('note',document.getElementById('t').value)}else{const f=document.getElementById('p').files[0];if(!f){msg.textContent='Choose a JPEG picture first.';return}fd.set('picture',f)}
const tsInput=document.querySelector('#g input[name="cf-turnstile-response"]');if(tsInput)fd.set('cf-turnstile-response',tsInput.value);
const res=await fetch('/api/gifts',{method:'POST',body:fd});const out=await res.json();
msg.textContent=out.ok?'The gift is in the letterbox out the front of the Post Office.':({closed:'Gifts are not being taken here yet.',person:'The check for a person did not pass.',empty:'There was nothing in it, or the note was too long.',picture:'The picture could not be used (JPEG up to 1 MB / 2048 px only).',unfit:'It did not pass the check for what is fit to leave.',limit:'Nothing more can be left today.',full:'The letterbox is full.'}[out.why]||'It was not taken.');
if(out.ok){document.getElementById('g').reset();load()}else if(window.turnstile){window.turnstile.reset()}});
}catch{state.textContent='The gifts page could not be reached.'}}
load();`,
  );
}

function adminPage() {
  return shell(
    "Admin",
    `<h1>Looking after the island</h1><p class="muted">The secret is held in this page's memory only. It is written down nowhere.</p>
<p><label for="s">Admin secret</label><input id="s" type="password" autocomplete="off"><div class="row" style="margin-top:10px"><button id="open">Open</button><button id="lock" class="ghost">Lock</button></div></p>
<div id="out"><p class="muted">Locked.</p></div>`,
    `let secret='';const out=document.getElementById('out');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function call(path,opt={}){const r=await fetch(path,{...opt,headers:{...(opt.headers||{}),Authorization:'Bearer '+secret}});const t=await r.text();let d;try{d=JSON.parse(t)}catch{d={raw:t}}return {status:r.status,d}}
async function show(){const {status,d}=await call('/api/admin');if(status===401){out.innerHTML='<p>The secret was not accepted.</p>';return}
if(status===404){out.innerHTML='<p>There is no admin page on this island: no secret of at least sixteen characters is set.</p>';return}
out.innerHTML='<h2>'+esc(d.island.clock)+' · day '+d.island.day+'</h2><p>'+esc(d.island.part)+' · '+esc(d.island.doing||'nothing in particular')+'</p>'+
'<p>Mind: '+esc(d.loop.standIn?'stand-in (no model)':'model '+d.models.mind)+' · paused: '+(d.island.paused?'yes':'no')+'</p>'+
'<p>Letterbox: '+d.gifts.waiting+' waiting · '+d.gifts.kept+' kept · '+d.gifts.total+' ever</p>'+
'<div class="row"><button id="p">Pause</button><button id="r" class="ghost">Resume</button><button id="a" class="ghost">Test alert</button></div>'+
'<h2>Make something happen</h2><p class="muted">One sentence, up to 200 characters. It is written into the diary and told to ${foxName()} as news.</p><input id="ev" maxlength="200"><p><button id="go">Make it happen</button></p>'+
'<h2>Latest gifts</h2><div id="gifts">Reading…</div>';
document.getElementById('p').onclick=async()=>{await call('/api/admin/pause',{method:'POST'});show()};
document.getElementById('r').onclick=async()=>{await call('/api/admin/resume',{method:'POST'});show()};
document.getElementById('a').onclick=async()=>{const {status}=await call('/api/admin/alert',{method:'POST'});alert(status===200?'The test line was taken.':status===409?'No address is set to send word to.':'The address would not take the line.')};
document.getElementById('go').onclick=async()=>{const text=document.getElementById('ev').value;const {status}=await call('/api/admin/event',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text})});alert(status===200?'It happened.':'It was not taken.');show()};
const {d:g}=await call('/api/admin/gifts');document.getElementById('gifts').innerHTML=g.gifts.length?g.gifts.map(x=>'<div class="card"><strong>'+esc(x.from||'no name')+'</strong> <span class="tag">'+esc(x.state)+'</span><br>'+esc(x.note||x.caption||'')+'<br><small>'+new Date(x.leftAt).toISOString()+'</small> '+(x.state==='waiting'||x.state==='kept'?'<button class="ghost" data-id="'+esc(x.id)+'">Remove</button>':'')+'</div>').join(''):'<p class="muted">Nothing has been left yet.</p>';
document.querySelectorAll('#gifts button[data-id]').forEach(b=>b.onclick=async()=>{const {status}=await call('/api/admin/gifts/remove',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:b.dataset.id})});alert(status===200?'It is gone.':status===409?'There was nothing to remove.':'No gift has that ID.');show()})}
document.getElementById('open').onclick=()=>{secret=document.getElementById('s').value;document.getElementById('s').value='';show()};
document.getElementById('lock').onclick=()=>{secret='';out.innerHTML='<p class="muted">Locked.</p>'};`,
  );
}

let judging = false;
async function pumpJudge() {
  const key = process.env.OPENAI_API_KEY;
  if (!key || judging) return;
  const list = store.waitingGifts();
  if (!list.length) return;
  const gift = list[0];
  judging = true;
  try {
    store.updateGift(gift.id, { state: "judging", tries: gift.tries + 1 });
    const pic = gift.kind === "picture" ? store.giftPicture(gift.id) : null;
    const outcome = await judgeGift({
      gift,
      picture: pic,
      foxName: foxName(),
      apiKey: key,
      model: process.env.JUDGE_MODEL || "gpt-4o-mini",
    });
    if (outcome.ok) {
      store.updateGift(gift.id, {
        state: outcome.state,
        caption: outcome.verdict.caption,
        shown: outcome.verdict.fit && !outcome.verdict.food && outcome.verdict.keep,
      });
      const who = fox() ?? w.animals.find((a) => a.dead === undefined);
      if (who) {
        const before = w.events.length;
        feedNote(w, who, outcome.line);
        for (let i = before; i < w.events.length; i++) voice.offer(w, w.events[i]);
      }
      store.save(w);
    } else {
      store.updateGift(gift.id, { state: outcome.retry ? "waiting" : "gone" });
    }
  } finally {
    judging = false;
  }
}

let anchor = performance.now();
server.listen(port, host, () =>
  console.log("ECOVARA · http://" + host + ":" + port),
);
setInterval(() => {
  const t = performance.now();
  if (t - anchor < 1000) return;
  anchor = t - anchor > 5000 ? t : anchor + 1000;
  const before = lastTickMs;
  lastTickMs = Date.now();
  const gap = lastTickMs - before;
  if (gap > 10 * 60 * 1000)
    void watchSay("the world loop stalled for " + Math.round(gap / 60000) + " minutes");
  const paused = pausedSince() > 0;
  const nowMs = Date.now();
  const castOn = !!w.seats?.some((s) => s.holder === "hosted");
  if (!paused && !castOn && wildMind.readyForFox(w, nowMs)) {
    w.aiFoxReadyUntil = w.time + 15;
  }
  const start = w.events.length;
  tick(w);
  releaseQuiet(w, nowMs);
  if (!paused) {
    if (castOn) {
      void hosted.pump(w, nowMs);
      if (wildMind.enabled() && !hosted.busy) {
        const skipIds = new Set(
          (w.seats ?? [])
            .filter((s) => s.holder === "hosted" || s.holder === "visitor")
            .map((s) => s.id),
        );
        void wildMind.pump(w, nowMs, { skipFox: true, skipIds });
      }
    } else if (wildMind.enabled()) {
      void wildMind.pump(w, nowMs);
    } else {
      for (let i = start; i < w.events.length; i++) voice.offer(w, w.events[i]);
      void voice.pump(w, nowMs);
    }
    if (w.time % 5 === 0) void pumpJudge();
    if (voice.failures >= 5) void watchSay("five turns in a row came back without a line");
  }
  if (w.time % 5 === 0) store.save(w);
  if (clients.size) {
    const message = "data: " + frame() + "\n\n";
    for (const c of clients) if (!c.writableNeedDrain) c.write(message);
  }
}, 100);
function shutdown() {
  store.save(w);
  store.db.close();
  process.exit();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

# ECOVARA

**Every entity lives independently.** A world that lives on its own — [ecovara.world](https://ecovara.world).

A local, real-time jungle for observing autonomous wildlife. The first release covers the forest. The future village and town are outside this build.

Live at [ecovara.world](https://ecovara.world). Source: [github.com/EcoVaraWorld/ecovara](https://github.com/EcoVaraWorld/ecovara) (MIT). Follow the world on [X](https://x.com/EcoVaraWorld). Self-hosting and deployment notes: [deploy/README.md](deploy/README.md).

## Token

**EcoVara** — ticker **$ECO**

Contract address:

```text
2mvndCpRJSCE9tQFjrnwQpnaFzm4TXKu1CrsDwgypump
```

## Run

This checkout uses Node 24 and npm. Install dependencies with `npm ci` on a new machine. Run `npm run build` and then `npm start`. Open [ECOVARA](http://127.0.0.1:8787). For development, `npm run dev` serves the viewer from source on the same port.

Keep one server running for a world. Closing all browsers leaves the forest running. Stop the server with Ctrl+C. The next launch resumes the last committed second. The initial clock uses Indian local time and the simulated year has 365 days.

## Observe

- Select an animal in the scene or the wildlife directory. Its portrait recenters the camera.
- Drag to orbit, scroll or pinch to zoom. Shift-drag, right-drag or use the arrow keys to explore freely. The aerial control lifts the camera above the canopy.
- Hover or focus a control for its name. Press Escape to dismiss a panel. Sound starts muted.
- The rings on the left carry five needs (Belly, Rest, Social, Curiosity, Comfort) plus mood and energy for the selected animal; hover for the value, click to open Vital signs. The Vital signs panel has a Mind section with the same seven meters, the mood and energy words, the current doing line and the place name.
- The pill under the clock shows the part of day and the moon. The World clock panel adds moon illumination, tide direction and height, whether the rock pools are uncovered, sleep countdown and links to the almanac, docs and gifts. When the fox is asleep a slip shows how long until it wakes.
- Use the diary to read the selected animal's history. A dropdown for archived animals appears after the first death. The family panel lists known parents, offspring and siblings.
- If the focal fox dies, the observer follows a surviving offspring, another close relative, or the next fox. With no living foxes, another animal becomes the temporary focus.

## Reading pages and API

- `/docs` — the guide (world, mind, weathers, places, API). `/almanac` — the nine places, seven landmarks, moon and tide read from the world. `/gifts` — the Post Office letterbox. `/admin` — the island watch page (needs `ADMIN_SECRET`).
- World headers: `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`. Pages get their own self-only CSP. `robots.txt` keeps crawlers out of `/admin`; `sitemap.xml` lists only public pages.
- Public reads (5 s cache): `/api/state`, `/api/status`, `/api/almanac`, `/api/gifts`, `/api/gallery` (empty until pictures are kept), `/api/archive`, `/api/diary?day=`, `/api/memories`, `/api/brain`, `/api/entities/:id(/diary|/memories|/family)`. `/api/events` is the live SSE stream. `/api/health` is `no-store`. `/api/gifts/mine` is per-visitor and `no-store`. Kept gift pictures at `/api/gifts/:id.jpg` are sandboxed and immutable; unknown ids and `/.well-known/post-office.json` answer 404.
- Writes are limited to 30 a minute per address and reads to 600; a hit answers `429` with `Retry-After: 60` and the text `Too many requests`.
- Gifts (`POST /api/gifts`): notes (140 chars) and JPEG pictures (1 MB, EXIF stripped), never food. Same-origin, Turnstile person check and an OpenAI judge decide fit/food/keep/caption. A visitor gets one gift and three tries a day; an address gets three gifts and nine tries. The door answers 503 `closed` until both `OPENAI_API_KEY` and `TURNSTILE_SECRET` (or a non-prod run with the judge) are set — the live world currently reports `open: false`.

## Looking after the island

Set `ADMIN_SECRET` (16+ characters) in the environment to open `/admin` and `/api/admin` behind `Authorization: Bearer <secret>`. Without it, or with a shorter secret, those routes answer 404/401. The admin API exposes status (`island`, `loop`, `money`, `models`, `watch`, `gifts`, `x`, `mail`), pause/resume, injecting a short world event (200 chars), listing and removing gifts, and an alert test. `ALERT_WEBHOOK_URL` posts `{ "text": "ECOVARA · …" }` when the loop stalls over ten minutes or five voice turns in a row come back empty (at most once per ten minutes).

## Local data

The server saves a versioned snapshot and the animal diary together to `data/ecovara.db` every five seconds and on normal termination. A world saved under the earlier name in `data/aranya.db` is adopted once on first boot and the original file is left in place. To back up a world, stop the server and copy the data directory. Keep enough free space for the accumulating diary. `JUNGLE_DB` selects a separate database. `JUNGLE_SEED` applies when a database is first created. Never run two servers against one database.

The app works offline after installation. Optional server-only keys in `.env` activate generated thoughts. See `.env.example`. Only a brief animal situation and retained memories are sent to the configured text provider. Generation can replace a local thought but cannot change any action. Attempts are spaced at least twelve seconds apart. Nemotron and Muse Ember are tried through OpenCode before Groq GPT-OSS. A 403 or 429 from OpenCode skips it for thirty minutes.

The same SQLite file holds the world snapshot, the diary, the gift table (with pictures as BLOBs, EXIF dropped on the way in), per-visitor try counts and a random world secret used to sign visitor cookies and hash addresses. Address marks never store the IP; they are HMAC-SHA-256 of the network and UTC day and are wiped as the day turns. The world state itself stays pure-clock and deterministic — wall-clock time only touches HTTP-level limits and marks.

## Verification

- `npm test` covers deterministic replay, persistence, survival, pathfinding, weather, model fallback, ten years of daily demographic decisions, the fox mind (needs, mood, places, refusals, sleeps, tide), gift text rules, visitor cookies and address marks, JPEG cleaning, and the gift/meta storage layer.
- `npm run test:day` simulates 86,400 full one-second steps in memory.
- `npm run test:browser` exercises the live local server with Playwright Chromium. Use `npx playwright install chromium` if the browser is missing. Screenshots go to the data directory. The browser test uses a software GPU and does not benchmark hardware.

## Design

The server owns time, navigation, animal decisions and all persistence. The browser receives read-only snapshots over server-sent events. It smooths movement, animates original procedural low-poly models and generates ambient audio. Insects are lightweight visual populations and forage resources. The individually tracked vertebrates have distinct records, needs, relationships and histories. This is a stylized ecosystem with simplified ecology.

Inspired by [Pino](https://pinos.world/) by [@3eyes_iii](https://x.com/3eyes_iii) and [Pikku](https://pikku.world/) by Hayden Bleasel. The environment, art and simulation are original to ECOVARA.

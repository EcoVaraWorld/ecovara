# ECOVARA

**Every entity lives independently.** A world that lives on its own — [ecovara.world](https://ecovara.world).

A live, real-time ecosystem and frontier village simulation — [ecovara.world](https://ecovara.world). The living jungle (26 wildlife species) and Timberedge Village at the eastern forest edge share one persistent world; the future town and inter-settlement economy remain planned ahead.

Live at [ecovara.world](https://ecovara.world). Source: [github.com/EcoVaraWorld/ecovara](https://github.com/EcoVaraWorld/ecovara) (MIT). Follow the world on [X](https://x.com/EcoVaraWorld). Self-hosting and deployment notes: [deploy/README.md](deploy/README.md).

## Token

**EcoVara** — ticker **$ECO**

Contract address:

```text
2mvndCpRJSCE9tQFjrnwQpnaFzm4TXKu1CrsDwgypump
```

## Run

This checkout uses Node 24 and npm. Install dependencies with `npm ci` on a new machine. Run `npm run build` and then `npm start`. Open [ECOVARA](http://127.0.0.1:8787). For development, `npm run dev` serves the viewer from source on the same port.

Keep one server running for a world. Closing all browsers leaves the ecosystem running. Stop the server with Ctrl+C and the next launch resumes from the last saved second. Each ECOVARA day spans 10 real minutes (5 minutes of daylight from 06:00–18:00 and 5 minutes of night from 18:00–06:00). Four seasons (*Summer*, *Rainy*, *Autumn*, *Winter*) rotate every 4 real hours (24 ECOVARA days per season, resetting to Day 1 when each season turns), forming a 96-day year.

## Observe

- Select any wild animal or Timberedge villager in the scene or directory. Its portrait recenters the camera; the right-side **Jungle / Village** controls and **Aerial view** move between the forest and Timberedge.
- Drag to orbit, scroll or pinch to zoom. Shift-drag, right-drag or use the arrow keys to explore freely.
- Hover or focus a control for its name. Press Escape to dismiss a panel. Sound starts muted.
- The rings on the left carry five needs (Belly, Rest, Social, Curiosity, Comfort) plus mood and energy for the selected creature or person; click to inspect Vital signs, Diary, Memories, Family, or Village details.
- The clock pill shows the current time, season day (`Day 1..24`), active season, weather, part of day, and moon phase. Opening **World clock** shows season countdowns, lunar illumination, tidal height, and rock-pool access.
- Edge Gardens crops and orchard fruits follow the seasons and grow faster in sunlit daytime hours, rain, and when farmers tend plots.
- If the focal fox dies, observation passes to a surviving offspring, relative, or another living fox.

## Reading pages and API

- `/docs` — the guide (world, mind, weathers, places, API). `/almanac` — the nine places, seven landmarks, moon and tide read from the world. `/gifts` — the Post Office letterbox. `/admin` — the island watch page (needs `ADMIN_SECRET`).
- World headers: `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`. Pages get their own self-only CSP. `robots.txt` keeps crawlers out of `/admin`; `sitemap.xml` lists only public pages.
- Public reads (5 s cache): `/api/state`, `/api/status`, `/api/almanac`, `/api/village`, `/api/gifts`, `/api/gallery` (empty until pictures are kept), `/api/archive`, `/api/diary?day=`, `/api/memories`, `/api/brain`, `/api/entities/:id(/diary|/memories|/family)`. `/api/events` is the live SSE stream. `/api/health` is `no-store`. `/api/gifts/mine` is per-visitor and `no-store`. Kept gift pictures at `/api/gifts/:id.jpg` are sandboxed and immutable; unknown ids and `/.well-known/post-office.json` answer 404.
- Visitor minds (`GET /api/agent`, `POST /api/agent/join`, `GET /api/agent/look`, `POST /api/agent/act`): external agents can join as a human or animal body, read live surroundings, speak, form bonds, and act within world rules.
- Writes are limited to 30 a minute per address and reads to 600; a hit answers `429` with `Retry-After: 60` and the text `Too many requests`.
- Gifts (`POST /api/gifts`): notes (140 chars) and JPEG pictures (1 MB, EXIF stripped), never food. Same-origin, Turnstile person check and an OpenAI judge decide fit/food/keep/caption. A visitor gets one gift and three tries a day; an address gets three gifts and nine tries. The door answers 503 `closed` until both `OPENAI_API_KEY` and `TURNSTILE_SECRET` (or a non-prod run with the judge) are set — the live world currently reports `open: false`.

## Looking after the island

Set `ADMIN_SECRET` (16+ characters) in the environment to open `/admin` and `/api/admin` behind `Authorization: Bearer <secret>`. Without it, or with a shorter secret, those routes answer 404/401. The admin API exposes status (`island`, `loop`, `money`, `models`, `watch`, `gifts`, `x`, `mail`), pause/resume, injecting a short world event (200 chars), listing and removing gifts, and an alert test. `ALERT_WEBHOOK_URL` posts `{ "text": "ECOVARA · …" }` when the loop stalls over ten minutes or five voice turns in a row come back empty (at most once per ten minutes).

## Local data

The server saves a versioned snapshot and the animal diary together to `data/ecovara.db` every five seconds and on normal termination. A world saved under the earlier name in `data/aranya.db` is adopted once on first boot and the original file is left in place. To back up a world, stop the server and copy the data directory. Keep enough free space for the accumulating diary. `JUNGLE_DB` selects a separate database. `JUNGLE_SEED` applies when a database is first created. Never run two servers against one database.

The app runs deterministically with or without external AI keys. Optional server-only keys in `.env` (see `.env.example`) power individual hosted minds for the core cast, failing over cleanly across healthy configured endpoints without storing credentials in the world DB. When external agents join via `/api/agent/*`, bearer tokens are hashed via SHA-256 and never sent to browsers.

The same SQLite file holds the world snapshot, the diary, the gift table (with pictures as BLOBs, EXIF dropped on the way in), per-visitor try counts and a random world secret used to sign visitor cookies and hash addresses. Address marks never store the IP; they are HMAC-SHA-256 of the network and UTC day and are wiped as the day turns. The world state itself stays pure-clock and deterministic — wall-clock time only touches HTTP-level limits and marks.

## Verification

- `npm test` covers deterministic replay, seated cast & visitor agent rules, failover, persistence, survival, pathfinding, weather, seasonal farming/shelter/building, multi-year demographics, fox mind rules, gift validation, visitor hashing, and storage.
- `npm run test:day` simulates an entire 24-day season (`14,400` full one-second ticks) across all 26 species.
- `npm run check:public` verifies no secrets, private local files, or banned binaries are staged for public release.
- `npm run test:browser` exercises the live local server with Playwright Chromium. Use `npx playwright install chromium` if the browser is missing. Screenshots go to the data directory. The browser test uses a software GPU and does not benchmark hardware.

## Design

The server owns time, navigation, animal decisions and all persistence. The browser receives read-only snapshots over server-sent events. It smooths movement, animates original procedural low-poly models and generates ambient audio. Insects are lightweight visual populations and forage resources. The individually tracked vertebrates have distinct records, needs, relationships and histories. This is a stylized ecosystem with simplified ecology.

Inspired by [Pino](https://pinos.world/) by [@3eyes_iii](https://x.com/3eyes_iii) and [Pikku](https://pikku.world/) by Hayden Bleasel. The environment, art and simulation are original to ECOVARA.

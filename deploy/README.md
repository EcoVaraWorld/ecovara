# Hosting ECOVARA live

> This README covers hosting ECOVARA from scratch: a plain VPS with Caddy + systemd, or one container behind an existing Traefik proxy. Production-only runbooks stay local and are not part of the public repository.

ECOVARA is one long-lived Node process: the world lives in memory, ticks once per second and saves to a single SQLite file. That shape decides the host — a small always-on server with a persistent disk. Serverless platforms (Vercel, Netlify, Cloudflare Workers, Lambda) cannot run it: no process loop, no local disk for SQLite, and SSE streams outlive their request limits.

## What you need

| need | why |
| --- | --- |
| `ecovara.world` DNS control | `A @` and `A www` → server IPv4 (plus `AAAA` if the VPS has IPv6) |
| VPS: 1 vCPU / 1 GB RAM / 10 GB SSD | Hetzner CX22, DigitalOcean Basic, any KVM provider |
| Ubuntu 24.04 + Node 24 | `node:sqlite` is built in; no native deps |
| Caddy 2 (`apt`) | automatic HTTPS + streaming-safe reverse proxy |
| systemd | supervision, restart on crash, clean save on SIGTERM |
| optional `OPENCODE_API_KEY` / `GROQ_API_KEY` | generated thoughts; without them everything still runs on local thoughts |

Bandwidth: every open viewer receives one snapshot per second — ~104 KB raw. 10 viewers ≈ 1 MB/s outbound ≈ 2.6 TB/month. A normal VPS allowance covers it; compressing `/api/events` (4.5× smaller) is the lever if you ever need it.

Files in this folder: `ecovara.service` (systemd), `Caddyfile` (TLS + proxy), `backup.mjs` (online SQLite snapshot), `Dockerfile` (Fly.io / Railway / any container host).

## 1. DNS

At the registrar for `ecovara.world`:

- `A @` → server IPv4
- `A www` → server IPv4 (Caddy redirects www → apex)
- `AAAA` → server IPv6 if present

## 2. Server packages

```sh
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs caddy ufw
node -v   # v24.x
```

## 3. Files on the server

```sh
sudo useradd -r -m -d /opt/ecovara -s /usr/sbin/nologin ecovara
sudo mkdir -p /opt/ecovara && sudo chown ecovara:ecovara /opt/ecovara
```

Get the code into `/opt/ecovara` either way:

- **git** — push the repo to a private remote, then `sudo -u ecovara git clone <url> /opt/ecovara`.
- **copy from this machine** — upload the folder without `node_modules`, `dist`, `data`, `.env`, `test-results` (scp/rsync), then `sudo chown -R ecovara:ecovara /opt/ecovara`.

Optional — keep the world you have been watching: copy `data/ecovara.db` into `/opt/ecovara/data/ecovara.db`. Without it the first boot creates a fresh world from `JUNGLE_SEED` (default `ecovara`). Stop the local server first, or make a clean copy.

```sh
sudo install -d -o ecovara -g ecovara /opt/ecovara/data /opt/ecovara/backups
# scp data/ecovara.db to the server, then:
sudo mv /tmp/ecovara.db /opt/ecovara/data/ecovara.db
sudo chown ecovara:ecovara /opt/ecovara/data/ecovara.db
```

## 4. Build

```sh
sudo -u ecovara bash -c 'cd /opt/ecovara && npm ci && npm run build'
```

`npm ci` keeps devDependencies on purpose — `tsx` runs the TypeScript server (`npm start` = `tsx server.ts --prod`).

## 5. Environment (optional)

```sh
sudo -u ecovara cp /opt/ecovara/.env.example /opt/ecovara/.env
sudo -u ecovara nano /opt/ecovara/.env   # fill keys if wanted
```

## 6. Service

```sh
sudo cp /opt/ecovara/deploy/ecovara.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now ecovara
journalctl -u ecovara -f     # expect: ECOVARA · http://127.0.0.1:8787
```

## 7. HTTPS proxy + firewall

```sh
sudo cp /opt/ecovara/deploy/Caddyfile /etc/caddy/Caddyfile
sudo systemctl reload caddy
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp
sudo ufw enable
```

Caddy fetches certificates on the first request once DNS resolves. Port 8787 never leaves loopback.

## 8. Verify

```sh
curl -sI https://ecovara.world/ | head -1                 # HTTP/2 200
curl -s https://ecovara.world/api/health                  # {"ok":true,"time":...}
curl -sN https://ecovara.world/api/events | head -c 180   # an SSE frame arrives
```

## 9. Backups

`VACUUM INTO` takes a consistent snapshot while the server is writing (WAL) — no stop needed. Every 30 minutes, keep 32:

```sh
sudo -u ecovara crontab -e
```

```
*/30 * * * * cd /opt/ecovara && /usr/bin/node deploy/backup.mjs >> backups/backup.log 2>&1
```

Copy `backups/` off the box too (scp/rclone) — the diary is the only irreplaceable file.

## 10. Updates

Replace the code (git pull or re-upload, same excludes), then:

```sh
sudo -u ecovara bash -c 'cd /opt/ecovara && npm ci && npm run build'
sudo systemctl restart ecovara
```

`SIGTERM` (systemd stop/restart) makes the server save the world and close the database cleanly.

## Rules the architecture sets

- One server per database, one instance per world. The world lives in process memory; a second process would fork the timeline. Never put a load balancer or auto-scaler in front that can spin up a second instance.
- Scale up, not out: bigger VPS if the 1 s tick or outbound bandwidth gets tight.
- Container/PaaS alternative: `deploy/Dockerfile` + a volume mounted at `/app/data` (`HOST=0.0.0.0` is baked in). Fly.io machine + volume or Railway with a volume both work; serverless does not.

## Docker + Traefik (host already running Coolify)

If the box already has Coolify's Traefik proxy on ports 80/443 (docker network `coolify`), skip Caddy and systemd — run ECOVARA as one container on that network; Traefik issues the certificate:

```sh
mkdir -p /opt/ecovara/data /opt/ecovara/backups
# copy the repo (no node_modules/dist/data/.env) to /opt/ecovara
cd /opt/ecovara
docker compose -f deploy/docker-compose.yml -p ecovara up -d --build
docker logs -f ecovara          # expect: ECOVARA · http://0.0.0.0:8787
```

Traefik labels in `deploy/docker-compose.yml` route `ecovara.world` to the container, redirect `www.ecovara.world` → apex, and redirect HTTP → HTTPS; TLS uses the proxy's `letsencrypt` resolver (HTTP-01), so it issues on the first HTTPS request after DNS resolves.

Verify before DNS (through Traefik, local):

```sh
curl -s -H 'Host: ecovara.world' http://127.0.0.1/api/health
curl -sI -H 'Host: ecovara.world' http://127.0.0.1/ | head -3   # 308 -> https
```

Backups every 30 minutes via host cron (`docker exec` runs `deploy/backup.mjs`, writing to the mounted `/opt/ecovara/backups`):

```
*/30 * * * * docker exec ecovara node deploy/backup.mjs >> /opt/ecovara/backups/backup.log 2>&1
```

Updates: re-copy the repo, then `docker compose -f deploy/docker-compose.yml -p ecovara up -d --build`. The container stops with SIGTERM, so the world saves cleanly.

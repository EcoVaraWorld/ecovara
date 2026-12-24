// language: JavaScript, file: scripts/deploy-live.mjs
// One-command update: tests -> build -> GitHub sync (with the public-release checklist) ->
// VPS deploy -> live health check. Host and SSH key path come from local-only deploy/LIVE.md,
// so this public script carries no server address or key material.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LIVE = join(ROOT, "deploy", "LIVE.md");
const DRY = process.argv.includes("--dry-run");

function die(msg) {
  console.error(`[deploy] FAIL ${msg}`);
  process.exit(1);
}

if (!existsSync(LIVE)) die("deploy/LIVE.md is missing — this orchestrator needs the local runbook");
const live = readFileSync(LIVE, "utf8");
const row = (re, label) => {
  const m = live.match(re);
  if (!m) die(`deploy/LIVE.md has no ${label} row`);
  return m[1].trim();
};
const host = row(/\|\s*IPv4\s*\|\s*`([^`]+)`/, "IPv4");
const keyPath = row(/\|\s*SSH key \(this machine\)\s*\|\s*`([^`]+)`/, "SSH key (this machine)");
if (!existsSync(keyPath)) die(`SSH key not found at ${keyPath}`);

const steps = [
  { name: "tests", cmd: "npm test" },
  { name: "build", cmd: "npm run build" },
  { name: "github sync", cmd: `"${process.execPath}" scripts/sync-github.mjs` },
];
if (DRY) {
  console.log(`[deploy] dry run — host=${host} key=${keyPath}`);
  for (const s of steps) console.log(`  would run ${s.name}: ${s.cmd}`);
  console.log("  would pack source, scp to /tmp, run docker compose up -d --build, verify /api/health");
  process.exit(0);
}

function sh(cmd) {
  const r = spawnSync(cmd, { cwd: ROOT, stdio: "inherit", shell: true });
  if (r.status !== 0) die(`${cmd} exited ${r.status}`);
}

for (const s of steps) {
  console.log(`\n[deploy] ${s.name}`);
  sh(s.cmd);
}

// Pack public source only; local runbook, internal prompt, logos, data and env stay behind.
const tgz = join(tmpdir(), "ecovara-src.tgz");
rmSync(tgz, { force: true });
const tar = process.platform === "win32" ? "tar.exe" : "tar";
const excludes = [
  "./node_modules", "./dist", "./data", "./backups", "./test-results", "./.env",
  "./.git", "./.github", "./PROJECT.md", "./deploy/LIVE.md", "./FENN.md", "./Posts for x", "./Pictures logos", "./*.log", "./*.tgz",
];
const pack = spawnSync(tar, ["-czf", tgz, ...excludes.flatMap((e) => ["--exclude", e]), "."], {
  cwd: ROOT,
  stdio: "inherit",
});
if (pack.status !== 0) die("tar pack failed");

console.log(`\n[deploy] uploading to ${host}`);
const scp = spawnSync(
  "scp",
  ["-i", keyPath, "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=accept-new", tgz, `root@${host}:/tmp/`],
  { stdio: "inherit" },
);
if (scp.status !== 0) die("scp failed");

const remote = [
  "mkdir -p /opt/ecovara/data /opt/ecovara/backups",
  "tar -xzf /tmp/ecovara-src.tgz -C /opt/ecovara",
  "rm -f /tmp/ecovara-src.tgz",
  "cd /opt/ecovara",
  "docker compose -f deploy/docker-compose.yml -p ecovara up -d --build",
].join(" && ");
console.log("[deploy] rebuilding and recreating container");
const ssh = spawnSync("ssh", ["-i", keyPath, "-o", "BatchMode=yes", `root@${host}`, remote], { stdio: "inherit" });
if (ssh.status !== 0) die(`ssh deploy exited ${ssh.status}`);
rmSync(tgz, { force: true });

console.log("\n[deploy] verifying live site");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ok = false;
let last = "";
for (let i = 0; i < 30; i++) {
  try {
    const res = await fetch("https://ecovara.world/api/health", { headers: { "User-Agent": "ecovara-deploy" } });
    const text = await res.text();
    last = `${res.status} ${text.slice(0, 120)}`;
    if (res.ok) {
      const body = JSON.parse(text);
      if (body.ok === true) {
        ok = true;
        break;
      }
    }
  } catch (e) {
    last = String(e?.message || e);
  }
  await sleep(2000);
}
if (!ok) die(`https://ecovara.world/api/health not healthy: ${last}`);
const home = await fetch("https://ecovara.world/", { headers: { "User-Agent": "ecovara-deploy" } });
if (home.status !== 200) die(`https://ecovara.world/ returned ${home.status}`);
console.log(`  PASS health ${last}`);
console.log(`  PASS home 200`);
console.log("DEPLOY PASS — GitHub and live site are in sync.");

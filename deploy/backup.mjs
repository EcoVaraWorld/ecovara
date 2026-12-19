// Online SQLite backup with rotation. Safe while the server is running (VACUUM INTO takes a
// consistent read snapshot and does not block the writer). Run from the app directory:
//   node deploy/backup.mjs
// Env: JUNGLE_DB (default data/ecovara.db), BACKUP_DIR (default backups), BACKUP_KEEP (default 32).
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readdirSync, rmSync, statSync } from "node:fs";

const db = process.env.JUNGLE_DB || "data/ecovara.db";
const dir = process.env.BACKUP_DIR || "backups";
const keep = Number(process.env.BACKUP_KEEP || 32);
mkdirSync(dir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const out = `${dir}/ecovara-${stamp}.db`;
const src = new DatabaseSync(db);
src.exec(`VACUUM INTO '${out}'`);
src.close();

// VACUUM INTO fails if the target exists, so the timestamped name is the collision guard.
const files = readdirSync(dir)
  .filter((f) => /^ecovara-.*\.db$/.test(f))
  .map((f) => ({ f, t: statSync(`${dir}/${f}`).mtimeMs }))
  .sort((a, b) => b.t - a.t);
for (const old of files.slice(keep)) rmSync(`${dir}/${old.f}`);

console.log(`${out} ${statSync(out).size} bytes · ${Math.min(files.length, keep)} kept`);

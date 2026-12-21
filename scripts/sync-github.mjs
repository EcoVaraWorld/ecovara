// language: JavaScript, file: scripts/sync-github.mjs
// Publish the public repo to GitHub under the EcoVaraWorld org.
// Flow: ensure repo exists (public) -> git add -A (respects .gitignore) -> pre-upload checklist
// -> commit -> push with the PAT read from local-only deploy/LIVE.md (or GH_PAT) -> post-upload
// API verification of visibility, tree policy, content scan and HEAD sha.
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  isBinaryName,
  loadLocalDenylist,
  pathIssues,
  runCheck,
  scanContent,
} from "./public-release-check.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ORG = process.env.GH_ORG || "EcoVaraWorld";
const REPO = process.env.GH_REPO || "ecovara";
const API = "https://api.github.com";
const API_HEADERS = {
  Accept: "application/vnd.github+json",
  "User-Agent": "ecovara-public-release",
  "X-GitHub-Api-Version": "2022-11-28",
};
const REPO_DESCRIPTION = "A world that lives on its own. Every entity lives independently.";
const REPO_HOMEPAGE = "https://ecovara.world";

const arg = (name, fallback = null) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] ?? fallback : fallback;
};
const message = arg("--message") || `Update ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`;

function die(msg) {
  console.error(`[sync] FAIL ${msg}`);
  process.exit(1);
}

function run(cmd, args, opts = {}) {
  return spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit", ...opts });
}

function git(args, opts = {}) {
  return spawnSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
}

function gitOut(args) {
  const r = git(args);
  return r.status === 0 ? r.stdout.trim() : null;
}

function readPat() {
  if (process.env.GH_PAT) return process.env.GH_PAT.trim();
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN.trim();
  const live = join(ROOT, "deploy", "LIVE.md");
  const denylist = loadLocalDenylist(ROOT);
  if (denylist.pat) return denylist.pat;
  die(`no GitHub PAT: set GH_PAT or keep the token in local-only ${live}`);
}

async function api(pat, method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...API_HEADERS,
      Authorization: `Bearer ${pat}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

function ensureGitRepo(pat) {
  if (git(["rev-parse", "--is-inside-work-tree"]).status !== 0) {
    console.log("[sync] initializing git repository on branch main");
    const init = run("git", ["init", "-b", "main"]);
    if (init.status !== 0) die("git init failed");
  }
  if (!gitOut(["config", "user.name"])) git(["config", "user.name", "EcoVara"]);
  if (!gitOut(["config", "user.email"])) git(["config", "user.email", "370930479+ecovara@users.noreply.github.com"]);
  const remoteUrl = `https://github.com/${ORG}/${REPO}.git`;
  const current = gitOut(["remote", "get-url", "origin"]);
  if (current === null) {
    if (git(["remote", "add", "origin", remoteUrl]).status !== 0) die("could not add origin remote");
  } else if (current !== remoteUrl) {
    if (git(["remote", "set-url", "origin", remoteUrl]).status !== 0) die("could not reset origin remote");
    console.log(`[sync] origin set to ${remoteUrl}`);
  }
  // Pat is never passed in argv; kept in env for fetch/push only.
  return remoteUrl;
}

async function ensureRemoteRepo(pat) {
  let meta = await api(pat, "GET", `/repos/${ORG}/${REPO}`);
  if (meta.status === 404) {
    console.log(`[sync] creating public repo ${ORG}/${REPO}`);
    const created = await api(pat, "POST", `/orgs/${ORG}/repos`, {
      name: REPO,
      description: REPO_DESCRIPTION,
      homepage: REPO_HOMEPAGE,
      private: false,
      has_issues: true,
      has_wiki: false,
      auto_init: false,
    });
    if (created.status !== 201) die(`repo create returned ${created.status}: ${JSON.stringify(created.data).slice(0, 300)}`);
    meta = { status: 200, data: created.data };
  }
  if (meta.status !== 200) die(`repo lookup returned ${meta.status}: ${JSON.stringify(meta.data).slice(0, 300)}`);
  if (meta.data.private !== false) die(`${ORG}/${REPO} exists but is private — refusing to publish into it`);
  return meta.data;
}

function pushWithPat(pat) {
  const b64 = Buffer.from(`x-access-token:${pat}`, "utf8").toString("base64");
  const env = {
    ...process.env,
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_COUNT: "2",
    GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${b64}`,
    GIT_CONFIG_KEY_1: "credential.helper",
    GIT_CONFIG_VALUE_1: "",
  };
  const r = run("git", ["push", "-u", "origin", "HEAD:main"], { env });
  if (r.status !== 0) die("git push failed (check PAT validity/scopes)");
}

async function fetchRemoteText(path) {
  const url = `https://raw.githubusercontent.com/${ORG}/${REPO}/main/${path
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": API_HEADERS["User-Agent"] } });
    if (res.ok) return await res.text();
    if (res.status !== 429 && res.status < 500) die(`raw fetch ${path} returned ${res.status}`);
    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
  }
  die(`raw fetch failed for ${path}`);
}

async function verifyRemote(pat, localHead) {
  const issues = [];
  const meta = await api(pat, "GET", `/repos/${ORG}/${REPO}`);
  if (meta.status !== 200) die(`post-check repo lookup returned ${meta.status}`);
  if (meta.data.private !== false) issues.push("repo is not public");
  if (meta.data.default_branch !== "main") issues.push(`default branch is ${meta.data.default_branch}, expected main`);

  const commit = await api(pat, "GET", `/repos/${ORG}/${REPO}/commits/main`);
  if (commit.status !== 200) die(`post-check commit lookup returned ${commit.status}`);
  if (commit.data.sha !== localHead) issues.push(`remote HEAD ${commit.data.sha} != local HEAD ${localHead}`);

  const tree = await api(pat, "GET", `/repos/${ORG}/${REPO}/git/trees/main?recursive=1`);
  if (tree.status !== 200) die(`post-check tree lookup returned ${tree.status}`);
  if (tree.data.truncated) issues.push("remote tree listing was truncated");
  const blobs = (tree.data.tree || []).filter((e) => e.type === "blob").map((e) => e.path).sort();

  const local = git(["ls-tree", "-r", "-z", "--name-only", "HEAD"], { encoding: "utf8" });
  const localFiles = local.stdout.split("\0").filter(Boolean).sort();
  if (blobs.length !== localFiles.length) issues.push(`remote has ${blobs.length} files, local HEAD has ${localFiles.length}`);
  const remoteSet = new Set(blobs);
  const localSet = new Set(localFiles);
  for (const f of localFiles) if (!remoteSet.has(f)) issues.push(`missing on remote: ${f}`);
  for (const f of blobs) if (!localSet.has(f)) issues.push(`unexpected on remote: ${f}`);
  for (const f of blobs) for (const p of pathIssues(f)) issues.push(`remote ${p}`);

  const denylist = loadLocalDenylist(ROOT);
  const textPaths = blobs.filter((p) => !isBinaryName(p));
  const scanIssues = [];
  const chunk = 6;
  for (let i = 0; i < textPaths.length; i += chunk) {
    const batch = textPaths.slice(i, i + chunk);
    const texts = await Promise.all(batch.map((p) => fetchRemoteText(p)));
    batch.forEach((p, j) => {
      for (const msg of scanContent(texts[j], denylist.terms)) scanIssues.push(`${p}: ${msg}`);
    });
  }
  for (const msg of scanIssues) issues.push(`remote content: ${msg}`);
  for (const mustBeGone of ["PROJECT.md", "deploy/LIVE.md", "FENN.md", ".env"]) {
    if (remoteSet.has(mustBeGone)) issues.push(`remote contains local-only file: ${mustBeGone}`);
  }

  console.log(`[post-upload] repo=https://github.com/${ORG}/${REPO} visibility=public branch=${meta.data.default_branch}`);
  console.log(`[post-upload] head=${localHead} files=${blobs.length} textScanned=${textPaths.length}`);
  if (issues.length) {
    for (const msg of issues.slice(0, 40)) console.log(`  FAIL ${msg}`);
    console.log(`POST-UPLOAD CHECK FAIL — ${issues.length} issue(s)`);
    process.exit(1);
  }
  console.log("  PASS remote is public and HEAD matches local");
  console.log(`  PASS remote tree policy (${blobs.length} files, no local-only paths)`);
  console.log(`  PASS remote content scan (${textPaths.length} text files, no secrets or local-only values)`);
  console.log("PUBLISH PASS — GitHub is in sync and clean.");
}

const pat = readPat();
await ensureRemoteRepo(pat);
const remoteUrl = ensureGitRepo(pat);

const staged = run("git", ["add", "-A"]);
if (staged.status !== 0) die("git add failed");

const check = run(process.execPath, [join(ROOT, "scripts", "public-release-check.mjs"), "--ref", "index"], {
  stdio: "inherit",
});
if (check.status !== 0) die("pre-upload checklist failed — nothing committed or pushed");

const hasHead = git(["rev-parse", "--verify", "HEAD"]).status === 0;
const hasDiff = git(["diff", "--cached", "--quiet"]).status !== 0;
if (!hasHead || hasDiff) {
  const commit = run("git", ["commit", "-m", message]);
  if (commit.status !== 0) die("git commit failed");
} else {
  console.log("[sync] no local changes to commit");
}

console.log(`[sync] pushing to ${remoteUrl} (branch main)`);
pushWithPat(pat);

const localHead = gitOut(["rev-parse", "HEAD"]);
if (!localHead) die("cannot read local HEAD after commit");
await verifyRemote(pat, localHead);

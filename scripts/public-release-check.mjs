// language: JavaScript, file: scripts/public-release-check.mjs
// Pre/post-upload gate for the public GitHub repo. Checks the git index (staged files) by
// default, or HEAD with --ref head (used by the pre-push hook). Never prints secret values.
// Exits 0 only when every checklist rule passes.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Anything matching these may never enter the public repository.
const FORBIDDEN_PATHS = [
  /^PROJECT\.md$/i,
  /^deploy\/LIVE\.md$/i,
  /^FENN\.md$/i,
  /^\.env$/i,
  /^\.env\.(?!example$).+/i,
  /^Posts for x\//i,
  /^(?:data|backups|dist|node_modules|test-results|\.git)\//i,
  /(^|\/)desktop\.ini$/i,
  /(^|\/)\.DS_Store$/,
  /\.(?:db|db-wal|db-shm|sqlite|sqlite3|log|tgz|tar|gz|zip|pem|key|p12|pfx)$/i,
  /(^|\/)(?:id_rsa|id_ed25519)(?:\.pub)?$/i,
];

const BINARY_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".mp3", ".wav", ".ogg",
  ".mp4", ".mov", ".webm",
  ".woff", ".woff2", ".ttf", ".otf", ".pdf", ".zip", ".gz", ".bz2", ".xz", ".db",
]);

// Generic secret shapes. Additive patterns only — no live values live in this file.
export const SECRET_PATTERNS = [
  { name: "GitHub personal access token (ghp_)", re: /ghp_[A-Za-z0-9]{20,}/g },
  { name: "GitHub fine-grained token", re: /github_pat_[A-Za-z0-9_]{20,}/g },
  { name: "API key (sk-/pk-)", re: /\b(?:sk|pk)-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}/g },
  { name: "AWS access key id", re: /AKIA[0-9A-Z]{16}/g },
  { name: "private key block", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: "SSH key material", re: /ssh-(?:ed25519|rsa|ecdsa) [A-Za-z0-9+/=]{20,}/g },
  { name: "Slack token", re: /xox[baprs]-[A-Za-z0-9-]{10,}/g },
  { name: "Groq API key (gsk_)", re: /\bgsk_[A-Za-z0-9]{20,}/g },
  { name: "OpenCode API key (oc_sk_)", re: /\boc_sk_[A-Za-z0-9_-]{20,}/g },
  { name: "Google API key", re: /AIza[0-9A-Za-z_-]{30,}/g },
  { name: "Vercel AI Gateway key (vck_)", re: /\bvck_[A-Za-z0-9_-]{20,}/g },
  {
    name: "hardcoded secret value",
    re: /(?:ADMIN_SECRET|OPENAI_API_KEY|TURNSTILE_SECRET|TURNSTILE_SITE_KEY|GROQ_API_KEY(?:_2|_KEYS)?|OPENCODE_API_KEY(?:_2|_KEYS)?|GEMINI_API_KEY|OPENROUTER_API_KEY|AI_GATEWAY_API_KEY|VERCEL_AI_GATEWAY_API_KEY|INFERWAY_API_KEY|MALIBU_API_KEY|MISTRAL_API_KEY|AI_API_KEY|ALERT_WEBHOOK_URL)\s*[:=]\s*["']?[A-Za-z0-9_\-+/=]{12,}/g,
  },
];

const REQUIRED_FILES = [
  "package.json",
  "package-lock.json",
  "server.ts",
  "storage.ts",
  "index.html",
  "README.md",
  "LICENSE",
  ".gitignore",
  ".env.example",
  "client/main.tsx",
  "world/sim.ts",
  "test/world.test.ts",
];

const REQUIRED_IGNORES = [
  "node_modules/",
  "dist/",
  ".env",
  "data/",
  "backups/",
  "test-results/",
  "deploy/LIVE.md",
  "FENN.md",
  "PROJECT.md",
];

export function isBinaryName(path) {
  return BINARY_EXT.has(extname(path).toLowerCase());
}

export function pathIssues(path) {
  const out = [];
  for (const re of FORBIDDEN_PATHS) if (re.test(path)) out.push(`forbidden path: ${path}`);
  return out;
}

/**
 * Values that are only allowed inside local-only files (deploy/LIVE.md). When LIVE.md exists,
 * its server IPs, SSH public key, PAT and local user path are added to the deny list so a
 * copy-paste of any of them into a tracked file fails the gate. Missing LIVE.md (e.g. in CI)
 * leaves only the generic rules active.
 */
export function loadLocalDenylist(root = ROOT) {
  const live = join(root, "deploy", "LIVE.md");
  const result = { terms: [], pat: null, hasLiveFile: existsSync(live) };
  if (!result.hasLiveFile) return result;
  const text = readFileSync(live, "utf8");
  const row = (label) => {
    const m = text.match(new RegExp("\\|\\s*" + label + "\\s*\\|\\s*`([^`]+)`", "i"));
    return m ? m[1].trim() : null;
  };
  const ipv4 = row("IPv4");
  const ipv6 = row("IPv6");
  const pat = text.match(/(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/);
  const pubkey = text.match(/ssh-(?:ed25519|rsa|ecdsa) [A-Za-z0-9+/=]{20,}/);
  const localPath = text.match(/[A-Za-z]:\\Users\\[^\\`|\s]+/);
  if (ipv4) result.terms.push(ipv4);
  if (ipv6) result.terms.push(ipv6);
  if (pat) {
    result.pat = pat[0];
    result.terms.push(pat[0]);
  }
  if (pubkey) result.terms.push(pubkey[0]);
  if (localPath) result.terms.push(localPath[0]);
  result.terms = [...new Set(result.terms)];
  return result;
}

/** Scan text for secret shapes and any local-only value. Returns issue labels, never values. */
export function scanContent(text, dynamicTerms = []) {
  const out = [];
  const lines = text.split(/\r?\n/);
  for (const { name, re } of SECRET_PATTERNS) {
    for (let i = 0; i < lines.length; i++) {
      re.lastIndex = 0;
      if (re.test(lines[i])) out.push(`${name} at line ${i + 1}`);
    }
  }
  for (const term of dynamicTerms) {
    if (!term) continue;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].includes(term)) out.push(`local-only value from deploy/LIVE.md at line ${i + 1}`);
    }
  }
  return out;
}

function git(args, opts = {}) {
  return spawnSync("git", args, {
    cwd: ROOT,
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
}

export function listLocalTree(ref) {
  const args =
    ref === "head"
      ? ["ls-tree", "-r", "-z", "--name-only", "HEAD"]
      : ["ls-files", "-z", "--cached"];
  const r = git(args, { encoding: "utf8" });
  if (r.status !== 0) return { ok: false, error: (r.stderr || r.stdout || "").trim(), files: [] };
  const files = r.stdout.split("\0").filter(Boolean).sort();
  return { ok: true, files, error: "" };
}

export function readLocalBlob(ref, path) {
  const spec = ref === "head" ? `HEAD:${path}` : `:${path}`;
  const r = git(["show", spec], { encoding: "buffer" });
  if (r.status !== 0) return null;
  return r.stdout;
}

export function runCheck({ ref = "index" } = {}) {
  const issues = [];
  const listed = listLocalTree(ref);
  if (!listed.ok) {
    return { ok: false, files: 0, textFiles: 0, issues: [`cannot list ${ref}: ${listed.error}`] };
  }
  const files = listed.files;
  if (!files.length) issues.push(`no files in ${ref} — nothing staged or committed`);
  const fileSet = new Set(files);

  const denylist = loadLocalDenylist(ROOT);

  let textFiles = 0;
  for (const path of files) {
    for (const p of pathIssues(path)) issues.push(p);
    if (isBinaryName(path)) continue;
    const buf = readLocalBlob(ref, path);
    if (!buf) {
      issues.push(`cannot read ${path} from ${ref}`);
      continue;
    }
    if (buf.subarray(0, 8192).includes(0)) continue; // unexpected binary, name policy already checked
    textFiles++;
    for (const msg of scanContent(buf.toString("utf8"), denylist.terms)) {
      issues.push(`${path}: ${msg}`);
    }
  }

  // .gitignore guard: the local-only files must stay ignored for future `git add -A`.
  const ignoreBuf = readLocalBlob(ref, ".gitignore");
  if (!ignoreBuf) {
    issues.push("missing .gitignore");
  } else {
    const lines = ignoreBuf.toString("utf8").split(/\r?\n/).map((l) => l.trim());
    for (const want of REQUIRED_IGNORES) {
      if (!lines.includes(want)) issues.push(`.gitignore missing required entry: ${want}`);
    }
  }

  for (const req of REQUIRED_FILES) {
    if (!fileSet.has(req)) issues.push(`required public file missing: ${req}`);
  }
  for (const forbid of ["PROJECT.md", "deploy/LIVE.md", "FENN.md", ".env"]) {
    if (fileSet.has(forbid)) issues.push(`local-only file is in the tree: ${forbid}`);
  }

  return { ok: issues.length === 0, files: files.length, textFiles, issues, denylist };
}

function main() {
  const idx = process.argv.indexOf("--ref");
  const ref = idx >= 0 ? process.argv[idx + 1] : "index";
  if (!["index", "head"].includes(ref)) {
    console.error(`[check] unknown --ref ${ref} (use index or head)`);
    process.exit(2);
  }
  const res = runCheck({ ref });
  console.log(`[check] ref=${ref} files=${res.files} text=${res.textFiles}`);
  if (!res.ok) {
    const shown = res.issues.slice(0, 40);
    for (const msg of shown) console.log(`  FAIL ${msg}`);
    if (res.issues.length > shown.length) console.log(`  ... ${res.issues.length - shown.length} more`);
    console.log(`CHECKLIST FAIL — ${res.issues.length} issue(s); do not publish.`);
    process.exit(1);
  }
  console.log("  PASS path policy (no local-only, secret-bearing or generated files)");
  console.log("  PASS content scan (tokens, keys, server IPs, local paths)");
  console.log("  PASS required public files + .gitignore guard");
  console.log("CHECKLIST PASS — safe to publish");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

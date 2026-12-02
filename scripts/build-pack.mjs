// The apps' game files ("pack"): the game as it was at the released commit — the `pack` branch, which only moves when
// the owner says a new version of the apps' files is ready — built and put in dist/pack/<id>/, with dist/pack.json
// listing every file (path, size, sha-256, type). The Android and Windows apps download these once (an unskippable
// "Downloading additional files" screen, src/lib/pack.ts), keep them on the device and run the game from them
// (public/sw.js answers /pack/… from the device). The website itself is always the newest build (dist/).
//
//   node scripts/build-pack.mjs            (deploy.sh runs it after the main build)
//   PACK_REF=<branch|commit> node …        (another commit; default origin/pack, else the local `pack` branch)
//
// Built in a worktree under .pack-work/ (sharing this checkout's node_modules) and kept in .pack-cache/<id>/, so a
// deploy only rebuilds it when the released commit changes.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" }).trim();
const tryGit = (...a) => { try { return git(...a); } catch { return ""; } };

tryGit("fetch", "-q", "origin", "pack");
// Released automatically (the owner's wish): whenever this checkout's commit differs from the released one, the pack
// branch moves to it — a fast-forward commit with HEAD's tree on top of the old pack (never a force push), pushed.
// PACK_AUTO=0 keeps the released files as they are.
if (process.env.PACK_AUTO !== "0" && !process.env.PACK_REF) {
  const base = tryGit("rev-parse", "--verify", "-q", "origin/pack");
  const headTree = git("rev-parse", "HEAD^{tree}");
  if (!base || git("rev-parse", "origin/pack^{tree}") !== headTree) {
    const msg = `Apps' files: ${git("log", "-1", "--format=%s", "HEAD")}`;
    const c = base ? git("commit-tree", headTree, "-p", "origin/pack", "-p", "HEAD", "-m", msg) : git("rev-parse", "HEAD");
    git("push", "-q", "origin", `${c}:refs/heads/pack`);
    tryGit("fetch", "-q", "origin", "pack");
    console.log(`build-pack: released ${c.slice(0, 12)} to the apps`);
  }
}
const ref = process.env.PACK_REF || (tryGit("rev-parse", "--verify", "-q", "origin/pack") ? "origin/pack" : tryGit("rev-parse", "--verify", "-q", "pack") ? "pack" : "");
if (!ref) { console.log("build-pack: no pack branch yet — the apps keep using the website."); process.exit(0); }
const sha = git("rev-parse", `${ref}^{commit}`), id = sha.slice(0, 12);

const cache = join(root, ".pack-cache", id);
if (!existsSync(join(cache, "index.html"))) {
  const work = join(root, ".pack-work", id);
  rmSync(work, { recursive: true, force: true });
  tryGit("worktree", "prune");
  git("worktree", "add", "--detach", "-f", work, sha);
  try {
    if (!existsSync(join(work, "node_modules"))) symlinkSync(join(root, "node_modules"), join(work, "node_modules"), "dir");
    for (const env of [".env", ".env.local", ".env.production", ".env.production.local"]) if (existsSync(join(root, env))) cpSync(join(root, env), join(work, env));
    rmSync(cache, { recursive: true, force: true });
    execFileSync("npx", ["vite", "build", "--outDir", cache, "--emptyOutDir"], { cwd: work, stdio: "inherit", env: { ...process.env, PACK_BUILD: id } });
  } finally {
    tryGit("worktree", "remove", "--force", work);
  }
}

// (Only the released files are kept: older builds' folders here go, the site serves only this one, and each device
// deletes the previous pack's files once the new one is in — src/lib/pack.ts.)
for (const dir of [".pack-cache", ".pack-work"]) if (existsSync(join(root, dir))) for (const name of readdirSync(join(root, dir))) if (name !== id) rmSync(join(root, dir, name), { recursive: true, force: true });

const out = join(root, "dist", "pack", id);
rmSync(join(root, "dist", "pack"), { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(cache, out, { recursive: true });
rmSync(join(out, "sw.js"), { force: true }); // (the service worker is always the website's own)

const TYPES = { html: "text/html", js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", wasm: "application/wasm", svg: "image/svg+xml", png: "image/png", webp: "image/webp", jpg: "image/jpeg", ico: "image/x-icon", webmanifest: "application/manifest+json", txt: "text/plain", woff2: "font/woff2" };
const files = [];
const walk = (dir) => { for (const name of readdirSync(dir)) { const p = join(dir, name); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
walk(out);
const list = files.map((p) => {
  const buf = readFileSync(p), path = relative(out, p).split("\\").join("/"), ext = path.split(".").pop().toLowerCase();
  return [path, buf.length, createHash("sha256").update(buf).digest("hex"), TYPES[ext] ?? "application/octet-stream"];
}).sort((a, b) => (a[0] === "index.html" ? 1 : b[0] === "index.html" ? -1 : a[0] < b[0] ? -1 : 1));
const total = list.reduce((s, f) => s + f[1], 0);
writeFileSync(join(root, "dist", "pack.json"), JSON.stringify({ id, commit: sha, total, files: list }));
console.log(`build-pack: ${id} (${ref}) — ${list.length} files, ${(total / 1048576).toFixed(1)} MB`);

#!/usr/bin/env node
// Checks StreetEZ before a release. Changes nothing in the project, sends nothing.
//   node .claude/skills/ship-version/scripts/preflight.mjs [--base origin/main] [--no-phone] [--shots DIR]
//   node .claude/skills/ship-version/scripts/preflight.mjs --texts     only the French / English texts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import http from "node:http";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, has = n => process.argv.includes(n);
const run = (c, a, o = {}) => spawnSync(c, a, { encoding: "utf8", maxBuffer: 1e9, ...o });
const ROOT = run("git", ["rev-parse", "--show-toplevel"]).stdout.trim(), BASE = arg("--base", "origin/main"), APP = "docs/index.html";
process.chdir(ROOT);
const lines = s => s.split("\n").filter(Boolean), results = [], junk = f => /__pycache__|\.pyc$/.test(f);
const say = (level, text) => { results.push(level); console.log(`${level.padEnd(5)} ${text}`); };
const scriptOf = html => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join("\n");

/* ---------- Texts ---------- */
function textsOf(js) {
  const m = /^const TXT = \{[\s\S]*?^\};/m.exec(js); if (!m) return null;
  return vm.runInNewContext(m[0].replace("const TXT =", "TXT =") + "TXT", { TXT: null });
}
function checkTexts(js) {
  const T = textsOf(js); if (!T) return say("FAIL", "texts: TXT not found in " + APP);
  const fr = Object.keys(T.fr), en = Object.keys(T.en), used = new Set([...js.matchAll(/\btr\("(\w+)"\s*[,)]/g)].map(m => m[1]));
  const bad = [...fr.filter(k => !(k in T.en)).map(k => `${k}: no English`), ...en.filter(k => !(k in T.fr)).map(k => `${k}: no French`),
    ...fr.filter(k => k in T.en && typeof T.fr[k] !== typeof T.en[k]).map(k => `${k}: not the same kind in both languages`),
    ...[...used].filter(k => !(k in T.fr)).map(k => `${k}: used by the app, written nowhere`)];
  const vous = fr.filter(k => /(^|[^\p{L}-])(vous|votre|vos)(?=[^\p{L}-]|$)/iu.test(String(T.fr[k])));
  say(bad.length ? "FAIL" : "OK", `texts: ${fr.length} French, ${en.length} English${bad.length ? "\n        " + bad.join("\n        ") : ""}`);
  if (vous.length) say("LOOK", "texts that say « vous »: " + vous.join(", "));
}

/* ---------- What changed ---------- */
function parts(js) { // top-level functions and constants of the app, by name
  const out = new Map(); let name = null;
  for (const l of js.split("\n")) { const m = /^(?:async )?(?:function|const|let) \[?\{?\s*([\w$]+)/.exec(l); if (m) name = m[1]; if (name) out.set(name, (out.get(name) || "") + l + "\n"); }
  return out;
}
function compare(a, b) { const o = { added: [], removed: [], changed: [] }; for (const k of b.keys()) if (!a.has(k)) o.added.push(k); else if (a.get(k) !== b.get(k)) o.changed.push(k); for (const k of a.keys()) if (!b.has(k)) o.removed.push(k); return o; }
function changed() {
  const files = lines(run("git", ["diff", "--name-status", "--no-renames", BASE]).stdout).map(l => l.split("\t"));
  for (const f of lines(run("git", ["ls-files", "--others", "--exclude-standard"]).stdout)) if (!junk(f)) files.push(["A", f]);
  const robot = files.filter(([, f]) => /^docs\/(data|ambiance)\//.test(f)), mine = files.filter(x => !robot.includes(x));
  console.log(`\nCHANGED since ${BASE}: ${mine.length} file(s)`);
  for (const [s, f] of mine) console.log(`  ${({ A: "new    ", D: "deleted", M: "changed" })[s] || s} ${f}`);
  if (mine.some(([, f]) => f === APP)) {
    const old = scriptOf(run("git", ["show", `${BASE}:${APP}`]).stdout), now = scriptOf(fs.readFileSync(APP, "utf8"));
    const p = compare(parts(old), parts(now)), a = textsOf(old), b = textsOf(now), flat = T => new Map(["fr", "en"].flatMap(l => Object.entries(T?.[l] || {}).map(([k, v]) => [`${l}.${k}`, String(v) + (typeof v === "object" ? JSON.stringify(v) : "")])));
    const t = compare(flat(a), flat(b)), P = parts(old), N = parts(now), one = s => s.trim().replace(/\s*\/\/.*$/, "");
    // one-line settings (a counter switched off, a radius, an hour) drown in a long list: show them old -> new
    const small = p.changed.filter(k => P.get(k).trim().split("\n").length < 4 && one(P.get(k).trim().split("\n")[0]).length < 110 && one(N.get(k).trim().split("\n")[0]).length < 110 && one(P.get(k).trim().split("\n")[0]) !== one(N.get(k).trim().split("\n")[0]) && /^(const|let) [A-Z]/.test(P.get(k)));
    if (small.length) { console.log("  SETTINGS changed, old -> new:"); for (const k of small) console.log(`    ${one(P.get(k).trim().split("\n")[0])}\n -> ${one(N.get(k).trim().split("\n")[0])}`); }
    for (const [what, o] of [["app code", p], ["app texts", t]]) for (const k of ["removed", "changed", "added"]) if (o[k].length) console.log(`  ${what}, ${k} (${o[k].length}): ${o[k].join(", ")}`);
  }
  console.log("\nCHECKS");
  if (robot.length) say("FAIL", `${robot.length} file(s) in docs/data or docs/ambiance differ from ${BASE}: the robot owns them, leave them out of the release`);
  const behind = +run("git", ["rev-list", "--count", `HEAD..${BASE}`]).stdout; if (behind) say("LOOK", `${BASE} has ${behind} commit(s) you don't have yet: take them in before publishing`);
  const keys = lines(run("git", ["diff", BASE]).stdout).filter(l => /^\+/.test(l) && /(sk-[a-z]+-[\w-]{16,}|gh[pousr]_\w{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY)/.test(l));
  say(keys.length ? "FAIL" : "OK", keys.length ? "a password or API key seems to be in the change" : "no API key in the change");
  const readme = fs.readFileSync("README.md", "utf8"), silent = mine.filter(([s, f]) => s === "A" && /^(collector|docs)\/.+\.(py|mjs|sh|json|html)$/.test(f) && !readme.includes(path.basename(f)) && !(f.startsWith("docs/") && readme.includes(path.dirname(f) + "/"))).map(x => x[1]);
  if (silent.length) say("LOOK", "new, but README.md never mentions: " + silent.join(", "));
  else say(mine.some(([, f]) => f.startsWith("docs/") || f.startsWith("collector/")) && !mine.some(([, f]) => f === "README.md") ? "LOOK" : "OK", mine.some(([, f]) => f === "README.md") ? "README.md updated" : "README.md not changed: fine only if nothing it describes has changed");
}

/* ---------- Code and data ---------- */
function code(js) {
  try { new vm.Script(js, { filename: APP }); say("OK", "app code can be read"); } catch (e) { say("FAIL", `app code is broken: ${e.message} ${(e.stack || "").split("\n")[0]}`); }
  const mjs = fs.readdirSync("collector").filter(f => f.endsWith(".mjs")).filter(f => run("node", ["--check", "collector/" + f]).status);
  const json = ["docs/extra", "docs/essai"].filter(d => fs.existsSync(d)).flatMap(d => fs.readdirSync(d).filter(f => f.endsWith(".json")).map(f => `${d}/${f}`)).filter(f => { try { JSON.parse(fs.readFileSync(f, "utf8")); } catch { return true; } });
  say(mjs.length || json.length ? "FAIL" : "OK", mjs.length || json.length ? "broken files: " + [...mjs, ...json].join(", ") : "robot scripts and lists can be read");
  // The France robot, offline, in a copy: it empties docs/data before writing
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "streetez-")); fs.cpSync("collector", tmp + "/collector", { recursive: true }); fs.cpSync("tests", tmp + "/tests", { recursive: true });
  const day = /"(\d{4}-\d\d-\d\d)"|(\d{4}-\d\d-\d\d)/.exec(fs.readFileSync("tests/sample_hours.csv", "utf8"))?.[0].replace(/"/g, "");
  const r = run("python3", ["-m", "collector.main", "--sample", "tests/sample_hours.csv", "--sample-hours", "tests/sample_hours.nt", "--today", day], { cwd: tmp, env: { ...process.env, ANTHROPIC_API_KEY: "" } });
  const last = lines(r.stdout || "").at(-1) || "", why = lines(r.stderr || "").at(-1);
  if (r.status && /No module named 'requests'/.test(why)) say("LOOK", "France robot not tested: run `pip install -r requirements.txt`"); else say(r.status || /^0 /.test(last) ? "FAIL" : "OK", `France robot on sample data: ${r.status ? why : last}`);
  fs.rmSync(tmp, { recursive: true, force: true });
}

/* ---------- On a phone ---------- */
async function phone() {
  let pw; try { pw = createRequire(import.meta.url)("playwright"); } catch { return say("LOOK", "phone check skipped: Playwright is not installed here. Open the app on a phone before publishing"); }
  const dir = path.resolve(arg("--shots", path.join(os.tmpdir(), "streetez-shots"))); fs.mkdirSync(dir, { recursive: true });
  const type = { html: "text/html", json: "application/json", woff2: "font/woff2", jpg: "image/jpeg" };
  const srv = http.createServer((q, s) => { const f = path.join(ROOT, "docs", decodeURIComponent(q.url.split("?")[0]).replace(/\/$/, "/index.html")); if (!f.startsWith(path.join(ROOT, "docs")) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { "content-type": type[f.split(".").pop()] || "text/plain" }); fs.createReadStream(f).pipe(s); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r)); const url = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await pw.chromium.launch();
  await Promise.all(["fr", "en"].map(async lang => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: lang === "fr" ? "fr-FR" : "en-GB", timezoneId: "Europe/Paris" });
    await ctx.route(u => !u.href.startsWith(url), r => r.abort()); // nothing leaves this computer
    const page = await ctx.newPage(), errors = []; page.on("pageerror", e => errors.push(e.message));
    const look = async name => {
      await page.waitForTimeout(900); await page.screenshot({ path: path.join(dir, `${lang}-${name}.png`) });
      const o = await page.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, odd: (document.body.innerText.match(/.{0,30}\b(undefined|NaN|\[object \w+\])\b.{0,30}/g) || []).slice(0, 3) }));
      if (o.wide > 1) errors.push(`${name}: ${o.wide}px too wide`); if (o.odd.length) errors.push(`${name}: odd text "${o.odd.join('", "')}"`);
    };
    const tap = async sel => { const el = page.locator(sel).first(); if (!await el.count()) return false; await el.click({ timeout: 4000, force: true }).catch(() => {}); return true; };
    await page.goto(url + "?v=check"); await look("1-first-visit");
    await page.evaluate(l => { localStorage.place = JSON.stringify({ name: "Dieppe", lat: 49.9229, lon: 1.0775, cc: "FR" }); localStorage.radius = "30"; localStorage.prefs = JSON.stringify({ night: "often", with: "friends", likes: ["musique"], lv: 2 }); localStorage.lang = JSON.stringify(l); }, lang);
    await page.reload(); await page.waitForTimeout(2500); await look("2-home");
    const seen = [], tabs = (await page.$$eval("#nav [data-nav]", a => a.map(x => x.dataset.nav))).filter(t => t !== "home");
    for (const t of tabs) if (await tap(`#nav [data-nav="${t}"]`)) { await look("3-" + t); seen.push(t); }
    if (await tap('[data-tab="town"]') || (await tap('#nav [data-nav="home"]') && await page.waitForTimeout(600), await tap('[data-tab="town"]'))) await look("4-town");
    if (await tap("[data-detail]")) { await look("5-event"); seen.push("event page"); }
    say(errors.length ? "FAIL" : "OK", `phone, ${lang}: first visit, home, ${seen.join(", ")}${errors.length ? "\n        " + [...new Set(errors)].join("\n        ") : ""}`);
    await ctx.close();
  }));
  await browser.close(); srv.close(); console.log(`      screenshots to look at: ${dir}`);
}

const js = scriptOf(fs.readFileSync(APP, "utf8"));
if (has("--texts")) checkTexts(js); else { changed(); code(js); checkTexts(js); if (!has("--no-phone")) await phone(); }
console.log(`\n${results.includes("FAIL") ? "NOT READY: fix every FAIL first" : results.includes("LOOK") ? "READY, after you read every LOOK" : "READY"}`);
process.exit(results.includes("FAIL") ? 1 : 0);

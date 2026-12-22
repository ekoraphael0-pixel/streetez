// Images officielles des événements.
// Quand une source ne fournit pas de photo, on ouvre la page officielle de
// l'événement et on lit l'image que l'organisateur y déclare (JSON-LD "Event",
// og:image, twitter:image). L'image n'est pas copiée : l'app l'affiche depuis
// le site d'origine, avec son nom.
//   node collector/images.mjs --apply      applique les images déjà connues
//   node collector/images.mjs              en cherche de nouvelles, puis applique
// IMAGE_MINUTES : durée maximale de la recherche (45 par défaut)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DATA = process.env.DATA_DIR || path.join(ROOT, "docs", "data");
const V = 2; // à augmenter quand findImage change
const CACHE = path.join(DATA, "images", "cache.json");
const MAX_USES = 12, MINUTES = +(process.env.IMAGE_MINUTES || 45), HOSTS = 24, DAY = 864e5, DAYS_AHEAD = 30;
const UA = "StreetEZ/1.0 (+https://github.com/ekoraphael0-pixel/streetez)";
const wait = ms => new Promise(r => setTimeout(r, ms));
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const today = () => new Date().toISOString().slice(0, 10);

/* ---------- Quelles pages ouvrir ---------- */
const BLOCKED = /(^|\.)(facebook|instagram|twitter|x|tiktok|linkedin|youtube|google|goo|bit|forms|whatsapp)\.(com|gl|ly|be|gle|fr)$/i;
export function pageOf(url) {
  let u; try { u = new URL(url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || BLOCKED.test(u.hostname) || !u.hostname.includes(".") || /^[\d.]+$/.test(u.hostname) || u.port) return null;
  if (/\.(pdf|jpe?g|png|webp|docx?|xlsx?|zip|ics)$/i.test(u.pathname)) return null;
  // page d'accueil d'un lieu : sa photo n'est pas celle de l'événement
  if (/^\/?(index\.\w+|home|accueil|[a-z]{2}([-_][a-z]{2})?)?\/?$/i.test(u.pathname) && !u.search) return null;
  u.hash = ""; return u;
}

/* ---------- robots.txt ---------- */
export function parseRobots(txt) {
  const groups = []; let g = null, open = false;
  for (const raw of txt.split(/\r\n?|\n/)) {
    const m = /^\s*([\w-]+)\s*:\s*(.*?)\s*(#.*)?$/.exec(raw); if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2];
    if (k === "user-agent") { if (!open) { g = { agents: [], rules: [], delay: 0 }; groups.push(g); open = true; } g.agents.push(v.toLowerCase()); continue; }
    if (!g) continue; open = false;
    if (k === "crawl-delay") g.delay = +v || 0;
    else if ((k === "disallow" || k === "allow") && v) g.rules.push({ ok: k === "allow", len: v.length, rx: new RegExp("^" + v.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")) });
  }
  const mine = groups.filter(g => g.agents.some(a => a.includes("streetez"))), use = mine.length ? mine : groups.filter(g => g.agents.includes("*"));
  const rules = use.flatMap(g => g.rules), delay = Math.max(0, ...use.map(g => g.delay));
  return { delay, allowed: p => { const hit = rules.filter(r => r.rx.test(p)).sort((a, b) => b.len - a.len || b.ok - a.ok)[0]; return hit ? hit.ok : true; } };
}

/* ---------- Trouver l'image dans la page ---------- */
const GENERIC = /(logo|escudo|favicon|placeholder|sprite|avatar|blank|spacer|no[-_]?(image|photo|picture)|default|fallback|\/marca\/|share[-_]?(image|img)|og-?image|cover_image|header\.|\/themes?\/|social[-_]?(share|image)|\.svg|\.ico)/i;
const unesc = s => s.replace(/&amp;/g, "&").replace(/&#0?38;/g, "&").replace(/&#x2F;/gi, "/").replace(/&quot;/g, '"').trim();
const attr = (tag, n) => { const m = new RegExp(`\\s${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i").exec(tag); return m ? unesc(m[1] ?? m[2] ?? m[3]) : ""; };
function fromJsonLd(html) {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1].trim()); } catch { continue; }
    const stack = [j];
    while (stack.length) {
      const o = stack.pop(); if (!o || typeof o !== "object") continue;
      if ([].concat(o["@type"] || []).some(t => /Event$|Festival$/.test(t)) && o.image) {
        const im = [].concat(o.image)[0], u = typeof im === "string" ? im : im?.url || im?.contentUrl; if (typeof u === "string") return u;
      }
      stack.push(...Object.values(o).filter(v => v && typeof v === "object"));
    }
  }
  return "";
}
export function findImage(html, base) {
  const metas = {};
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) { const k = (attr(tag, "property") || attr(tag, "name")).toLowerCase(); if (k && !metas[k]) metas[k] = attr(tag, "content"); }
  const own = /(^|\.)guia\.barcelona\.cat$/.test(base.hostname) ? /https?:\/\/estatics-nasia[^"'\s)]+/.exec(html)?.[0] : ""; // le guide de Barcelone ne déclare pas d'og:image
  const link = [...html.matchAll(/<link\b[^>]*>/gi)].map(m => m[0]).find(t => /image_src/i.test(attr(t, "rel")));
  for (const c of [fromJsonLd(html), own, metas["og:image:secure_url"], metas["og:image"], metas["og:image:url"], metas["twitter:image"], metas["twitter:image:src"], link && attr(link, "href")]) {
    if (!c || c.startsWith("data:")) continue;
    let u; try { u = new URL(c, base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || generic(u.pathname) || u.pathname.length < 5) continue;
    return u.href;
  }
  return null;
}

// "/sites/default/files/" est le dossier normal des photos sur tous les sites Drupal : ce "default" n'a rien de générique
const generic = p => GENERIC.test(p.replace(/\/sites\/default\//g, "/"));

/* ---------- Réseau ---------- */
const request = (u, o = {}) => fetch(u, { redirect: "follow", signal: AbortSignal.timeout(20000), headers: { "user-agent": UA, accept: o.accept || "text/html,*/*;q=0.5" }, ...o });
async function readHead(r, max = 900000) { // inutile de télécharger des pages énormes
  const rd = r.body.getReader(), dec = new TextDecoder(); let s = "";
  while (s.length < max) { const { done, value } = await rd.read(); if (done) break; s += dec.decode(value, { stream: true }); }
  rd.cancel().catch(() => {}); return s;
}
async function usable(img) { // l'image existe, et son site accepte qu'elle s'affiche ailleurs
  try {
    const r = await request(img, { method: "HEAD", accept: "image/*" });
    if (r.status === 404 || r.status === 410) return false;
    if (!r.ok) return true;
    const t = r.headers.get("content-type") || "", n = +r.headers.get("content-length") || 0;
    return !(t && !/^image\/|octet-stream/.test(t)) && !(n && n < 4000) && !/same-(origin|site)/.test(r.headers.get("cross-origin-resource-policy") || "");
  } catch { return false; }
}
async function look(u) {
  const r = await request(u.href);
  if (!r.ok) throw new Error("HTTP " + r.status);
  if (!/html/.test(r.headers.get("content-type") || "html")) return null;
  const end = new URL(r.url || u.href); if (!pageOf(end.href)) return null; // renvoyé vers l'accueil : l'événement n'a plus de page
  const img = findImage(await readHead(r), end);
  return img && await usable(img) ? img : null;
}

/* ---------- Recherche, site par site ---------- */
function eventFiles() {
  return ["tiles", "world"].flatMap(d => { try { return fs.readdirSync(path.join(DATA, d)).filter(f => /^-?\d.*\.json$/.test(f)).map(f => path.join(DATA, d, f)); } catch { return []; } });
}
const nextDay = e => (e.periods || []).reduce((m, p) => { const d = p.end_date < today() ? "9" : p.start_date < today() ? today() : p.start_date; return d < m ? d : m; }, "9");
export async function search(events, cache, minutes = MINUTES) {
  const stop = Date.now() + minutes * 60000, last = new Date(Date.now() + DAYS_AHEAD * DAY).toISOString().slice(0, 10), hosts = new Map(), done = new Set();
  // Les événements les plus proches d'abord ; les expositions de longue durée et les cours après
  const list = events.filter(e => !e.image && e.url).map(e => ({ e, k: nextDay(e) })).filter(x => x.k <= last)
    .sort((a, b) => (a.e.long_running - b.e.long_running) || a.k.localeCompare(b.k));
  for (const { e } of list) {
    const u = pageOf(e.url); if (!u || done.has(u.href)) continue; done.add(u.href);
    let c = cache[u.href]; if (c && !c.i && !c.e && c.v !== V && u.host !== "guia.barcelona.cat") c = null; // règles améliorées depuis : on regarde de nouveau
    const age = c ? (Date.now() - Date.parse(c.t)) / DAY : 1e9;
    if (c && (c.i || age < (c.e ? 2 : 7))) continue;
    if (!hosts.has(u.host)) hosts.set(u.host, []); hosts.get(u.host).push(u);
  }
  const queue = [...hosts.values()].sort((a, b) => b.length - a.length), stats = { pages: 0, found: 0, errors: 0, refused: 0, total: queue.reduce((a, q) => a + q.length, 0) };
  const site = async urls => {
    let robots = { delay: 0, allowed: () => true };
    try { const r = await request(urls[0].origin + "/robots.txt"); if (r.ok) robots = parseRobots((await r.text()).slice(0, 200000)); else if (r.status >= 500) throw new Error(); }
    catch { for (const u of urls) cache[u.href] = { i: null, t: today(), e: 1 }; stats.errors += urls.length; return; }
    const pause = Math.min(Math.max(robots.delay, 1.2), 60) * 1000; let bad = 0;
    for (const u of urls) {
      if (!robots.allowed(u.pathname + u.search)) { cache[u.href] = { i: null, t: today(), v: V }; stats.refused++; continue; }
      await wait(pause); if (Date.now() > stop) return;
      try { const i = await look(u); cache[u.href] = { i, t: today(), v: V }; stats.pages++; if (i) stats.found++; bad = 0; }
      catch { cache[u.href] = { i: null, t: today(), e: 1 }; stats.errors++; if (++bad >= 5) return; } // le site ne répond pas ou refuse : on le laisse tranquille
    }
  };
  await Promise.all(Array.from({ length: HOSTS }, async () => { while (queue.length && Date.now() < stop) await site(queue.shift()); }));
  return stats;
}

/* ---------- Application aux fichiers de l'app ---------- */
export function apply(events, cache) {
  const uses = new Map(), key = e => pageOf(e.url)?.href;
  for (const e of events) { const i = !e.image && e.url && cache[key(e)]?.i; if (i) { if (!uses.has(i)) uses.set(i, new Set()); uses.get(i).add(e.title.toLowerCase().replace(/[^\p{L}]+/gu, " ").trim()); } }
  let n = 0, generics = 0;
  for (const e of events) {
    const i = !e.image && e.url && cache[key(e)]?.i; if (!i) continue;
    if (uses.get(i).size > MAX_USES) { generics++; continue; } // la même image pour trop d'événements différents : visuel générique du site
    e.image = i; e.credit = new URL(e.url).hostname.replace(/^www\./, ""); e.found = 1; n++;
  }
  return { n, generic: generics };
}

async function main() {
  const files = eventFiles().map(f => ({ f, a: readJSON(f, []) })), events = files.flatMap(x => x.a), cache = readJSON(CACHE, {});
  for (const e of events) if (e.found) { delete e.image; delete e.credit; delete e.found; }
  if (!process.argv.includes("--apply")) {
    const s = await search(events, cache);
    console.log(`Images : ${s.total} pages à voir, ${s.pages} lues, ${s.found} images trouvées, ${s.refused} interdites par robots.txt, ${s.errors} en erreur`);
    const live = new Set(events.map(e => e.url && pageOf(e.url)?.href)); // on oublie les pages d'événements passés
    for (const k of Object.keys(cache)) if (!live.has(k) && Date.now() - Date.parse(cache[k].t) > 30 * DAY) delete cache[k];
    fs.mkdirSync(path.dirname(CACHE), { recursive: true }); fs.writeFileSync(CACHE, JSON.stringify(cache, Object.keys(cache).sort().concat("i", "t", "e", "v")));
  }
  const { n, generic } = apply(events, cache);
  for (const { f, a } of files) fs.writeFileSync(f, JSON.stringify(a));
  console.log(`Images : ${events.filter(e => e.image).length} événements illustrés sur ${events.length}, dont ${n} par leur page officielle ; ${generic} visuels génériques écartés`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { await main(); process.exit(0); }

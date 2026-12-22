// Collecteur mondial StreetEZ : agendas officiels en open data, sans clé.
// Chaque source est indépendante : si l'une tombe en panne, on garde ses
// événements de la veille et les autres continuent.
//   node collector/world.mjs            collecte réelle
//   node collector/world.mjs koeln nyc  seulement certaines sources
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DAYS_AHEAD = 30, D = 864e5, TILE = 0.25;
const day = ms => new Date(ms).toISOString().slice(0, 10);
export const FROM = day(Date.now() - D), LAST = day(Date.now() + DAYS_AHEAD * D);
const addD = (s, n) => day(Date.parse(s + "T12:00:00Z") + n * D);
const valid = s => /^\d{4}-\d\d-\d\d$/.test(s || "") && !isNaN(Date.parse(s));
const p2 = n => String(n).padStart(2, "0");
const fold = s => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/* ---------- Texte ---------- */
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…",
  eacute: "é", aacute: "á", iacute: "í", oacute: "ó", uacute: "ú", ntilde: "ñ", auml: "ä", ouml: "ö", uuml: "ü", szlig: "ß" };
const strip = (s, n) => {
  s = String(s ?? "").replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&#(\d+);/g, (_, c) => String.fromCodePoint(+c)).replace(/&#x([0-9a-f]+);/gi, (_, c) => String.fromCodePoint(parseInt(c, 16)))
    .replace(/&(\w+);/g, (m, k) => ENT[k] ?? " ").replace(/\s+/g, " ").trim();
  return n && s.length > n ? s.slice(0, n).replace(/\s\S*$/, "") + "…" : s;
};
const para = (s, n = 1500) => { // comme strip, mais en gardant les paragraphes
  s = String(s ?? "").replace(/\r/g, "").replace(/<br\s*\/?>|<\/(p|li|div|h\d)>/gi, "\n").split("\n").map(l => strip(l)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return s.length > n ? s.slice(0, n).replace(/\s\S*$/, "") + "…" : s;
};
const http = u => {
  u = String(u || "").trim(); if (u.startsWith("//")) u = "https:" + u;
  return /^https?:\/\//.test(u) ? u.replace(/^http:\/\/(www\.madrid\.es|www\.nycgovparks\.org|www\.stadt-koeln\.de)/, "https://$1") : "";
};
const isFree = s => /\b(free|gratis|gratuit\w*|kostenlos|kostenfrei|entrada lliure|ilmainen)\b|免費|免费/.test(fold(strip(s)));

/* ---------- Catégories (en, fr, es, ca, de, it, fi, sv) ---------- */
const RULES = [
  ["Festival", /\b(festiv\w*|fetes?|festes?|fiestas?|fest|carnival|carnaval|parades?|cabalgatas?|procession)\b/],
  ["Spectacle", /\b(theat\w*|teat\w*|\w*theater|stage|stages|buhne\w*|dans\w*|danz\w*|dance\w*|tanz\w*|ballet\w*|circus|circo|circ|zirkus\w*|magi[ac]\w*|comedy|stand-?up|operas?|oper|musicals?|puppet\w*|titeres|marionet\w*|espectac\w*|spectacles?|contes?|spettacol\w*|cuentacuentos|bertso\w*|performance\w*|show|shows|nutcracker|cabaret)\b/],
  ["Concert", /\b(concert\w*|concierto\w*|konsert\w*|konzert\w*|musi[ckq]\w*|muusi\w*|musiik\w*|jazz\w*|blues|rock|orchest\w*|orquest\w*|choir\w*|coral|coro|chor|gospel|flamenco|dj|recital\w*|bands?|sing\w*|carols?|\w*konzert|symphon\w*|sinfon\w*|philharm\w*)\b/],
  ["Marché", /\b(market\w*|mercat\w*|mercad\w*|markt\w*|marknad\w*|\w*markt|\w*marknad|\w*markkina\w*|brocantes?|marches?|fairs?|ferias?|fira|fires|mess[ae])\b/],
  ["Expo", /\b(exhib\w*|exposi\w*|mostr[ae]|ausstellung\w*|utstallning\w*|nayttely\w*|museum\w*|museo\w*|museu|galler\w*|arts?|arte|kunst\w*)\b/],
  ["Cinéma", /\b(films?|cine\w*|movies?|kino\w*|elokuv\w*|screening\w*)\b/],
  ["Atelier", /\b(ateliers?|workshops?|\w*workshop|taller\w*|cursos?|curs|courses?|class|classes|laborator\w*|kurs\w*|verkstad|tyopaja\w*|crafts?|craft\w*|training|formacion|clases?|lessons?|basteln|knit\w*|education)\b/],
  ["Sport", /\b(sports?|deport\w*|esport\w*|sport\w*|fitness|yoga|pilates|run|running|marathon|football|futbol|soccer|basket\w*|swim\w*|skat\w*|golf|tennis|liikunt\w*|recreation|gym\w*|hockey|zumba|tai chi)\b/],
  ["Visite", /\b(tours?|guided|visit\w*|itinerar\w*|excursion\w*|rutes?|rundgang\w*|\w*fuhrung\w*|walks?|walking|balades?|hikes?|nature|opast\w*|guidad\w*|guiad\w*|birding|explor\w*)\b/],
  ["Conférence", /\b(conferen\w*|talks?|lectures?|vortrag\w*|charlas?|xerrad\w*|coloquio\w*|debat\w*|seminar\w*|books?|story\w*|read\w*|lectur\w*|literat\w*|literary|librar\w*|libros?|llibres?|lesung\w*|luent\w*|encuentro\w*|satu\w*)\b/],
  ["Soirée", /\b(party|parties|clubs?|nightlife|nightclub|silvester\w*|new years? eve)\b/],
];
export function classify(...sources) {
  for (const s of sources) {
    const t = fold(strip(s)); if (!t) continue;
    let best = null;
    for (const [c, rx] of RULES) { const i = t.search(rx); if (i >= 0 && (!best || i < best.i)) best = { i, c }; }
    if (best) return best.c;
  }
  return "Autre";
}
const FAMILY = /\b(child\w*|kids?|famil\w*|perhe\w*|nin[oa]s?|infan\w*|nens|enfants?|kinder\w*|lapsi\w*|laste\w*|lapset|barn\w*|bambin\w*|youth|toddler\w*|bab(y|ies))\b/;

/* ---------- Horaires écrits en toutes lettres ----------
   "18:30", "22.45 h", "de 10 a 21 h", "15 bis 16:30 Uhr", "10:45 a.m. - 1:15 p.m."
   En cas de doute (plusieurs jours, plusieurs horaires), on ne renvoie rien :
   mieux vaut "horaire non précisé" qu'une heure fausse. */
const WEEKDAYS = /\b(lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|dilluns|dimarts|dimecres|dijous|divendres|dissabtes?|diumenges?|mon|tue|wed|thu|fri|sat|sun|(mon|tues|wednes|thurs|fri|satur|sun)days?|montags?|dienstags?|mittwochs?|donnerstags?|freitags?|samstags?|sonntags?)\b/g;
export function hours(txt) {
  let s = fold(strip(txt)).replace(/([ap])\.?\s?m\.?(?=\W|$)/g, "$1m").replace(/(durada|duracion|dauer|duration)[\s\S]*$/, "");
  if ((s.match(WEEKDAYS) || []).length > 1 && (s.match(/\d{1,2}([:.,]\d\d)?\s*(h\b|uhr)/g) || []).length > 1) return [];
  s = s.replace(/(\d.*?)\b(el temple|les portes|obr[ie]\w*|apertura|puertas|einlass|doors)\b[\s\S]*$/, "$1")
    .replace(/\b(obertura|apertura)( de)? (portes|puertas):?\s*\d{1,2}([:.]\d\d)?\s*h?/g, " ");
  if (!/\d[:.,]\d\d|\d\s*h\b|uhr|[ap]m\b/.test(s)) return [];
  const T = "(\\d{1,2})(?:[:.,](\\d{2}))?\\s*(am|pm)?\\s*(?:h(?:oras|rs?)?\\b|uhr)?";
  const clock = (h, m, ap) => { h = +h; if (ap === "pm" && h < 12) h += 12; if (ap === "am" && h === 12) h = 0; return h < 25 && +(m || 0) < 60 ? p2(h % 24) + ":" + (m || "00") : null; };
  const out = [];
  s = s.replace(new RegExp(T + "\\s*(?:-|–|a|bis|to|al|fins a les)\\s*" + T, "g"), (m, h1, m1, a1, h2, m2, a2) => {
    const x = clock(h1, m1, a1 || (a2 && +h1 <= +h2 % 12 ? a2 : a1)), y = clock(h2, m2, a2);
    if (x && y) out.push({ start_time: x, end_time: y }); return " ";
  });
  for (const m of s.matchAll(/(\d{1,2})(?:[:.,](\d{2}))?\s*(am|pm|h\b|uhr)?/g)) {
    if (!m[2] && !m[3]) continue;
    const x = clock(m[1], m[2], m[3]); if (x) out.push({ start_time: x });
  }
  return out.length > 4 ? [] : out.sort((a, b) => a.start_time.localeCompare(b.start_time));
}
const DOW = { su: 0, do: 0, mo: 1, lu: 1, tu: 2, ma: 2, we: 3, mi: 3, th: 4, ju: 4, fr: 5, vi: 5, sa: 6 };
const local = (iso, tz) => {
  if (isNaN(Date.parse(iso))) return [null, null]; // une date illisible ne doit pas faire tomber toute la source
  const p = new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  return [p.slice(0, 10), p.slice(11, 16)];
};
const hm = t => t && /^\d\d:\d\d/.test(t) && t.slice(0, 5) !== "00:00" ? t.slice(0, 5) : null;
// Une plage de dates moins les jours exclus
const ranges = (a, b, excluded) => {
  const out = []; let c = a;
  for (const x of [...excluded].filter(valid).sort()) if (x >= c && x <= b) { if (addD(x, -1) >= c) out.push([c, addD(x, -1)]); c = addD(x, 1); }
  if (c <= b) out.push([c, b]);
  return out;
};
const span = (a, b, hs, days) => hs?.length ? hs.map(h => ({ start_date: a, end_date: b, days, ...h })) : [{ start_date: a, end_date: b, days }];

/* ---------- Mise au format commun ---------- */
function mk(src, o) {
  const lat = +o.lat, lon = +o.lon, title = strip(o.title, 140);
  if (!title || !isFinite(lat) || !isFinite(lon) || (!lat && !lon)) return null;
  let ps = []; const seen = new Set();
  for (const p of o.periods || []) {
    const a = p.start_date?.slice(0, 10), b = (p.end_date || a)?.slice(0, 10);
    if (!a || b < FROM || a > LAST) continue;
    const q = { start_date: a, end_date: b < a ? a : b }, s = hm(p.start_time), e = p.end_time?.slice(0, 5);
    if (s) { q.start_time = s; if (e && e !== s && e !== "23:59") q.end_time = e; }
    if (p.days?.length && p.days.length < 7) q.days = [...new Set(p.days)].sort();
    const k = JSON.stringify(q); if (!seen.has(k)) { seen.add(k); ps.push(q); }
  }
  ps = ps.filter(p => p.end_time || !p.start_time || !ps.some(x => x.end_time && x.start_date === p.start_date && x.start_time === p.start_time));
  if (!ps.length) return null;
  ps.sort((a, b) => (a.start_date + (a.start_time || "99")).localeCompare(b.start_date + (b.start_time || "99")));
  ps = ps.slice(0, 120);
  const end = ps.reduce((m, p) => p.end_date > m ? p.end_date : m, "");
  const txt = fold(strip([o.title, o.cat, o.audience, o.desc].join(" ")));
  const len = p => (Date.parse(p.end_date) - Date.parse(p.start_date)) / D;
  const e = {
    id: src.id + "-" + o.id, title, venue: strip(o.venue, 90), commune: strip(o.city || src.city, 50), lat: +lat.toFixed(5), lon: +lon.toFixed(5),
    periods: ps, end_date: end,
    long_running: ps.some(p => len(p) > 14 && !(p.days && /\b(mar[ck]\w*|merc\w*)\b/.test(txt.slice(0, 80)))),
    category: classify(...(o.titleFirst ? [o.title, o.cat] : [o.cat, o.title]), o.desc),
    summary: strip(o.desc, 180), free: !!o.free, family: FAMILY.test(txt), url: http(o.url), source: src.id, tz: src.tz,
  };
  if (o.price && !o.free) e.price = strip(o.price, 90);
  const im = http(o.image); if (im) { e.image = im; if (o.credit) e.credit = strip(o.credit, 40); }
  if (o.approx) e.approx = true;
  if (o.address) e.address = strip(o.address, 120);
  const full = para(o.desc); if (full.length > 180) e.text = full; // rangé à part, voir main()
  return e;
}

/* ---------- Réseau ---------- */
const UA = "StreetEZ/1.0 (+https://github.com/street-ez/street-ez.github.io)";
const wait = ms => new Promise(r => setTimeout(r, ms));
async function get(url, type = "json") {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(90000), headers: { "user-agent": UA } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r[type]();
    } catch (e) { if (i >= 2) throw e; await wait(3000 * (i + 1)); }
  }
}
const q = encodeURIComponent;
async function pages(fn, max = 100) { const out = []; for (let i = 1; i <= max; i++) { const a = await fn(i); if (!a?.length) break; out.push(...a); } return out; }

// Visit Stockholm donne tantôt des jours précis, tantôt une plage ("range") dont la liste de jours est vide ou incomplète
function stockholmDates(e) {
  const dates = (e.schedule?.dates || []).map(d => d.date).filter(valid).sort(), g = e.schedule?.range;
  const from = g?.start || e.start_date, to = g?.end || e.end_date || from;
  if (dates.length && (!valid(to) || dates.at(-1) >= to)) return dates.map(d => [d, d]);
  return valid(from) && valid(to) ? ranges(from, to, (g?.excluded || []).map(x => x?.date || x)) : dates.map(d => [d, d]);
}
// Linked Events : le même logiciel libre d'agenda sert plusieurs villes finlandaises
async function linkedEvents(src, base) {
  const a = await pages(async i => {
    if (i > 40) return [];
    try { return (await get(`${base}event/?start=${FROM}&end=${LAST}&page_size=100&include=location,keywords&super_event_type=none&event_status=EventScheduled&page=${i}`)).data; }
    catch (e) { if (i > 1 && /404/.test(e.message)) return []; throw e; }
  });
  const L = o => o?.en || o?.fi || o?.sv || "", t = s => s?.includes("T") ? local(s, src.tz) : [s];
  return a.map(e => {
    const c = e.location?.position?.coordinates; if (!c || L(e.location.name) === "Internet") return null;
    const [d1, h1] = t(e.start_time), [d2, h2] = t(e.end_time || e.start_time), of = e.offers?.[0];
    return mk(src, { id: e.id.replace(/\W+/g, "_"), title: L(e.name), desc: L(e.short_description) || L(e.description), venue: L(e.location.name), city: L(e.location.address_locality), lat: c[1], lon: c[0],
      periods: [{ start_date: d1, end_date: d2, start_time: h1, end_time: h2 }], cat: (e.keywords || []).map(k => L(k.name)).join(" "), free: of?.is_free, price: L(of?.price),
      url: L(e.info_url) || L(of?.info_url), image: e.images?.[0]?.url, credit: e.images?.[0]?.photographer_name });
  });
}

/* ---------- Sources ---------- */
export const SOURCES = [
  { id: "helsinki", city: "Helsinki", country: "FI", at: [60.17, 24.94], tz: "Europe/Helsinki", credit: "Linked Events, City of Helsinki (CC BY 4.0)", run() { return linkedEvents(this, "https://api.hel.fi/linkedevents/v1/"); } },
  { id: "espoo", city: "Espoo", country: "FI", at: [60.21, 24.66], tz: "Europe/Helsinki", credit: "Linked Events, City of Espoo (CC BY 4.0)", run() { return linkedEvents(this, "https://api.espoo.fi/events/v1/"); } },
  { id: "stockholm", city: "Stockholm", country: "SE", at: [59.33, 18.06], tz: "Europe/Stockholm", credit: "Visit Stockholm / Stockholm Business Region AB (CC BY 4.0)", async run() {
    const a = [];
    for (let i = 1; i < 100; i++) { const x = await get("https://api.visitstockholm.com/api/public-v1/events/?format=json&page=" + i); a.push(...x.results); if (!x.next) break; }
    return a.map(e => mk(this, { id: e.id, title: e.title.en || e.title.sv, desc: e.description?.en || e.description?.sv, venue: e.venue_name, city: e.city, lat: e.location?.latitude, lon: e.location?.longitude,
      periods: stockholmDates(e).map(([a, b]) => ({ start_date: a, end_date: b, start_time: e.start_time, end_time: e.end_time })),
      cat: (e.categories || []).map(c => c.title).join(" "), url: e.external_website_url }));
  } },
  { id: "goteborg", city: "Gothenburg", country: "SE", at: [57.71, 11.97], tz: "Europe/Stockholm", credit: "Source: goteborg.com/Göteborg & Co", async run() {
    const a = await pages(async i => {
      try { return (await get("https://api.goteborg.com/v1/events?lang=en&per_page=100&order_by=eventdate&page=" + i)).events; } catch (e) { if (i > 1) return []; throw e; }
    }, 20);
    return a.map(e => {
      const f = e.information || {}, l = f.contact?.location || {}, m = e._embedded?.["wp:featuredmedia"]?.[0];
      return mk(this, { id: e.id, title: e.title.rendered, desc: e.excerpt?.rendered || e.content?.rendered, venue: f.place?.title || l.name || l.address, city: l.city, lat: l.lat, lon: l.lng,
        periods: (f.dates || []).map(d => ({ start_date: d.start?.slice(0, 10), end_date: d.end?.slice(0, 10), start_time: d.start?.slice(11, 16), end_time: d.end?.slice(11, 16) })),
        cat: (e._embedded?.["wp:term"] || []).flat().filter(t => t.taxonomy === "category").map(t => t.name).join(" ").replace(/museums?|arts?/gi, ""), titleFirst: true,
        free: f.pricing?.free === true, url: e.link, image: m?.source_url, credit: m?.credit });
    });
  } },
  { id: "berlin", city: "Berlin", country: "DE", at: [52.52, 13.4], tz: "Europe/Berlin", credit: "kulturdaten.berlin", async run(ctx) {
    const B = "https://api-v2.kulturdaten.berlin/api/";
    const events = await pages(async i => (await get(`${B}events?page=${i}&pageSize=500&startDate=${FROM}&endDate=${LAST}`)).data.events, 40);
    const loc = {};
    for (const l of await pages(async i => (await get(`${B}locations?page=${i}&pageSize=500`)).data.locations, 40)) loc[l.identifier] = l;
    const groups = new Map(), out = [], L = o => o?.de || o?.en || "", links = {};
    // lien officiel de chaque événement (27 000 fiches, 7 s par page : 4 pages à la fois)
    let page = 1, more = true;
    await Promise.all([1, 2, 3, 4].map(async () => { while (more && page <= 80) {
      const a = await get(`${B}attractions?page=${page++}&pageSize=500`).then(x => x.data.attractions, () => []); if (a.length < 500) more = false;
      for (const x of a) { const w = x.externalLinks?.[0]?.url || x.website; if (w) links[x.identifier] = /^https?:/.test(w) ? w : "https://" + w; }
    } }));
    for (const e of events) {
      if (e.scheduleStatus && e.scheduleStatus !== "event.scheduled") continue;
      const l = loc[e.locations?.[0]?.referenceId], plz = l?.address?.postalCode; if (!plz || l.isVirtual) continue;
      const T = e.attractions?.[0], k = T?.referenceId + l.identifier, s = e.schedule;
      if (!groups.has(k)) groups.set(k, { e, l, plz, T, p: [] });
      groups.get(k).p.push({ start_date: s.startDate, end_date: s.endDate, start_time: s.startTime, end_time: /^00:00/.test(s.endTime || "00:00") ? null : s.endTime });
    }
    for (const g of groups.values()) { // la source donne l'adresse sans coordonnées : position approchée au code postal
      const c = await ctx.postal("de", g.plz); if (!c) continue;
      const a = g.l.address;
      out.push(mk(this, { id: g.e.identifier, title: L(g.T?.referenceLabel), venue: L(g.l.title), city: "Berlin", address: [a.streetAddress, a.postalCode, "Berlin"].filter(Boolean).join(", "),
        lat: c[0], lon: c[1], approx: true, periods: g.p, free: /freeOfCharge/.test(g.e.admission?.ticketType || ""), url: links[g.T?.referenceId] }));
    }
    return out;
  } },
  { id: "koeln", city: "Cologne", country: "DE", at: [50.94, 6.96], tz: "Europe/Berlin", credit: "Stadt Köln, Offene Daten", async run() {
    const x = await get("https://www.stadt-koeln.de/externe-dienste/open-data/events-od.php?ndays=" + DAYS_AHEAD);
    return x.items.map(e => mk(this, { id: fold(e.title + e.beginndatum).replace(/\W+/g, "").slice(0, 50), title: e.title, desc: e.description, venue: e.veranstaltungsort, city: "Köln", lat: e.latitude, lon: e.longitude,
      periods: span(e.beginndatum, e.endedatum, hours(e.uhrzeit)), price: e.preis, free: isFree(e.preis), url: e.link, image: e.teaserbild?.startsWith("/") ? "https://www.stadt-koeln.de" + e.teaserbild : e.teaserbild }));
  } },
  { id: "neuss", city: "Neuss", country: "DE", at: [51.2, 6.69], tz: "Europe/Berlin", credit: "Stadt Neuss, Open Data Rhein-Kreis Neuss (CC BY 4.0)", async run() {
    const a = await get("https://opendata.rhein-kreis-neuss.de/api/explore/v2.1/catalog/datasets/stadt-neuss-veranstaltungskalender/exports/json?where=" + q(`datetimeend>='${FROM}' and datetimestart<='${LAST}'`));
    const groups = new Map();
    for (const e of a) {
      const g = /@(-?[\d.]+),(-?[\d.]+)/.exec(e.placeurl || ""); if (!g || !e.datetimestart) continue;
      const [d1, h1] = local(e.datetimestart, this.tz), [d2, h2] = local(e.datetimeend || e.datetimestart, this.tz), k = e.name + e.ort;
      if (!groups.has(k)) groups.set(k, { e, g, p: [] });
      groups.get(k).p.push({ start_date: d1, end_date: d2, start_time: h1, end_time: h2 });
    }
    return [...groups.values()].map(({ e, g, p }) => mk(this, { id: e.id, title: e.name, desc: e.info, venue: e.ort, lat: g[1], lon: g[2], periods: p, cat: e.kategorie, url: e.url }));
  } },
  { id: "madrid", city: "Madrid", country: "ES", at: [40.42, -3.7], tz: "Europe/Madrid", credit: "Ayuntamiento de Madrid, datos.madrid.es", async run() {
    const a = (await get("https://datos.madrid.es/egob/catalogo/206974-0-agenda-eventos-culturales-100.json"))["@graph"];
    return a.map(e => {
      const s = e.dtstart?.slice(0, 10), n = e.dtend?.slice(0, 10) || s; if (!valid(s) || !valid(n)) return null;
      const days = e.recurrence?.days?.split(",").map(d => DOW[d.toLowerCase()]);
      const ex = (e["excluded-days"] || "").split(";").filter(Boolean).map(d => { const [a, b, c] = d.split("/"); return `${c}-${p2(b)}-${p2(a)}`; }).filter(valid).sort();
      const ps = ranges(s, n, ex);
      return mk(this, { id: e.id, title: e.title, desc: e.description, venue: e["event-location"], lat: e.location?.latitude, lon: e.location?.longitude,
        periods: ps.map(([a, b]) => ({ start_date: a, end_date: b, days, start_time: e.time })), cat: (e["@type"] || "").split("/").pop().replace(/([a-z])([A-Z])/g, "$1 $2"),
        audience: e.audience, free: e.free == 1, price: e.price, url: e.link });
    });
  } },
  { id: "catalunya", city: "Barcelona", country: "ES", at: [41.39, 2.17], tz: "Europe/Madrid", credit: "Agenda cultural, Generalitat de Catalunya", async run() {
    const a = await get("https://analisi.transparenciacatalunya.cat/resource/rhpv-yr4f.json?$limit=10000&$where=" + q(`data_fi>='${FROM}' and data_inici<='${LAST}' and latitud is not null`));
    return a.map(e => {
      const im = (e.imatges || e.imgapp || "").split(",")[0];
      return mk(this, { id: e.codi, title: e.denominaci, desc: e.descripcio, venue: e.espai, city: (e.comarca_i_municipi || "").split("/").pop().replace(/-/g, " ").replace(/(^|\s)\S/g, m => m.toUpperCase()),
        lat: e.latitud, lon: e.longitud, periods: span(e.data_inici, e.data_fi, hours(e.horari)), cat: (e.tags_categor_es || "").replace(/agenda:categories\/|nadal|infantil/g, " ").replace(/-/g, " "),
        audience: e.tags_categor_es?.replace(/\W/g, " "), free: /^s/i.test(e.gratuita || ""), price: e.entrades, url: (e.url || "").split(",")[0] || (e.enlla_os || "").split(",")[0],
        image: im ? "https://agenda.cultura.gencat.cat" + encodeURI(im) : "" });
    });
  } },
  { id: "barcelona", city: "Barcelona", country: "ES", at: [41.39, 2.17], tz: "Europe/Madrid", credit: "Ajuntament de Barcelona, Open Data BCN (CC BY 4.0)", async run() {
    const x = await get("https://opendata-ajuntament.barcelona.cat/data/api/action/datastore_search?limit=20000&resource_id=3abb2414-1ee0-446e-9c25-380e938adb73");
    const W = { dilluns: 1, dimarts: 2, dimecres: 3, dijous: 4, divendres: 5, dissabte: 6, dissabtes: 6, diumenge: 0, diumenges: 0 };
    const N = "dilluns|dimarts|dimecres|dijous|divendres|dissabtes?|diumenges?";
    return x.result.records.map(e => {
      const s = e.start_date?.slice(0, 10), n = e.end_date?.slice(0, 10); if (!valid(s) || !valid(n) || n < FROM || s > LAST) return null;
      const t = fold(strip(e.timetable)).replace(/^.*?observacions/, "");
      let ps = [], pend = [], from = null;
      if (!/excepte|periode/.test(t)) for (const [, d, r] of t.matchAll(new RegExp(`\\b(${N})\\b([\\s\\S]*?)(?=\\b(?:${N})\\b|$)`, "g"))) {
        const hs = hours(r.split(/entrada|preu|reducci|cal /)[0]);
        if (!hs.length) { if (/^\s*a\s/.test(r)) from = W[d]; else pend.push(W[d]); continue; }
        let ds = [...pend, W[d]];
        if (from != null) { ds = []; for (let k = from; ; k = (k + 1) % 7) { ds.push(k); if (k === W[d] || ds.length > 7) break; } }
        ps.push(...span(s, n, hs, s === n ? undefined : ds)); pend = []; from = null;
      }
      if (!ps.length) ps = span(s, n);
      return mk(this, { id: String(e.register_id).replace(/\D/g, ""), title: (e.name || "").replace(/^(Taller|Activitat|Exposició|Visita)\s+'(.+)'$/, "$1 : $2"),
        venue: e.institution_name && e.institution_name !== "None" ? e.institution_name : [e.addresses_road_name, e.addresses_start_street_number].filter(Boolean).join(" "),
        lat: e.geo_epgs_4326_lat, lon: e.geo_epgs_4326_lon, periods: ps, cat: (e.name || "").replace(/^Activitat/, ""), free: /Gratu/.test(strip(e.timetable)),
        url: `https://guia.barcelona.cat/en/detall/x_${String(e.register_id).replace(/\D/g, "")}.html` });
    });
  } },
  { id: "euskadi", city: "Bilbao", country: "ES", at: [43.26, -2.93], tz: "Europe/Madrid", credit: "Kulturklik, Open Data Euskadi", async run() {
    const a = [];
    for (let i = 1; i < 80; i++) {
      const x = await get("https://api.euskadi.eus/culture/events/v1.0/events/upcoming?_elements=100&_page=" + i); a.push(...x.items);
      if (i >= x.totalPages || x.items.every(e => e.startDate.slice(0, 10) > LAST)) break;
    }
    return a.map(e => mk(this, { id: e.id, title: e.nameEs || e.nameEu, desc: e.descriptionEs || e.descriptionEu, venue: e.establishmentEs || e.placeEs, city: e.municipalityEs,
      address: [e.establishmentEs || e.placeEs, e.municipalityEs].filter(Boolean).join(", "), lat: e.municipalityLatitude, lon: e.municipalityLongitude, approx: true,
      periods: span(e.startDate, e.endDate, hours((e.openingHoursEs || "").replace(/puertas.*$/i, ""))), cat: e.typeEs === "Otro" ? "" : e.typeEs, free: isFree(e.priceEs), price: e.priceEs,
      url: e.sourceUrlEs || e.urlEventEs || e.purchaseUrlEs, image: e.images?.[0]?.imageUrl }));
  } },
  { id: "cyl", city: "Valladolid", country: "ES", at: [41.65, -4.72], tz: "Europe/Madrid", credit: "Junta de Castilla y León, datos abiertos (CC BY 4.0)", async run() {
    const a = await get("https://analisis.datosabiertos.jcyl.es/api/explore/v2.1/catalog/datasets/eventos-de-la-agenda-cultural-categorizados-y-geolocalizados/exports/json");
    return a.map(e => mk(this, { id: e.id_evento, title: e.titulo, desc: e.descripcion, venue: e.lugar_celebracion, city: e.nombre_localidad, lat: e.latitud, lon: e.longitud,
      periods: [{ start_date: e.fecha_inicio, end_date: e.fecha_fin || e.fecha_inicio, start_time: e.hora_inicio, end_time: e.hora_fin }], cat: [e.tematica, e.categoria].join(" "),
      audience: e.destinatarios, free: isFree(e.precio), price: e.precio, url: e.enlace_contenido, image: e.imagen_evento }));
  } },
  { id: "zaragoza", city: "Zaragoza", country: "ES", at: [41.65, -0.88], tz: "Europe/Madrid", credit: "Ayuntamiento de Zaragoza, datos abiertos", async run() {
    const a = [];
    for (let i = 0; i < 20; i++) {
      const x = await get(`https://www.zaragoza.es/sede/servicio/cultura/evento/list.json?rows=500&sort=id%20asc&start=${i * 500}&srsname=wgs84&q=` + q(`endDate=ge=${FROM}T00:00:00Z`));
      a.push(...x.result); if (a.length >= x.totalCount || !x.result.length) break;
    }
    return a.map(e => {
      const s = (e.subEvent || []).filter(s => s.location?.geometry?.coordinates); if (!s.length) return null;
      const g = s[0].location;
      const ps = s.flatMap(x => x.openingHours?.length ? x.openingHours.map(h => ({ start_date: x.startDate, end_date: x.endDate, start_time: h.startTime, end_time: h.endTime,
        days: h.dayOfWeek ? [DOW[fold(h.dayOfWeek).slice(0, 2)]].filter(d => d != null) : undefined })) : [{ start_date: x.startDate, end_date: x.endDate }]);
      return mk(this, { id: e.id, title: e.title, desc: e.description, venue: g.title, lat: g.geometry.coordinates[1], lon: g.geometry.coordinates[0], periods: ps,
        cat: (e.category || []).map(c => c.title).filter(c => c !== "Otros").join(" "), audience: (e.population || []).map(c => c.title).join(" "), free: e.price?.length && e.price.every(p => !p.hasCurrencyValue), url: e.alt, image: e.image });
    });
  } },
  { id: "southtyrol", city: "Bolzano", country: "IT", at: [46.5, 11.35], tz: "Europe/Rome", credit: "Open Data Hub South Tyrol (CC0)", async run() {
    const a = [], L = o => o?.en || o?.it || o?.de || {};
    for (let i = 1; i < 60; i++) {
      const x = await get(`https://tourism.opendatahub.com/v1/Event?pagesize=200&active=true&removenullvalues=true&begindate=${FROM}&enddate=${LAST}&pagenumber=${i}`);
      a.push(...x.Items); if (i >= x.TotalPages) break;
    }
    return a.map(e => {
      const d = L(e.Detail), c = L(e.ContactInfos);
      return mk(this, { id: e.Id.slice(0, 16), title: d.Title || e.Shortname, desc: d.IntroText || d.BaseText, venue: c.CompanyName || c.City, city: c.City,
        lat: e.Latitude ?? e.GpsInfo?.[0]?.Latitude, lon: e.Longitude ?? e.GpsInfo?.[0]?.Longitude,
        periods: (e.EventDate || []).filter(x => x.Cancelled !== "1").map(x => ({ start_date: x.From, end_date: x.To, start_time: x.Begin, end_time: x.End })), url: c.Url });
    });
  } },
  { id: "bologna", city: "Bologna", country: "IT", at: [44.49, 11.34], tz: "Europe/Rome", credit: "Comune di Bologna, Open Data (CC BY 4.0)", async run() {
    const a = await get("https://opendata.comune.bologna.it/api/explore/v2.1/catalog/datasets/eventi-bologna-agenda-cultura/exports/json?where=" + q(`start<='${LAST}' and (end>='${FROM}' or start>='${FROM}') and online='NO'`));
    return a.map(e => {
      const m = [...new Set((e.date_multiple || "").split(",").filter(Boolean))];
      const range = m.length < 2 || (m.length === 2 && (Date.parse(m[1]) - Date.parse(m[0])) / D > 7);
      return mk(this, { id: e.id, title: e.title, desc: e.description, venue: (e.address || "").split(" - ")[0], lat: e.coordinate?.lat, lon: e.coordinate?.lon,
        periods: range ? [{ start_date: e.start, end_date: e.end }] : m.map(d => ({ start_date: d })), cat: [e.categories_1, e.categories_2].join(" "), url: e.url });
    });
  } },
  { id: "paris", city: "Paris", country: "FR", at: [48.86, 2.35], tz: "Europe/Paris", credit: "Que faire à Paris ?, Ville de Paris (ODbL)", async run() {
    const a = await get("https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/que-faire-a-paris-/exports/json?select=" +
      q("event_id,url,title,lead_text,date_start,date_end,occurrences,cover_url,cover_credit,address_name,address_street,address_city,lat_lon,price_type,qfap_tags,audience") + "&where=" + q(`date_end>='${FROM}' and date_start<='${LAST}'`));
    return a.map(e => {
      const oc = (e.occurrences || "").split(";").filter(Boolean).map(o => { const [s, n] = o.split("_"); return { start_date: s.slice(0, 10), end_date: (n || s).slice(0, 10), start_time: s.slice(11, 16), end_time: n?.slice(11, 16) }; });
      return mk(this, { id: e.event_id, title: e.title, desc: e.lead_text, venue: e.address_name, city: e.address_city, lat: e.lat_lon?.lat, lon: e.lat_lon?.lon,
        periods: oc.length ? oc : [{ start_date: e.date_start, end_date: e.date_end }], cat: e.qfap_tags, audience: e.audience, free: /^gratuit/.test(e.price_type || ""), url: e.url, image: e.cover_url, credit: e.cover_credit });
    });
  } },
  { id: "montreal", city: "Montréal", country: "CA", at: [45.51, -73.56], tz: "America/Toronto", credit: "Ville de Montréal, données ouvertes (CC BY 4.0)", async run() {
    const x = await get("https://donnees.montreal.ca/api/3/action/datastore_search?limit=20000&resource_id=6decf611-6f11-4f34-bb36-324d804c9bad"), n = s => s === "nan" ? "" : s;
    return x.result.records.map(e => /ligne/i.test(e.emplacement || "") ? null : mk(this, { id: (e.url_fiche || "").match(/\d+$/)?.[0] || e._id, title: e.titre, desc: e.description, venue: n(e.titre_adresse) || n(e.arrondissement),
      lat: n(e.lat) || NaN, lon: n(e.long) || NaN, periods: [{ start_date: e.date_debut, end_date: e.date_fin }], cat: e.type_evenement, audience: e.public_cible, free: /gratuit/i.test(e.cout || ""), url: e.url_fiche }));
  } },
  { id: "calgary", city: "Calgary", country: "CA", at: [51.05, -114.07], tz: "America/Edmonton", credit: "City of Calgary Open Data", async run() {
    const a = await get("https://data.calgary.ca/resource/n625-9k5x.json?$limit=5000");
    return a.map(e => {
      const ps = [...((e.next_date_times || "") + ";" + (e.all_dates || "")).matchAll(/([A-Z][a-z]{2})[a-z]* (\d{1,2}),? (\d{4})([^A-Z]*)/g)].map(m => {
        const mo = "JanFebMarAprMayJunJulAugSepOctNovDec".indexOf(m[1]) / 3 + 1; return { start_date: `${m[3]}-${p2(mo)}-${p2(m[2])}`, ...(hours(m[4])[0] || {}) };
      });
      return mk(this, { id: fold(e.title + e.address).replace(/\W+/g, "").slice(0, 60), title: e.title, desc: e.notes, venue: e.address, lat: e.latitude, lon: e.longitude, periods: ps, cat: e.event_type, url: e.more_info_url?.url || e.more_info_url });
    });
  } },
  { id: "nyc", city: "New York", country: "US", at: [40.73, -73.99], tz: "America/New_York", credit: "NYC Parks, NYC Open Data", async run() {
    const a = await get("https://data.cityofnewyork.us/resource/w3wp-dpdi.json?$limit=5000"); // "NYC Parks Public Events – Upcoming 14 Days"
    return a.map(e => {
      const [y, x] = (e.coordinates || "").split(";")[0].split(",");
      return mk(this, { id: e.guid, title: e.title, desc: e.description, venue: e.location || e.parknames, lat: parseFloat(y), lon: parseFloat(x),
        periods: [{ start_date: e.starttime, end_date: e.endtime, start_time: e.starttime?.slice(11, 16), end_time: e.endtime?.slice(11, 16) }], cat: e.categories, free: true, url: e.link?.url || e.link, image: e.image?.url || e.image });
    });
  } },
  { id: "sf", city: "San Francisco", country: "US", at: [37.77, -122.42], tz: "America/Los_Angeles", credit: "Our415, DataSF (PDDL)", async run() {
    const a = await get("https://data.sf.gov/resource/8i3s-ih2a.json?$limit=20000&$where=" + q(`event_end_date>='${FROM}' and event_start_date<='${LAST}'`));
    const K = { m: 1, mo: 1, t: 2, tu: 2, w: 3, we: 3, th: 4, f: 5, fr: 5, sa: 6, s: 6, su: 0 };
    return a.map(e => mk(this, { id: String(e.id).replace(/\W+/g, "_"), title: e.event_name, desc: e.event_description || e.org_name, venue: e.site_location_name, address: e.site_address && e.site_address + ", San Francisco",
      lat: e.latitude, lon: e.longitude, periods: [{ start_date: e.event_start_date, end_date: e.event_end_date, start_time: e.start_time, end_time: e.end_time,
        days: (e.days_of_week || "").toLowerCase().split(/[,;]\s*/).map(d => K[d.trim()]).filter(d => d != null) }], cat: e.events_category, audience: e.age_group_eligibility_tags, free: e.fee === false,
      url: /^http/.test(e.more_info || "") ? e.more_info : e.more_info ? "https://" + e.more_info : "" }));
  } },
  { id: "brisbane", city: "Brisbane", country: "AU", at: [-27.47, 153.03], tz: "Australia/Brisbane", credit: "Brisbane City Council (CC BY 4.0)", async run() {
    const a = await get("https://www.trumba.com/calendars/brisbane-city-council.json"), groups = new Map();
    for (const e of a) {
      if (e.canceled) continue;
      const f = Object.fromEntries((e.customFields || []).map(c => [c.label, c.value]));
      const g = /[?&]q=(-?[\d.]+)(?:,|%2c)\s*(?:\+|%20)?(-?[\d.]+)/i.exec((f["Venue address"] || "").replace(/&amp;/g, "&")); if (!g) continue;
      const k = e.title + "|" + (f.Venue || e.location); if (!groups.has(k)) groups.set(k, { e, f, g, p: [] });
      let end = e.endDateTime?.slice(0, 10);
      if (e.allDay && end > e.startDateTime.slice(0, 10) && /T00:00/.test(e.endDateTime)) end = addD(end, -1);
      groups.get(k).p.push({ start_date: e.startDateTime, end_date: end, ...(e.allDay ? {} : { start_time: e.startDateTime.slice(11, 16), end_time: e.endDateTime?.slice(11, 16) }) });
    }
    return [...groups.values()].map(({ e, f, g, p }) => mk(this, { id: e.eventID, title: e.title, desc: e.description, venue: f.Venue || e.location, lat: g[1], lon: g[2], periods: p,
      cat: f["Primary event type"] || f["Event type"], audience: f["Event type"], free: isFree(f.Cost), price: f.Cost, url: e.permaLinkUrl, image: e.eventImage?.url }));
  } },
  { id: "hongkong", city: "Hong Kong", country: "HK", at: [22.3, 114.17], tz: "Asia/Hong_Kong", credit: "LCSD, DATA.GOV.HK", async run() {
    const tag = (s, t) => (new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(s)?.[1] || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim(), venues = {};
    for (const m of (await get("https://www.lcsd.gov.hk/datagovhk/event/venues.xml", "text")).matchAll(/<venue id="(\d+)">([\s\S]*?)<\/venue>/g))
      venues[m[1]] = { n: tag(m[2], "venuee"), lat: parseFloat(tag(m[2], "latitude")), lon: parseFloat(tag(m[2], "longitude")) };
    const iso = d => d.split("/").reverse().map(p2).join("-");
    return [...(await get("https://www.lcsd.gov.hk/datagovhk/event/events.xml", "text")).matchAll(/<event id="(\d+)">([\s\S]*?)<\/event>/g)].map(([, id, x]) => {
      const v = venues[tag(x, "venueid")]; if (!v) return null;
      const s = strip(tag(x, "predateE")).replace(/\([^)]*\)/g, " "), r = /(\d\d?\/\d\d?\/\d{4})\s*-\s*(\d\d?\/\d\d?\/\d{4})/.exec(s);
      const ps = r ? span(iso(r[1]), iso(r[2]), hours(s.replace(r[0], " ").replace(/\d+\/\d+\/\d+/g, " ")).slice(0, 1))
        : [...s.matchAll(/(\d\d?\/\d\d?\/\d{4})([^/]*?)(?=\d\d?\/\d\d?\/|$)/g)].flatMap(d => span(iso(d[1]), iso(d[1]), hours(d[2])));
      return mk(this, { id, title: tag(x, "titlee") || tag(x, "titlec"), desc: tag(x, "desce"), venue: v.n, lat: v.lat, lon: v.lon, periods: ps, free: isFree(tag(x, "pricee")), price: tag(x, "pricee"), url: tag(x, "urle") || tag(x, "tagenturle") });
    });
  } },
  { id: "taiwan", city: "Taipei", country: "TW", at: [25.04, 121.55], tz: "Asia/Taipei", credit: "文化部 Ministry of Culture, Taiwan", async run() {
    const C = { 1: "Concert", 2: "Spectacle", 3: "Spectacle", 4: "Spectacle", 5: "Concert", 6: "Expo", 7: "Conférence", 8: "Cinéma", 17: "Concert", 19: "Atelier" };
    const a = await get("https://cloud.culture.tw/frontsite/trans/SearchShowAction.do?method=doFindTypeJ&category=all"), f = t => t?.replace(/\//g, "-");
    return a.map(e => {
      const s = (e.showInfo || []).filter(s => +s.latitude); if (!s.length) return null;
      const o = mk(this, { id: e.UID, title: e.title, desc: e.descriptionFilterHtml, venue: s[0].locationName, address: s[0].location, city: (s[0].location || "").match(/^.{2}[市縣]/)?.[0] || "", lat: s[0].latitude, lon: s[0].longitude,
        periods: s.map(x => ({ start_date: f(x.time), end_date: f(x.endTime), start_time: x.time?.slice(11, 16), end_time: x.endTime?.slice(11, 16) })),
        free: s.every(x => x.onSales === "N" && /免費|自由/.test(x.price || "")), price: s[0].price, url: e.sourceWebPromote || e.webSales, image: e.imageUrl });
      if (o) o.category = C[e.category] || o.category;
      return o;
    });
  } },
];

/* ---------- Programme principal ---------- */
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, "docs", "data", "world"), TEXTS = path.join(ROOT, "docs", "data", "texts", "world"); // descriptions complètes, chargées à l'ouverture d'une fiche
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };

// Codes postaux -> coordonnées, via Nominatim : 1 requête par seconde au plus, résultat gardé pour toujours.
function geocoder(file) {
  const cache = readJSON(file, {}); let last = 0;
  return { save: () => fs.writeFileSync(file, JSON.stringify(cache)), async postal(country, code) {
    const k = country + code; if (k in cache) return cache[k];
    await wait(Math.max(0, last + 1100 - Date.now())); last = Date.now();
    try { const r = await get(`https://nominatim.openstreetmap.org/search?format=json&limit=1&country=${country}&postalcode=${q(code)}`); cache[k] = r[0] ? [+(+r[0].lat).toFixed(4), +(+r[0].lon).toFixed(4)] : null; }
    catch { return null; }
    return cache[k];
  } };
}

async function main() {
  const only = process.argv.slice(2);
  fs.mkdirSync(OUT, { recursive: true });
  const oldIndex = readJSON(path.join(OUT, "index.json"), { tiles: {} }), old = {};
  for (const k of Object.keys(oldIndex.tiles)) for (const e of readJSON(path.join(OUT, k + ".json"), [])) (old[e.source] ??= []).push(e);
  fs.mkdirSync(TEXTS, { recursive: true });
  const oldTexts = Object.assign({}, ...fs.readdirSync(TEXTS).map(f => readJSON(path.join(TEXTS, f), {})));
  const geo = geocoder(path.join(OUT, "geocache.json")), all = [], sources = [];
  await Promise.all(SOURCES.map(async s => {
    let ev = [], ok = true;
    if (only.length && !only.includes(s.id)) ev = old[s.id] || [];
    else try {
      const seen = new Set();
      ev = (await s.run(geo)).filter(e => e && !seen.has(e.id) && seen.add(e.id));
      if (!ev.length && old[s.id]?.length > 20) throw new Error("source vide");
    } catch (e) {
      ok = false; ev = (old[s.id] || []).filter(e => e.end_date >= FROM);
      console.log(`::warning title=Source ${s.id}::${e.message}${e.cause ? " / " + (e.cause.code || e.cause.message) : ""}`); // visible sur la page du run GitHub
      console.log(`! ${s.id} : ${e.message} -> ${ev.length} événements gardés de la collecte précédente`);
    }
    if (ok && (!only.length || only.includes(s.id))) console.log(`${s.id.padEnd(12)} ${String(ev.length).padStart(5)} événements, ${ev.filter(e => e.periods.some(p => p.start_time)).length} avec horaire`);
    all.push(...ev); sources.push({ id: s.id, city: s.city, country: s.country, at: s.at, tz: s.tz, credit: s.credit, count: ev.length, ok });
  }));
  geo.save();
  const tiles = {};
  for (const e of all) (tiles[`${(Math.floor(e.lat / TILE) * TILE).toFixed(2)}_${(Math.floor(e.lon / TILE) * TILE).toFixed(2)}`] ??= []).push(e);
  for (const f of fs.readdirSync(OUT)) if (/^-?\d/.test(f)) fs.unlinkSync(path.join(OUT, f));
  for (const f of fs.readdirSync(TEXTS)) fs.unlinkSync(path.join(TEXTS, f));
  for (const [k, v] of Object.entries(tiles)) {
    const texts = {};
    for (const e of v) { const t = e.text || (e.more && oldTexts[e.id]); delete e.text; delete e.more; if (t) { texts[e.id] = t; e.more = 1; } }
    if (Object.keys(texts).length) fs.writeFileSync(path.join(TEXTS, k + ".json"), JSON.stringify(texts));
  }
  for (const [k, v] of Object.entries(tiles)) fs.writeFileSync(path.join(OUT, k + ".json"), JSON.stringify(v.sort((a, b) => a.id.localeCompare(b.id))));
  sources.sort((a, b) => a.id.localeCompare(b.id));
  fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify({ updated_at: new Date().toISOString(), tile_size: TILE, total: all.length, sources, tiles: Object.fromEntries(Object.entries(tiles).map(([k, v]) => [k, v.length])) }));
  console.log(`Monde : ${all.length} événements, ${sources.filter(s => s.ok).length} sources sur ${sources.length}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

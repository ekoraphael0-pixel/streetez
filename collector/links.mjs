// Contrôle des liens. Règle : un lien n'est donné à l'utilisateur que s'il est vérifié.
// Des sites d'organisateurs sont parfois piratés ou rachetés (casinos en ligne, fausses boutiques),
// alors que les fiches officielles pointent encore vers eux.
//   "ok"  : la page parle bien de l'événement, du lieu ou de la commune
//   "bad" : piratée, vendue, disparue ou renvoyant ailleurs sans rapport
//   "?"   : impossible à vérifier -> l'app propose une recherche web à la place

// Sites officiels et grandes billetteries : pas de contrôle de contenu nécessaire
const TRUSTED = ["openagenda.com", "datatourisme.fr", "gouv.fr", "pau.fr", "marseille.fr", "donostiakultura.eus", // les 3 derniers : vérifiés à la main, ils refusent le robot
  "paris.fr", "madrid.es", "zaragoza.es", "barcelona.cat", "gencat.cat", "euskadi.eus", "jcyl.es", "montreal.ca", "calgary.ca",
  "nycgovparks.org", "sfpl.org", "sfrecpark.org", "sf.gov", "culturabologna.it", "goteborg.com", "stadt-koeln.de", "berlin.de", "neuss.de", "qld.gov.au", "trumba.com", "hel.fi", "espoo.fi", "gov.hk", "urbtix.hk", "gov.tw", "culture.tw", "ticket.com.tw",
  "facebook.com", "instagram.com", "helloasso.com", "billetweb.fr", "weezevent.com", "fnacspectacles.com", "francebillet.com", "ticketmaster.fr", "ticketmaster.com", "ticketmaster.es", "ticketmaster.de", "eventbrite.fr", "eventbrite.com", "eventbrite.es", "eventbrite.de", "eventbrite.it",
  "shotgun.live", "festik.net", "yurplan.com", "seetickets.com", "mapado.com", "eventim.de", "feverup.com", "tickettailor.com", "kktix.com", "accupass.com"];
export const trusted = host => TRUSTED.some(t => host === t || host.endsWith("." + t));

const fold = s => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/œ/g, "oe").replace(/ß/g, "ss");
export function domain(host) { // "www.la-sirene.co.uk" -> "la-sirene.co.uk"
  const p = host.toLowerCase().split("."), n = p.length;
  return p.slice(n > 2 && p[n - 1].length === 2 && /^(co|com|org|net|gov|gouv|edu|asso|ac|or|ne)$/.test(p[n - 2]) ? -3 : -2).join(".");
}
const SPAM = [/\bslots?[\s-]*(gacor|online|maxwin|resmi|88|777|terpercaya)\b/, /\b(situs|agen|bandar|link|daftar|main|judi)[\s-]+(slot|togel|judi|bola|poker|casino|gacor|resmi|alternatif|online)\b/, /\bdaftar sekarang\b/, /\b(togel|gacor|maxwin|sbobet|pragmatic play|rtp live|slot88|dewa\w*99|spinix|1xbet|mostbet|pin-?up casino)\b/,
  /\b(casinos? (online|en ligne) (sans|sin|ohne|fiable|bonus|real|reel)|online casinos? (bonus|ohne|zonder|sans)|casinos? sin licencia|nettikasino|kasyno online|best online casinos?|meilleurs? casinos? en ligne)\b/, /\b(nha cai|ca cuoc|soi cau|xo so)\b/,
  /\b(buy viagra|cialis|kamagra|escort girls?|porn videos?|xxx videos?|sex cams?)\b/, /\b(this domain (is|may be) for sale|buy this domain|domain (is )?for sale|domaine (est )?a vendre|ce domaine est a vendre|domain steht zum verkauf|dominio en venta|parked (free|domain))\b/];
const STOP = new Set("avec dans pour chez vers sans sous plus tout tous toute cette votre notre leurs des les une aux sur and the with from para como desde los las por del der die das und mit von fur dei della delle concert concerts spectacle spectacles exposition expositions marche marches noel visite visites atelier ateliers festival soiree cinema theatre musee place salle centre maison ville rue avenue route animation animations grand grande petit petite saint sainte nouvel nouveau jour jours samedi dimanche vendredi enfants famille danse musique cabaret show music market museum hall street park library concierto exposicion teatro museo plaza calle centro casa taller navidad concerto mostra natale piazza konzert ausstellung weihnachten strasse december decembre janvier january".split(" "));
export function keywords(events) {
  const out = new Set();
  for (const e of events) for (const s of [e.title, e.venue, e.commune]) {
    for (const w of fold(s).split(/[^\p{L}\p{N}]+/u)) if (w.length >= 4 && !STOP.has(w) && !/^\d+$/.test(w)) out.add(w);
    for (const [w] of (s || "").matchAll(/[\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]{3,}/g)) for (let i = 0; i + 3 <= w.length; i++) out.add(w.slice(i, i + 3));
  }
  return [...out];
}
const textOf = html => fold(html.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&(nbsp|amp|#\d+|#x[\da-f]+);/gi, " ").replace(/&([a-z])(acute|grave|circ|uml|cedil|tilde);/gi, "$1").replace(/\s+/g, " "));
const FAR = /^(id|ms|vi|th|km|lo|my|hi|bn|ur|fa|ru|tr|zh|ja|ko|ar)\b/i, ASIA = new Set(["taiwan", "hongkong"]);

/* html : la page reçue ; asked, final : adresse demandée et adresse d'arrivée ; events : les événements qui utilisent ce lien */
// renvoie { l: verdict, w: raison }
export function judge(html, asked, final, events) {
  const say = (l, w) => ({ l, w });
  if (trusted(asked.hostname) && trusted(final.hostname)) return say("ok");
  const head = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || "") + " " + [...html.matchAll(/<meta\b[^>]*(?:description|og:title|keywords)[^>]*>/gi)].slice(0, 4).map(m => m[0]).join(" ");
  const text = textOf(html), top = fold(head), all = top + " " + text;
  const spam = SPAM.map(rx => rx.exec(all)?.[0]).filter(Boolean);
  if (SPAM.some(rx => rx.test(top)) || spam.length >= 2 || (text.length < 2000 && SPAM.at(-1).test(all))) return say("bad", "mots suspects : " + spam.slice(0, 3).join(", "));
  const away = /<meta[^>]+http-equiv=["']?refresh[^>]+url=\s*['"]?(https?:\/\/[^"'>\s]+)/i.exec(html)?.[1];
  let end = final; if (away) try { end = new URL(away); } catch {}
  const moved = domain(end.hostname) !== domain(asked.hostname);
  const hits = keywords(events).filter(w => /[^\x00-\x7f]/.test(w) ? all.includes(w) : new RegExp("(^|[^a-z0-9])" + w + "([^a-z0-9]|$)").test(all)).length;
  const lang = /<html[^>]*\blang=["']?([a-z-]+)/i.exec(html)?.[1] || "";
  if (FAR.test(lang) && !events.some(e => ASIA.has(e.source)) && hits < 2) return say("bad", "langue inattendue : " + lang); // un site indonésien pour un cabaret de Dieppe
  if (moved && !trusted(end.hostname)) {
    const a = domain(asked.hostname).split(".")[0].replace(/\W/g, ""), b = domain(end.hostname).split(".")[0].replace(/\W/g, "");
    const cousin = Math.min(a.length, b.length) >= 5 && (a.includes(b) || b.includes(a) || a.slice(0, 7) === b.slice(0, 7)); // simple changement d'adresse
    if (!away && hits >= (cousin ? 1 : 2)) return say("ok");
    return say(hits || cousin ? "?" : "bad", "renvoie vers " + end.hostname);
  }
  return hits ? say("ok") : say("?", "aucun mot de l'événement dans la page");
}

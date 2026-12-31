"""Collecteur national StreetEZ.

Télécharge les événements à venir de DATAtourisme pour TOUTES les régions,
les nettoie, les catégorise et les range par zone GPS (carrés de 0,5°,
environ 55 x 40 km). L'app charge seulement les zones autour de
l'utilisateur : aucune liste de villes à maintenir.

Usage :
    python -m collector.main                 # collecte réelle
    python -m collector.main --sample f.csv  # test hors ligne sur un CSV local
"""
import argparse
import glob
import hashlib
import html
import json
import math
import os
import re
import sys
from collections import defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from . import datatourisme, hours
from .categorize import LLMEnricher, rule_based
from .prix import prix_annonce

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "docs", "data")
TILE_DIR = os.path.join(OUT_DIR, "tiles")
TEXT_DIR = os.path.join(OUT_DIR, "texts", "fr")  # descriptions complètes, chargées seulement à l'ouverture d'une fiche
TZ = ZoneInfo("Europe/Paris")
TILE = 0.5  # taille d'une zone, en degrés
HORIZON_DAYS = int(os.environ.get("HORIZON_DAYS", "45"))
MAX_LLM_CALLS = int(os.environ.get("MAX_LLM_CALLS", "400"))


def tile_key(lat, lon):
    return f"{math.floor(lat / TILE) * TILE:.1f}_{math.floor(lon / TILE) * TILE:.1f}"


def previous_periods():
    """Horaires et photos de la collecte précédente, utilisés si l'export complet est indisponible."""
    old, images = {}, {}
    for path in glob.glob(os.path.join(TILE_DIR, "*.json")):
        try:
            with open(path, encoding="utf-8") as f:
                for e in json.load(f):
                    if any(p.get("start_time") for p in e["periods"]):
                        old[e["id"]] = e["periods"]
                    if e.get("image") and not e.get("found"):
                        images[e["id"]] = (e["image"], e.get("credit", ""))
        except (OSError, ValueError, KeyError):
            continue
    return old, images


def previous_texts():
    out = {}
    for path in glob.glob(os.path.join(TEXT_DIR, "*.json")):
        try:
            with open(path, encoding="utf-8") as f:
                out.update(json.load(f))
        except (OSError, ValueError):
            continue
    return out


def event_id(raw):
    return "dt-" + hashlib.sha1((raw["uri"] or clean(raw["name"], 140)).encode()).hexdigest()[:14]


def add_hours(raws, today, nt_path=None):
    """Remplace les périodes sans heure par les périodes détaillées."""
    wanted = {r["uri"] for r in raws}
    detailed, photos, texts, old, old_photos, old_texts = {}, {}, {}, {}, {}, {}
    try:
        if nt_path:
            detailed, photos, texts = hours.parse(nt_path, wanted), hours.parse_images(nt_path, wanted, today), hours.parse_texts(nt_path, wanted)
        else:
            detailed, photos, texts = hours.fetch(wanted, today)
    except Exception as exc:
        print(f"! Horaires indisponibles ({exc}) : reprise de ceux de la collecte précédente")
        old, old_photos = previous_periods()
        old_texts = previous_texts()
    for r in raws:
        r["image"] = photos.get(r["uri"]) or old_photos.get(event_id(r))
        r["description"] = max(r["description"], texts.get(r["uri"]) or old_texts.get(event_id(r)) or "", key=len)
        periods = detailed.get(r["uri"]) or old.get(event_id(r)) or []
        periods = [p for p in periods if p["end_date"] >= today]
        if periods:
            r["periods"] = sorted(periods, key=lambda p: (p["start_date"], p.get("start_time") or "99"))
    n = sum(any(p.get("start_time") for p in r["periods"]) for r in raws)
    print(f"Horaires : {n} événements sur {len(raws)} ont une heure de début")
    print(f"Photos : {sum(1 for r in raws if r.get('image'))} événements ont une photo officielle")
    print(f"Descriptions : {sum(1 for r in raws if r['description'])} événements ont un texte")


def clean(text, limit=None):
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit].rsplit(" ", 1)[0] + "…" if limit and len(text) > limit else text


def paragraphs(text, limit=1500):
    """Texte lisible : sans balises, une ligne vide au plus entre deux paragraphes."""
    text = re.sub(r"(?i)<br ?/?>|</p>|</li>", "\n", text or "")
    text = html.unescape(re.sub(r"<[^>]+>", " ", text))
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(re.sub(r"[^\S\n]+", " ", l).strip() for l in text.split("\n"))).strip()
    return text[:limit].rsplit(" ", 1)[0] + "…" if len(text) > limit else text


def build_event(raw, today, horizon):
    periods = [p for p in raw["periods"] if p["start_date"] <= horizon]
    if not periods:
        return None
    title = clean(raw["name"], 140)
    if not title:
        return None
    first = periods[0]
    uid = event_id(raw)
    span = (datetime.fromisoformat(max(p["end_date"] for p in periods)) - datetime.fromisoformat(first["start_date"])).days
    photo = raw.get("image")
    return {
        **({"image": photo[0], "credit": photo[1]} if photo else {}),
        "id": uid,
        "title": title,
        "venue": clean(raw["address"], 120),
        "commune": raw["commune"],
        "lat": round(raw["lat"], 5), "lon": round(raw["lon"], 5),
        "periods": [{k: v for k, v in p.items() if v is not None} for p in periods[:120]],
        "start_date": max(first["start_date"], today),
        "end_date": max(p["end_date"] for p in periods),
        "start_time": first.get("start_time"),
        "long_running": span > 14,
        "types": raw["types"],
        "description": paragraphs(raw["description"]),
        "url": raw["url"] if raw["url"].startswith("http") else "",
        "source": "DATAtourisme",
    }


def dedupe(events):
    seen, out = set(), []
    for e in events:
        key = (re.sub(r"\W+", "", e["title"].lower())[:50], e["start_date"], round(e["lat"], 3), round(e["lon"], 3))
        if key not in seen:
            seen.add(key)
            out.append(e)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sample", help="CSV local à utiliser à la place du téléchargement")
    ap.add_argument("--sample-hours", help="fichier N-Triples local pour tester les horaires")
    ap.add_argument("--today", help="date du jour forcée (AAAA-MM-JJ), pour les tests")
    args = ap.parse_args()

    now = datetime.now(TZ)
    today = args.today or now.date().isoformat()
    horizon = (datetime.fromisoformat(today) + timedelta(days=HORIZON_DAYS)).date().isoformat()

    # 1. Collecte : toutes les régions disponibles
    raws = []
    if args.sample:
        with open(args.sample, encoding="utf-8-sig", newline="") as f:
            raws = list(datatourisme.parse_rows(f, today))
        print(f"Échantillon : {len(raws)} événements à venir")
    else:
        files = datatourisme.list_region_files()
        print(f"{len(files)} régions trouvées : {', '.join(sorted(files))}")
        for region, url in sorted(files.items()):
            print(f"Téléchargement région {region}…", flush=True)
            try:
                got = datatourisme.fetch_region(url, today)
            except Exception as exc:
                print(f"! Échec région {region} : {exc}")
                continue
            print(f"  {len(got)} événements à venir")
            raws.extend(got)

    # 2. Horaires de début et de fin
    if args.sample_hours or not args.sample:
        add_hours(raws, today, args.sample_hours)

    # 3. Rangement par zone GPS
    tiles = defaultdict(list)
    for raw in raws:
        ev = build_event(raw, today, horizon)
        if ev:
            tiles[tile_key(ev["lat"], ev["lon"])].append(ev)

    # 4. Catégorisation et écriture
    for folder in (TILE_DIR, TEXT_DIR):
        os.makedirs(folder, exist_ok=True)
        for old in glob.glob(os.path.join(folder, "*.json")):
            os.remove(old)
    llm = LLMEnricher(os.path.join(OUT_DIR, "llm_cache.json"), MAX_LLM_CALLS)
    index = {}
    for key, events in tiles.items():
        events = dedupe(sorted(events, key=lambda e: (e["start_date"], e["start_time"] or "99")))
        texts = {}
        for ev in events:
            ev["category"], ev["free"], ev["family"] = rule_based(ev)
            ev["summary"] = clean(ev["description"], 180)
            extra = llm.enrich(ev)
            if extra:
                if extra["category"] != "Autre":
                    ev["category"] = extra["category"]
                ev["summary"] = extra["summary"] or ev["summary"]
                ev["free"] = ev["free"] or extra["free"]
                ev["family"] = ev["family"] or extra["family"]
            ev.pop("types", None)
            text = ev.pop("description")
            prix = prix_annonce(ev["title"] + "\n" + text)
            if prix:
                ev["price"] = prix
            if len(text) > 180:  # au-delà du résumé
                texts[ev["id"]] = text
                ev["more"] = 1
        if texts:
            with open(os.path.join(TEXT_DIR, f"{key}.json"), "w", encoding="utf-8", errors="ignore") as f:
                json.dump(texts, f, ensure_ascii=False, separators=(",", ":"))
        with open(os.path.join(TILE_DIR, f"{key}.json"), "w", encoding="utf-8", errors="ignore") as f:
            json.dump(events, f, ensure_ascii=False, separators=(",", ":"))
        index[key] = len(events)
    llm.save()

    # Les anciens fichiers par ville ne servent plus
    for old in glob.glob(os.path.join(OUT_DIR, "*.json")):
        if os.path.basename(old) not in ("llm_cache.json", "index.json"):
            os.remove(old)
    with open(os.path.join(OUT_DIR, "index.json"), "w", encoding="utf-8") as f:
        json.dump({"updated_at": now.isoformat(timespec="minutes"), "tile_size": TILE,
                   "llm": llm.enabled, "llm_calls": llm.calls,
                   "total": sum(index.values()), "tiles": index}, f, ensure_ascii=False, separators=(",", ":"))

    total = sum(index.values())
    print(f"{total} événements dans {len(index)} zones")
    if not args.sample and total == 0:
        print("Aucun événement collecté : vérifier les journaux ci-dessus.")
        sys.exit(1)


if __name__ == "__main__":
    main()

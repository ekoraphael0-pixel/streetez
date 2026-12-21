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
import json
import math
import os
import re
import sys
from collections import defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from . import datatourisme
from .categorize import LLMEnricher, rule_based

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "docs", "data")
TILE_DIR = os.path.join(OUT_DIR, "tiles")
TZ = ZoneInfo("Europe/Paris")
TILE = 0.5  # taille d'une zone, en degrés
HORIZON_DAYS = int(os.environ.get("HORIZON_DAYS", "45"))
MAX_LLM_CALLS = int(os.environ.get("MAX_LLM_CALLS", "400"))


def tile_key(lat, lon):
    return f"{math.floor(lat / TILE) * TILE:.1f}_{math.floor(lon / TILE) * TILE:.1f}"


def clean(text, limit=None):
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit].rsplit(" ", 1)[0] + "…" if limit and len(text) > limit else text


def build_event(raw, today, horizon):
    periods = [p for p in raw["periods"] if p["start_date"] <= horizon]
    if not periods:
        return None
    title = clean(raw["name"], 140)
    if not title:
        return None
    first = periods[0]
    uid = "dt-" + hashlib.sha1((raw["uri"] or title).encode()).hexdigest()[:14]
    span = (datetime.fromisoformat(periods[-1]["end_date"]) - datetime.fromisoformat(first["start_date"])).days
    return {
        "id": uid,
        "title": title,
        "venue": clean(raw["address"], 120),
        "commune": raw["commune"],
        "lat": round(raw["lat"], 5), "lon": round(raw["lon"], 5),
        "periods": periods[:60],
        "start_date": max(first["start_date"], today),
        "end_date": periods[-1]["end_date"],
        "start_time": first["start_time"],
        "long_running": span > 14,
        "types": raw["types"],
        "description": clean(raw["description"], 600),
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

    # 2. Rangement par zone GPS
    tiles = defaultdict(list)
    for raw in raws:
        ev = build_event(raw, today, horizon)
        if ev:
            tiles[tile_key(ev["lat"], ev["lon"])].append(ev)

    # 3. Catégorisation et écriture
    os.makedirs(TILE_DIR, exist_ok=True)
    for old in glob.glob(os.path.join(TILE_DIR, "*.json")):
        os.remove(old)
    llm = LLMEnricher(os.path.join(OUT_DIR, "llm_cache.json"), MAX_LLM_CALLS)
    index = {}
    for key, events in tiles.items():
        events = dedupe(sorted(events, key=lambda e: (e["start_date"], e["start_time"] or "99")))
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
            ev["description"] = clean(ev["description"], 400)
        with open(os.path.join(TILE_DIR, f"{key}.json"), "w", encoding="utf-8") as f:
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

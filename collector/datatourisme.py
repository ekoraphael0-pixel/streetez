"""Source DATAtourisme (open data national, Licence Ouverte 2.0).

Télécharge les exports CSV régionaux publiés chaque jour sur data.gouv.fr,
garde uniquement les événements (lignes avec des dates) et les renvoie
sous forme de dictionnaires bruts.
"""
import csv
import io
import re
import sys
import requests

DATASET = "datatourisme-la-plateforme-nationale-des-donnees-touristiques"
API_V2 = f"https://www.data.gouv.fr/api/2/datasets/{DATASET}/resources/?page_size=200"
API_V1 = f"https://www.data.gouv.fr/api/1/datasets/{DATASET}/"

csv.field_size_limit(sys.maxsize)

# Mots-clés pour reconnaître les colonnes, quel que soit leur intitulé exact.
COLUMN_HINTS = {
    "uri": ["uri", "identifiant", "id"],
    "name": ["nom", "label", "name", "titre"],
    "types": ["type", "categor"],
    "lat": ["latitude", "lat"],
    "lon": ["longitude", "lon", "lng"],
    "coords": ["coordonn", "wgs84", "geo"],
    "address": ["adresse", "address", "rue", "street"],
    "commune": ["commune", "ville", "city", "locality"],
    "postal": ["postal", "cp", "zip"],
    "periods": ["period", "période", "date", "ouverture"],
    "description": ["description", "comment", "resume", "résumé"],
    "url": ["url", "site", "web", "contact"],
    "updated": ["mise à jour", "mise_a_jour", "update", "modifi"],
    "image": ["image", "illustration", "photo", "media", "visuel"],
}


def list_region_files():
    """Renvoie {code_region: url} pour les fichiers datatourisme-reg-XXX.csv."""
    files = {}
    try:
        r = requests.get(API_V2, timeout=60)
        r.raise_for_status()
        resources = r.json().get("data", [])
    except Exception:
        r = requests.get(API_V1, timeout=60)
        r.raise_for_status()
        resources = r.json().get("resources", [])
    for res in resources:
        title = (res.get("title") or "") + " " + (res.get("url") or "")
        m = re.search(r"datatourisme-reg-([a-z]{3})\.csv", title)
        if m and res.get("url"):
            files[m.group(1)] = res["url"]
    return files


def map_columns(header):
    """Associe chaque champ utile à l'index de la colonne correspondante."""
    lowered = [h.strip().lower() for h in header]
    mapping = {}
    for field, hints in COLUMN_HINTS.items():
        for hint in hints:
            for i, col in enumerate(lowered):
                if i in mapping.values():
                    continue
                # "id" et "lat"/"lon" doivent correspondre exactement ou en suffixe
                if hint in ("id", "lat", "lon", "cp") and not (col == hint or col.endswith("_" + hint) or col.endswith(" " + hint)):
                    continue
                if hint in col:
                    mapping[field] = i
                    break
            if field in mapping:
                break
    return mapping


DATE_RE = re.compile(r"(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?")


def parse_periods(raw):
    """Extrait les périodes (dates de début/fin, heures) d'un champ texte.

    Format DATAtourisme : '|' sépare les objets, '#' leurs propriétés.
    On reste tolérant : on récupère toutes les dates ISO présentes.
    """
    periods = []
    if not raw:
        return periods
    for chunk in raw.split("|"):
        found = DATE_RE.findall(chunk)
        times = re.findall(r"(?<![\d-])(\d{2}:\d{2})(?::\d{2})?(?![\d-])", chunk)
        if not found:
            continue
        start_date = found[0][0]
        end_date = found[-1][0] if len(found) > 1 else start_date
        if end_date < start_date:
            start_date, end_date = end_date, start_date
        start_time = found[0][1] or (times[0] if times else None)
        end_time = (found[-1][1] if len(found) > 1 else None) or (times[1] if len(times) > 1 else None)
        if end_time == start_time and end_date == start_date:
            end_time = None
        periods.append({"start_date": start_date, "end_date": end_date,
                        "start_time": start_time, "end_time": end_time})
    return periods


def _float(value):
    try:
        return float(str(value).replace(",", ".").strip())
    except (TypeError, ValueError):
        return None


def parse_rows(lines, today):
    """Lit un CSV DATAtourisme (itérable de lignes) et renvoie les événements à venir."""
    reader = csv.reader(lines)
    header = next(reader)
    cols = map_columns(header)
    if "name" not in cols or "periods" not in cols or not (("lat" in cols and "lon" in cols) or "coords" in cols):
        raise RuntimeError("Colonnes non reconnues dans l'export DATAtourisme. En-têtes trouvés : " + " | ".join(header))

    def get(row, field):
        i = cols.get(field)
        return row[i].strip() if i is not None and i < len(row) else ""

    for row in reader:
        periods = [p for p in parse_periods(get(row, "periods")) if p["end_date"] >= today]
        if not periods:
            continue
        lat, lon = _float(get(row, "lat")), _float(get(row, "lon"))
        if (lat is None or lon is None) and "coords" in cols:
            nums = re.findall(r"-?\d+[.,]\d+", get(row, "coords"))
            if len(nums) >= 2:
                lat, lon = _float(nums[0]), _float(nums[1])
        if lat is None or lon is None:
            continue
        yield {
            "uri": get(row, "uri") or get(row, "name"),
            "name": get(row, "name").split("|")[0],
            "types": get(row, "types"),
            "lat": lat, "lon": lon,
            "address": get(row, "address").split("|")[0],
            "commune": get(row, "commune").split("|")[0].split("#")[-1],
            "postal": get(row, "postal").split("|")[0],
            "periods": sorted(periods, key=lambda p: p["start_date"]),
            "description": get(row, "description").split("|")[0],
            "url": (re.findall(r"https?://[^\s#|<>]+", get(row, "url")) or [""])[0],
            "updated": get(row, "updated"),
            "image": (re.findall(r"https?://[^\s#|<>]+\.(?:jpe?g|png|webp)", get(row, "image"), re.I) or [""])[0],
        }


def fetch_region(url, today):
    """Télécharge un CSV régional en flux et renvoie ses événements à venir."""
    with requests.get(url, stream=True, timeout=600) as r:
        r.raise_for_status()
        r.raw.decode_content = True
        text = io.TextIOWrapper(r.raw, encoding="utf-8-sig", newline="")
        return list(parse_rows(text, today))

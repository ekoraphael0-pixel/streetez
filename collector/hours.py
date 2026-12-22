"""Horaires et photos des événements DATAtourisme.

Les exports CSV ne contiennent que des dates. Les heures de début et de fin
se trouvent dans l'export complet (N-Triples, environ 1,7 Go compressé),
publié une fois par jour. On le télécharge, on garde seulement les lignes
utiles, puis on relie chaque événement à ses périodes.

    <événement> core#takesPlaceAt <période>
    <période>   core#startDate / endDate / startTime / endTime / appliesOnDay

Les photos suivent le même principe :

    <événement> core#hasMainRepresentation <média>
    <média>     ebucore#hasRelatedResource <fichier>, ebucore#hasAnnotation <mention>
    <fichier>   ebucore#locator "https://…jpg"
    <mention>   core#credits "Photographe", core#rightsEndDate "2027-01-01"
"""
import os
import re
import subprocess
import tempfile
import requests

DATASET_API = "https://www.data.gouv.fr/api/1/datasets/datatourisme-la-plateforme-nationale-des-donnees-touristiques/"
CORE = "https://www.datatourisme.fr/ontology/core#"
FIELDS = ("startDate", "endDate", "startTime", "endTime", "appliesOnDay")
DAYS = {"Sunday": 0, "Monday": 1, "Tuesday": 2, "Wednesday": 3, "Thursday": 4, "Friday": 5, "Saturday": 6}

PLACE_RE = re.compile(r"^<([^>]+)> <" + re.escape(CORE) + r"takesPlaceAt> <([^>]+)>")
FIELD_RE = re.compile(r"^<([^>]+)> <" + re.escape(CORE) + r"(" + "|".join(FIELDS) + r")> (?:\"([^\"]*)\"|<([^>]+)>)")

MEDIA = ("hasMainRepresentation", "hasRelatedResource", "hasAnnotation", "locator", "credits", "rightsEndDate")
# Descriptions : <événement> core#hasDescription <texte>, <texte> dc:description "…"@fr
DESC_RE = re.compile(r"^<([^>]+)> <" + re.escape(CORE) + r"hasDescription> <([^>]+)>")
DESC_TEXT_RE = re.compile(r"^<([^>]+)> <[^>]*[#/](?:description|shortDescription)> \"((?:[^\"\\]|\\.)*)\"@fr\b")

MEDIA_RE = re.compile(r"^<([^>]+)> <[^>]*#(" + "|".join(MEDIA) + r")> (?:<([^>]+)>|\"((?:[^\"\\]|\\.)*)\")")


def download(path):
    resources = requests.get(DATASET_API, timeout=60).json()["resources"]
    url = next(r["url"] for r in resources if r.get("title") == "datatourisme.nt.zip")
    with requests.get(url, stream=True, timeout=120) as r:
        r.raise_for_status()
        with open(path, "wb") as f:
            for chunk in r.iter_content(1 << 20):
                f.write(chunk)


def filter_lines(zip_path, out_path):
    """Décompresse à la volée et ne garde que les lignes de dates et d'heures."""
    patterns = [f"<{CORE}{p}>" for p in ("takesPlaceAt",) + FIELDS] + [f"#{p}>" for p in MEDIA] + ["#hasDescription>", "/description>", "#shortDescription>"]
    args = [a for p in patterns for a in ("-e", p)]
    with open(out_path, "wb") as out:
        unzip = subprocess.Popen(["unzip", "-p", zip_path], stdout=subprocess.PIPE)
        grep = subprocess.run(["grep", "-F", *args], stdin=unzip.stdout, stdout=out,
                              env={**os.environ, "LC_ALL": "C"})
        unzip.stdout.close()
        if unzip.wait() != 0 or grep.returncode != 0:
            raise RuntimeError(f"Lecture de l'export complet impossible (unzip {unzip.returncode}, grep {grep.returncode})")


def _hm(values):
    m = re.match(r"(\d{2}:\d{2})", min(values)) if values else None
    return m.group(1) if m else None


def to_period(fields):
    if not fields.get("startDate"):
        return None
    start = min(fields["startDate"])[:10]
    end = max(fields.get("endDate") or [start])[:10]
    t1, t2 = _hm(fields.get("startTime")), _hm(fields.get("endTime"))
    if t1 == "00:00" and t2 in (None, "00:00", "23:59"):
        t1 = t2 = None  # "toute la journée", pas un vrai horaire
    if t2 == t1:
        t2 = None
    period = {"start_date": start, "end_date": max(start, end), "start_time": t1, "end_time": t2}
    days = sorted({DAYS[d.rsplit("/", 1)[-1]] for d in fields.get("appliesOnDay", []) if d.rsplit("/", 1)[-1] in DAYS})
    if days and len(days) < 7:
        period["days"] = days
    return period


def parse(path, wanted):
    """Renvoie {uri_événement: [périodes]} pour les événements demandés."""
    links, needed = {}, set()
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            m = PLACE_RE.match(line)
            if m and m.group(1) in wanted:
                links.setdefault(m.group(1), []).append(m.group(2))
                needed.add(m.group(2))
    nodes = {}
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            m = FIELD_RE.match(line)
            if m and m.group(1) in needed:
                nodes.setdefault(m.group(1), {}).setdefault(m.group(2), []).append(m.group(3) or m.group(4))
    out = {}
    for uri, ids in links.items():
        periods = [p for p in (to_period(nodes.get(i, {})) for i in ids) if p]
        if periods:
            out[uri] = periods
    return out


_ESC = {"n": " ", "r": " ", "t": " ", "b": " ", "f": " "}
_ESC_RE = re.compile(r"\\(?:u([0-9A-Fa-f]{4})|U([0-9A-Fa-f]{8})|(.))")


def _text(s):
    """Décode les échappements N-Triples (\\u00E9, \\", …).

    Les emojis sont écrits en deux moitiés (\\uD83C\\uDF89) : on les recolle.
    Une moitié seule ferait échouer l'écriture des fichiers, on l'enlève.
    """
    s = _ESC_RE.sub(lambda m: chr(int(m[1] or m[2], 16)) if m[1] or m[2] else _ESC.get(m[3], m[3]), s)
    s = s.encode("utf-16-le", "surrogatepass").decode("utf-16-le", "ignore")
    return "".join(c for c in s if c >= " " or c == "\n").strip()


def parse_images(path, wanted, today):
    """Renvoie {uri_événement: (adresse_photo, crédit)}, sans les photos dont les droits ont expiré."""
    def read(keep):
        with open(path, encoding="utf-8", errors="replace") as f:
            for line in f:
                m = MEDIA_RE.match(line)
                if m and m.group(1) in keep:
                    yield m.group(1), m.group(2), m.group(3) or _text(m.group(4) or "")
    main = {}
    for a, p, v in read(wanted):
        if p == "hasMainRepresentation":
            main.setdefault(a, v)
    files, notes = {}, {}
    for a, p, v in read(set(main.values())):
        if p == "hasRelatedResource":
            files.setdefault(a, v)
        elif p == "hasAnnotation":
            notes.setdefault(a, v)
    urls, credits, ends = {}, {}, {}
    for a, p, v in read(set(files.values()) | set(notes.values())):
        {"locator": urls, "credits": credits, "rightsEndDate": ends}.get(p, {}).setdefault(a, v)
    out = {}
    for uri, media in main.items():
        url, note = urls.get(files.get(media), ""), notes.get(media)
        if url.startswith("http") and not (ends.get(note) and ends[note][:10] < today):
            out[uri] = (url.replace(" ", "%20"), re.sub(r"^\s*(©|\(c\)|crédits?( photos?)?\s*:?)\s*", "", credits.get(note, ""), flags=re.I)[:60])
    return out


def parse_texts(path, wanted):
    """Renvoie {uri_événement: description en français}, paragraphes conservés."""
    nodes = {}
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            m = DESC_RE.match(line)
            if m and m.group(1) in wanted:
                nodes.setdefault(m.group(2), []).append(m.group(1))
    out = {}
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            m = DESC_TEXT_RE.match(line)
            if m and m.group(1) in nodes:
                text = "\n".join(_text(t) for t in re.split(r"(?<!\\)(?:\\r)?\\n", m.group(2).replace("\\r\\n", "\\n"))).strip()
                for uri in nodes[m.group(1)]:
                    if len(text) > len(out.get(uri, "")):
                        out[uri] = text
    return out


def fetch(wanted, today):
    with tempfile.TemporaryDirectory() as tmp:
        zip_path, nt_path = os.path.join(tmp, "dt.zip"), os.path.join(tmp, "dt.nt")
        download(zip_path)
        filter_lines(zip_path, nt_path)
        os.remove(zip_path)
        periods, photos = parse(nt_path, wanted), parse_images(nt_path, wanted, today)
        try:
            texts = parse_texts(nt_path, wanted)
        except Exception as exc:  # les descriptions sont un plus : elles ne doivent jamais bloquer les horaires
            print(f"! Descriptions indisponibles ({exc})")
            texts = {}
        return periods, photos, texts

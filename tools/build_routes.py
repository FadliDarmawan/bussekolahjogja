#!/usr/bin/env python3
"""
Bangun data/routes.json dari file KMZ (Google My Maps) + data/manual.json.

Pemakaian:
    python tools/build_routes.py kmz/*.kmz     (semua KMZ di folder kmz/)

Sumber data:
  - SiBONA (Gunungkidul): "<Asal>_-_Wonosari.kmz", dua LineString (pergi & pulang).
  - SiBulan (Sleman): halte/*.csv = titik halte (dua sisi jalan digabung); sleman-sibulan.kmz, tiap LineString = satu rute pergi-pulang
    (berangkat lalu kembali). Dipecah di titik terjauh dari awal -> Berangkat / Pulang.
  - PANGAS (Bantul): bantul-jalur-1.kmz (garis) + bantul-halte.kmz (titik halte).
  - Bus Sekolahku (Kulon Progo): kulonprogo-rute-b.kmz (loop; Rute A = kebalikannya)
    + kulonprogo-halte.kmz. Arah jarum jam ditentukan dari luas bertanda (shoelace).
  - Titik halte kembar (dua sisi jalan, nama sama) digabung jadi satu.
"""
import json
import math
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SERVICE = "gunungkidul"
TOLERANCE_DEG = 2e-5  # ± 2 m, cukup halus untuk peta kabupaten

# Warna per rute agar jalur yang bertumpuk di Wonosari tetap bisa dibedakan.
PALETTE = ["#2f9e44", "#1c7ed6", "#e8590c", "#ae3ec9", "#d6336c", "#0c8599", "#e67700"]

# Nama titik ujung yang lebih informatif (opsional).
ORIGIN_DETAIL = {
    "Gedangsari": "Gedangsari (Jl. Wedi–Wonosari)",
    "Nglipar": "Wotogalah, Nglipar",
    "Ponjong": "Kantor Kec. Ponjong",
    "Semanu": "Semanu (Jl. Jend. Sudirman)",
    "Semin": "Tukluk, Semin",
    "Sokoliman": "Sokoliman, Karangmojo",
    "Tanjungsari": "Tanjungsari (Kedu, Ngestirejo)",
}
HUB = "Wonosari (Jl. Ki Demang Wonopawiro)"


def haversine_km(a, b):
    r = 6371.0088
    p1, p2 = math.radians(a[1]), math.radians(b[1])
    dphi = p2 - p1
    dlmb = math.radians(b[0] - a[0])
    h = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def simplify(points, tol):
    """Douglas–Peucker iteratif."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        i, j = stack.pop()
        ax, ay = points[i]
        bx, by = points[j]
        dx, dy = bx - ax, by - ay
        norm = dx * dx + dy * dy
        far, idx = 0.0, -1
        for k in range(i + 1, j):
            px, py = points[k]
            if norm == 0:
                d = math.hypot(px - ax, py - ay)
            else:
                t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / norm))
                d = math.hypot(px - (ax + t * dx), py - (ay + t * dy))
            if d > far:
                far, idx = d, k
        if far > tol and idx != -1:
            keep[idx] = True
            stack += [(i, idx), (idx, j)]
    return [p for p, k in zip(points, keep) if k]


def read_lines(kmz_path):
    with zipfile.ZipFile(kmz_path) as z:
        kml = z.read("doc.kml").decode("utf-8")
    lines = {}
    for pm in re.findall(r"<Placemark>(.*?)</Placemark>", kml, re.S):
        if "<LineString" not in pm:
            continue
        name = re.search(r"<name>(.*?)</name>", pm, re.S).group(1).strip()
        raw = re.search(r"<coordinates>(.*?)</coordinates>", pm, re.S).group(1).split()
        pts = [tuple(float(v) for v in c.split(",")[:2]) for c in raw]
        lines[name] = pts
    return lines


# Jam berangkat pagi dari daerah asal; sore semuanya berangkat dari Wonosari pukul 14:00.
SIBONA_PAGI = {"gedangsari": "05:30", "sokoliman": "05:45", "nglipar": "05:40", "semanu": "06:00",
               "tanjungsari": "05:40", "ponjong": "05:45", "semin": "05:40"}


def build_route(kmz_path, color):
    origin = Path(kmz_path).stem.split("_-_")[0].replace("_", " ").strip()
    lines = read_lines(kmz_path)
    to_hub = next((n for n in lines if n.lower().startswith(origin.lower()) and n.lower().endswith("wonosari")), None)
    from_hub = next((n for n in lines if n.lower().startswith("wonosari")), None)
    if not to_hub or not from_hub:
        raise SystemExit(f"{kmz_path}: jalur '{origin} - Wonosari' / 'Wonosari - {origin}' tidak lengkap: {list(lines)}")

    o_name = ORIGIN_DETAIL.get(origin, origin)
    directions = []
    for label, line_name in ((f"{origin} → Wonosari", to_hub), (f"Wonosari → {origin}", from_hub)):
        pts = [[round(x, 5), round(y, 5)] for x, y in simplify(lines[line_name], TOLERANCE_DEG)]
        directions.append({"id": "ke-wonosari" if line_name == to_hub else "dari-wonosari", "label": label, "geometry": pts})

    main = directions[0]["geometry"]
    km = sum(haversine_km(a, b) for a, b in zip(main, main[1:]))
    start, end = main[0], main[-1]
    return {
        "id": f"sibona-{origin.lower().replace(' ', '-')}",
        "service": SERVICE,
        "name": f"{origin} - Wonosari",
        "from": o_name,
        "to": HUB,
        "color": color,
        "lengthKm": round(km, 1),
        "geometryQuality": "detailed",
        "note": "Jalur digambar dari file KMZ. Halte di sepanjang rute belum tercatat.",
        "directions": directions,
        "stops": [
            {"name": o_name, "lng": start[0], "lat": start[1]},
            {"name": HUB, "lng": end[0], "lat": end[1]},
        ],
    }


# ---------------------------------------------------------------- umum

def read_placemarks(kmz_path):
    """-> (lines, points); lines = [(nama, [(lng,lat)...])], points = [(nama, (lng,lat))]."""
    with zipfile.ZipFile(kmz_path) as z:
        kml = z.read("doc.kml").decode("utf-8")
    lines, points = [], []
    for pm in re.findall(r"<Placemark>(.*?)</Placemark>", kml, re.S):
        name = re.search(r"<name>(.*?)</name>", pm, re.S).group(1).strip()
        raw = re.search(r"<coordinates>(.*?)</coordinates>", pm, re.S).group(1).split()
        pts = [tuple(float(v) for v in c.split(",")[:2]) for c in raw]
        (lines if "<LineString" in pm else points).append((name, pts if "<LineString" in pm else pts[0]))
    return lines, points


def dist_m(a, b):
    return haversine_km(a, b) * 1000


def nearest_idx(line, p, lo=0, hi=None):
    hi = len(line) if hi is None else hi
    return min(range(lo, hi), key=lambda k: dist_m(line[k], p))


def signed_area(pts):
    """> 0 = berlawanan jarum jam (x = bujur, y = lintang)."""
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1])) / 2


def simp(points):
    return [[round(x, 5), round(y, 5)] for x, y in simplify(list(points), TOLERANCE_DEG)]


def length_km(geom):
    return round(sum(haversine_km(a, b) for a, b in zip(geom, geom[1:])), 1)


def merge_stops(points):
    """Gabungkan titik bernama sama (dua sisi jalan) -> satu halte di titik tengah."""
    groups = {}
    for name, p in points:
        groups.setdefault(name, []).append(p)
    return [(n, (sum(p[0] for p in ps) / len(ps), sum(p[1] for p in ps) / len(ps))) for n, ps in groups.items()]


def order_stops(stops, line):
    """Urutkan halte menurut posisi terdekat di sepanjang garis."""
    return sorted(stops, key=lambda s: nearest_idx(line, s[1]))


def stop_json(stops):
    return [{"name": n, "lng": round(p[0], 6), "lat": round(p[1], 6)} for n, p in stops]


def split_out_and_back(line):
    """Garis pergi-pulang (mulai = akhir): pecah di titik terjauh dari awal."""
    far = max(range(len(line)), key=lambda k: dist_m(line[k], line[0]))
    return line[: far + 1], line[far:]


# ---------------------------------------------------------------- SiBulan (Sleman)

SLEMAN = [
    # (nama garis di KMZ, id, nama rute, titik awal, titik akhir, warna)
    ("Adisutjipto - Pakem", "sibulan-adisutjipto-pakem", "Adisutjipto - Pakem",
     "Adisutjipto", "Pakem", "#e8590c"),
    ("Dishub Sleman - Pasar Godean", "sibulan-dishub-godean", "Dishub Sleman - Godean",
     "Dishub Sleman", "Pasar Godean", "#f08c00"),
]


def short(n):
    return n.replace("Pasar ", "")


HALTE_SLEMAN = {
    "sibulan-adisutjipto-pakem": "adisutjipto-pakem.csv",
    "sibulan-dishub-godean": "dishub-godean.csv",
}
# Koreksi penulisan nama halte dari CSV.
HALTE_RENAME = {"Bandara Adisujtipto": "Bandara Adisutjipto"}
SIDE = re.compile(r"\s*\((?:Barat|Timur|Utara|Selatan)\)\s*$")
NEAR_M = 18  # halte dianggap dilayani suatu arah bila <= 18 m dari jalurnya


def read_halte_csv(path):
    """CSV My Maps: kolom WKT 'POINT (lng lat)', name, description (bisa multibaris, tak selalu dikutip)."""
    text = Path(path).read_text("utf-8")
    return [(HALTE_RENAME.get(m[3].strip(), m[3].strip()), (float(m[1]), float(m[2])))
            for m in re.finditer(r'^"POINT \(([\d.\-]+) ([\d.\-]+)\)",([^,\n]+)', text, re.M)]


def sleman_stops(raw, directions, a_name, b_name):
    """Gabung dua sisi jalan (nama sama tanpa (Barat/Timur/...)) -> satu halte; urutkan per arah menurut jalurnya.
    Halte ujung (a_name, b_name) selalu di awal/akhir tiap arah."""
    groups = {}
    for n, p in raw:
        groups.setdefault(SIDE.sub("", n), []).append(p)
    merged = {n: (sum(p[0] for p in ps) / len(ps), sum(p[1] for p in ps) / len(ps)) for n, ps in groups.items()}

    def pos(line, p):
        i, t, _, _ = project(line, p)
        return i + t

    for d in directions:
        g = d["geometry"]
        mid = [n for n, ps in groups.items()
               if n not in (a_name, b_name) and min(project(g, p)[3] for p in ps) <= NEAR_M]
        mid.sort(key=lambda n: pos(g, merged[n]))
        ends = (a_name, b_name) if d["id"] == "berangkat" else (b_name, a_name)
        d["stopNames"] = [ends[0]] + mid + [ends[1]]
    order = directions[0]["stopNames"]
    used = list(order) + [n for n in directions[1]["stopNames"] if n not in order]
    return stop_json([(n, merged[n]) for n in used])


def build_sleman(kmz_path):
    lines, points = read_placemarks(kmz_path)
    line_by_name = dict(lines)
    routes = []
    for lname, rid, name, a, b, color in SLEMAN:
        out, back = split_out_and_back(line_by_name[lname])
        directions = [
            {"id": "berangkat", "label": f"{short(a)} - {short(b)}", "geometry": simp(out)},
            {"id": "pulang", "label": f"{short(b)} - {short(a)}", "geometry": simp(back)},
        ]
        raw = read_halte_csv(ROOT / "halte" / HALTE_SLEMAN[rid])
        names = {SIDE.sub("", n) for n, _ in raw}
        # nama halte ujung di CSV (mis. "Bandara Adisutjipto", "Terminal Pakem")
        ends = {
            "sibulan-adisutjipto-pakem": ("Bandara Adisutjipto", "Terminal Pakem"),
            "sibulan-dishub-godean": ("Dishub Sleman", "Pasar Godean"),
        }[rid]
        assert all(e in names for e in ends), (rid, ends)
        stops = sleman_stops(raw, directions, *ends)
        routes.append({
            "id": rid, "service": "sleman", "name": name, "from": a, "to": b, "color": color,
            "lengthKm": length_km(directions[0]["geometry"]), "geometryQuality": "detailed",
            "note": "Jalur digambar dari file KMZ, halte dari daftar halte SiBulan. Arah Berangkat dan Pulang memakai jalur masing-masing.",
            "directions": directions,
            "stops": stops,
        })
    return routes


# ---------------------------------------------------------------- PANGAS (Bantul)

def project(line, p):
    """Titik terdekat pada garis (bukan hanya simpul). -> (indeks ruas, t, titik, jarak_m)."""
    k = math.cos(math.radians(p[1]))
    best = None
    for i in range(len(line) - 1):
        ax, ay = line[i]
        bx, by = line[i + 1]
        dx, dy = (bx - ax) * k, by - ay
        L2 = dx * dx + dy * dy
        t = 0 if L2 == 0 else max(0, min(1, (((p[0] - ax) * k) * dx + (p[1] - ay) * dy) / L2))
        q = (ax + (bx - ax) * t, ay + (by - ay) * t)
        d = dist_m(q, p)
        if best is None or d < best[3]:
            best = (i, t, q, d)
    return best


def build_bantul(line_kmz, stops_kmz, turn_name="Alun-alun Triwidadi", near_m=60):
    """Garis Palbapang -> putar balik -> Palbapang, dipecah tepat di halte putar balik (Alun-alun Triwidadi)."""
    (name, line), = read_placemarks(line_kmz)[0]
    stops = merge_stops(read_placemarks(stops_kmz)[1])
    turn = dict(stops)[turn_name]
    i, t, q, d = project(line, turn)
    if d > 40:
        raise SystemExit(f"{turn_name} terlalu jauh dari garis ({d:.0f} m)")
    turn = q  # halte dipasang tepat di garis
    out = line[: i + 1] + [q]
    back = [q] + line[i + 1 :]

    def stops_on(half):
        """Halte yang berada <= near_m dari garis separuh ini, urut sepanjang garis."""
        picked = []
        for n, p in stops:
            if n == turn_name:
                continue
            j, tt, _, dd = project(half, p)
            if dd <= near_m:
                picked.append((j + tt, n))
        return [n for _, n in sorted(picked)]

    out_names = stops_on(out) + [turn_name]
    back_names = [turn_name] + stops_on(back)
    directions = [
        {"id": "berangkat", "label": "Palbapang - Pajangan", "geometry": simp(out), "stopNames": out_names},
        {"id": "pulang", "label": "Pajangan - Palbapang", "geometry": simp(back), "stopNames": back_names},
    ]
    all_pts = dict(stops)
    all_pts[turn_name] = turn
    used = []
    for n in out_names + back_names:
        if n not in used:
            used.append(n)
    return [{
        "id": "pangas-jalur-1", "service": "bantul", "name": "Palbapang - Pajangan",
        "from": out_names[0], "to": "Pajangan", "color": "#1c7ed6",
        "lengthKm": length_km(directions[0]["geometry"]), "geometryQuality": "detailed",
        "note": "Jalur 1 Bus Sekolah Bantul (PANGKAS): berangkat dari Terminal Palbapang sampai Alun-alun Triwidadi, lalu pulang kembali ke Terminal Palbapang. Jalur digambar dari file KMZ.",
        "directions": directions, "stops": stop_json([(n, all_pts[n]) for n in used]),
    }]


# ---------------------------------------------------------------- Bus Sekolahku (Kulon Progo)

def build_kulonprogo(line_kmz, stops_kmz):
    (name, line), = read_placemarks(line_kmz)[0]
    stops = merge_stops(read_placemarks(stops_kmz)[1])
    n = len(line)

    def pos(s):  # Dishub = titik awal & akhir loop -> posisi 0
        i = nearest_idx(line, s[1])
        return 0 if i > n - 30 else i

    ordered = sorted(stops, key=pos)
    names = [s[0] for s in ordered]
    b_is_ccw = signed_area(line) > 0  # Rute B (file) berlawanan jarum jam?
    cw_line = line[::-1] if b_is_ccw else line
    ccw_line = line if b_is_ccw else line[::-1]
    # urutan halte mengikuti arah B; searah jarum jam = urutan dibalik bila B berlawanan jarum jam
    ccw_names = names if b_is_ccw else [names[0]] + names[:0:-1]
    cw_names = [names[0]] + ccw_names[:0:-1]
    hub = names[0]
    print(f"  Kulon Progo: Rute B (file) = {'berlawanan' if b_is_ccw else 'searah'} jarum jam, luas bertanda {signed_area(line):.3e}")
    spec = [  # Rute A = searah jarum jam, Rute B = berlawanan jarum jam
        ("a", "A", "Searah Jarum Jam", cw_line, cw_names, "#ae3ec9"),
        ("b", "B", "Berlawanan Jarum Jam", ccw_line, ccw_names, "#7048e8"),
    ]
    routes = []
    for rid, letter, arah, geom, stop_names, color in spec:
        g = simp(geom)
        by_name = dict(ordered)
        routes.append({
            "id": f"bus-sekolahku-{rid}", "service": "kulonprogo", "program": "Bus Sekolahku",
            "name": f"{letter} ({arah})", "from": hub, "to": hub, "color": color,
            "lengthKm": length_km(g), "geometryQuality": "detailed",
            "note": "Rute berbentuk loop. Rute A adalah kebalikan Rute B. Jalur digambar dari file KMZ.",
            "directions": [{"id": "loop", "label": f"{letter} ({arah})", "sub": f"Loop dari dan kembali ke {hub}",
                            "geometry": g, "stopNames": stop_names}],
            "stops": stop_json([(n, by_name[n]) for n in stop_names]),
        })
    return routes


# ---------------------------------------------------------------- Transigrak (Kulon Progo)

def build_transigrak(kmz_path):
    """Dua rute: loop SLBN 1 (satu arah) dan Congot <-> SLBN 1 (dua arah, garis terpisah per arah)."""
    lines, points = read_placemarks(kmz_path)
    pts = {n: p for n, p in points if n in ("Congot", "SLBN 1 Kulon Progo")}
    loop = next(l for n, l in lines if "Srikayangan" in n)
    congot_slbn = next(l for n, l in lines if n.startswith("Congot"))
    slbn_congot = next(l for n, l in lines if n.startswith("Directions from"))
    ccw = signed_area(loop) > 0
    print(f"  Transigrak loop: {'berlawanan' if ccw else 'searah'} jarum jam")

    slbn, congot = "SLBN 1 Kulon Progo", "Congot"
    loop_route = {
        "id": "transigrak-slbn-loop", "service": "kulonprogo", "program": "Transigrak",
        "name": "SLBN 1 - Srikayangan - Milir - Wates", "from": slbn, "to": slbn, "color": "#c2255c",
        "lengthKm": length_km(simp(loop)), "geometryQuality": "detailed",
        "note": f"Rute loop yang berawal dan berakhir di {slbn}, melewati Srikayangan, Milir, dan Wates "
                f"({'berlawanan' if ccw else 'searah'} jarum jam). Jalur digambar dari file KMZ.",
        "directions": [{"id": "loop", "label": f"Loop dari {slbn}", "from": slbn, "to": slbn, "times": [],
                        "geometry": simp(loop)}],
        "stops": stop_json([(slbn, pts[slbn])]),
    }
    two_way = {
        "id": "transigrak-congot-slbn", "service": "kulonprogo", "program": "Transigrak",
        "name": "Congot - SLBN 1 Kulon Progo", "from": congot, "to": slbn, "color": "#5c940d",
        "lengthKm": length_km(simp(congot_slbn)), "geometryQuality": "detailed",
        "note": "Jalur digambar dari file KMZ.",
        "directions": [
            {"id": "congot-slbn", "label": f"{congot} → {slbn}", "from": congot, "to": slbn, "times": [],
             "geometry": simp(congot_slbn), "stopNames": [congot, slbn]},
            {"id": "slbn-congot", "label": f"{slbn} → {congot}", "from": slbn, "to": congot, "times": [],
             "geometry": simp(slbn_congot), "stopNames": [slbn, congot]},
        ],
        "stops": stop_json([(congot, pts[congot]), (slbn, pts[slbn])]),
    }
    return [loop_route, two_way]


# ---------------------------------------------------------------- jadwal

# Jadwal dipisah dari geometri supaya mudah diubah. Per rute & arah:
#   from  = terminal tempat bus BERANGKAT pada arah itu
#   times = jam berangkat (kosong = tidak ada keberangkatan dari titik itu)
#   note  = keterangan tambahan (opsional)
SLEMAN_TIMES = ["06:00", "07:00", "13:00", "14:00", "15:00", "15:30"]  # kedua ujung berangkat bersamaan
GODEAN_TIMES = ["06:00", "06:30", "13:00", "14:00"]  # Dishub Sleman - Godean, kedua ujung bersamaan

SCHEDULE = {
    "sibulan-adisutjipto-pakem": {
        "berangkat": {"from": "Adisutjipto", "to": "Pakem", "times": SLEMAN_TIMES},
        "pulang": {"from": "Pakem", "to": "Adisutjipto", "times": SLEMAN_TIMES},
    },
    "sibulan-dishub-godean": {
        "berangkat": {"from": "Dishub Sleman", "to": "Godean", "times": GODEAN_TIMES},
        "pulang": {"from": "Godean", "to": "Dishub Sleman", "times": GODEAN_TIMES},
    },
    "pangas-jalur-1": {
        "berangkat": {"from": "Palbapang", "to": "Pajangan", "times": ["06:15", "14:00"]},
        "pulang": {"from": "Pajangan", "to": "Palbapang", "times": [],
                   "note": "Keberangkatan dari Pajangan mengikuti kedatangan bus dari Palbapang. "
                           "Pantau posisi bus untuk memperkirakan keberangkatan."},
    },
}


# Rute yang berangkat serentak dari dua ujung: teks asal keberangkatan yang ditampilkan.
DEPART_FROM = {
    "sibulan-adisutjipto-pakem": "Pakem dan Adisutjipto",
    "sibulan-dishub-godean": "Dishub dan Godean",
}


def apply_schedule(route):
    """Isi from/to/times/label pada setiap arah, dan beri judul rute tanpa awalan layanan."""
    route.pop("schedule", None)
    rid = route["id"]
    if rid in DEPART_FROM:
        route["departFrom"] = DEPART_FROM[rid]
    if rid.startswith("sibona-"):
        origin = rid.split("-", 1)[1].capitalize()
        pagi = SIBONA_PAGI[origin.lower()]
        spec = {
            "ke-wonosari": {"from": origin, "to": "Wonosari", "times": [pagi]},
            "dari-wonosari": {"from": "Wonosari", "to": origin, "times": ["14:00"]},
        }
    else:
        spec = SCHEDULE.get(rid, {})
    for d in route["directions"]:
        sp = spec.get(d["id"])
        if sp:
            d["from"], d["to"], d["times"] = sp["from"], sp["to"], sp["times"]
            d["label"] = f'{sp["from"]} → {sp["to"]}'
            if sp.get("note"):
                d["timesNote"] = sp["note"]
        else:
            d.setdefault("times", [])
        d.pop("sub", None)
    return route


def main(paths):
    if not paths:
        raise SystemExit(__doc__)
    manual = json.loads((ROOT / "data" / "manual.json").read_text("utf-8"))
    paths = sorted(Path(p) for p in paths)
    sibona = [p for p in paths if p.stem.endswith("_-_Wonosari")]
    kmz_routes = [build_route(p, PALETTE[i % len(PALETTE)]) for i, p in enumerate(sibona)]
    k = ROOT / "kmz"
    kmz_routes = (
        build_sleman(k / "sleman-sibulan.kmz")
        + kmz_routes
        + build_bantul(k / "bantul-jalur-1.kmz", k / "bantul-halte.kmz")
        + build_kulonprogo(k / "kulonprogo-rute-b.kmz", k / "kulonprogo-halte.kmz")
        + build_transigrak(k / "transigrak-kulonprogo.kmz")
    )
    routes = [apply_schedule(r) for r in manual["routes"] + kmz_routes]
    out = {"services": manual["services"], "routes": routes}
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "routes.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), "utf-8")
    pts = sum(len(d["geometry"]) for r in routes for d in r["directions"])
    print(f"{len(routes)} rute, {pts} titik -> data/routes.json")


if __name__ == "__main__":
    main(sys.argv[1:])

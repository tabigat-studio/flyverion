#!/usr/bin/env python3
"""Builds src/geo/airports.json from OurAirports (public domain): python3 tools/airports/build.py <dir with the CSVs>.

Keeps airports that have at least one open, paved runway of 600 m or more with both end coordinates.
"""
import csv, json, math, pathlib, re, sys

src = pathlib.Path(sys.argv[1])
PAVED = re.compile(r'ASP|CON|PEM|BIT|PAVED|TARMAC', re.I)

def num(v):
    return float(v) if v not in ('', None) else None

runways = {}
for r in csv.DictReader(open(src / 'runways.csv', encoding='utf-8')):
    ends = [num(r[k]) for k in ('le_latitude_deg', 'le_longitude_deg', 'he_latitude_deg', 'he_longitude_deg')]
    if r['closed'] == '1' or None in ends or not PAVED.search(r['surface']) or (num(r['length_ft']) or 0) < 1969:
        continue
    lat1, lon1, lat2, lon2 = ends
    # Reject records whose end points are implausible.
    metres = math.hypot((lat2 - lat1) * 111320, ((lon2 - lon1 + 180) % 360 - 180) * 111320 * math.cos(math.radians(lat1)))
    if not 500 <= metres <= 7000:
        continue
    width = round(max(15, min(80, (num(r['width_ft']) or 150) * 0.3048)))
    runways.setdefault(r['airport_ident'], []).append(
        [r['le_ident'], round(lat1, 6), round(lon1, 6), r['he_ident'], round(lat2, 6), round(lon2, 6), width])

out = []
for a in csv.DictReader(open(src / 'airports.csv', encoding='utf-8')):
    if a['type'] not in ('large_airport', 'medium_airport', 'small_airport') or a['ident'] not in runways:
        continue
    rank = {'large_airport': 0, 'medium_airport': 1, 'small_airport': 2}[a['type']]
    out.append((rank, [a['icao_code'] or a['ident'], a['iata_code'], a['name'], a['municipality'], a['iso_country'],
                       round(float(a['latitude_deg']), 6), round(float(a['longitude_deg']), 6),
                       round(num(a['elevation_ft']) or 0), runways[a['ident']]]))
out.sort(key=lambda x: (x[0], x[1][0]))
target = pathlib.Path(__file__).resolve().parents[2] / 'src/geo/airports.json'
target.write_text(json.dumps([x[1] for x in out], ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
print(len(out), 'airports,', sum(len(x[1][8]) for x in out), 'runways,', target.stat().st_size // 1024, 'KiB')

"""Add 행정동 (administrative dong) to each facility by point-in-polygon on its coordinates.

Boundaries: admdongkor HangJeongDong_ver20261001.geojson (CC BY 4.0; SGIS boundaries,
KOGL Type 1). Stdlib only. Facilities without coordinates, or whose point falls in a
different sigungu name than the facility's own, get no dong (shown as "동 미확인").

Usage: python scripts/assign_dong.py data/facilities.json <HangJeongDong.geojson>
"""
from __future__ import annotations

import json
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from address_dong import extract_dong  # noqa: E402

CELL = 0.05  # grid cell size in degrees for the bounding-box index


def rings_of(geometry: dict) -> list[list[list[list[float]]]]:
    """Return polygons as [outer, hole, hole...] lists of [lon, lat] rings."""
    if geometry["type"] == "Polygon":
        return [geometry["coordinates"]]
    if geometry["type"] == "MultiPolygon":
        return list(geometry["coordinates"])
    return []


def point_in_ring(lon: float, lat: float, ring: list[list[float]]) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > lat) != (yj > lat) and lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-15) + xi:
            inside = not inside
        j = i
    return inside


def point_in_polygons(lon: float, lat: float, polygons) -> bool:
    for poly in polygons:
        if poly and point_in_ring(lon, lat, poly[0]) and not any(point_in_ring(lon, lat, h) for h in poly[1:]):
            return True
    return False


class DongIndex:
    def __init__(self, features: list[dict]):
        self.items = []
        self.names_by_sgg: dict[str, set] = defaultdict(set)
        self.grid: dict[tuple[int, int], list[int]] = defaultdict(list)
        for feature in features:
            props = feature.get("properties") or {}
            polys = rings_of(feature.get("geometry") or {})
            pts = [p for poly in polys for ring in poly[:1] for p in ring]
            if not pts:
                continue
            xs, ys = [p[0] for p in pts], [p[1] for p in pts]
            bbox = (min(xs), min(ys), max(xs), max(ys))
            name = str(props.get("adm_nm", "")).split()[-1] if props.get("adm_nm") else ""
            idx = len(self.items)
            self.items.append((bbox, polys, name, str(props.get("sggnm", "")), str(props.get("adm_cd2", ""))))
            self.names_by_sgg[compact(str(props.get("sggnm", "")))].add(name)
            for gx in range(int(bbox[0] // CELL), int(bbox[2] // CELL) + 1):
                for gy in range(int(bbox[1] // CELL), int(bbox[3] // CELL) + 1):
                    self.grid[(gx, gy)].append(idx)

    def lookup(self, lon: float, lat: float):
        for idx in self.grid.get((int(lon // CELL), int(lat // CELL)), []):
            bbox, polys, name, sggnm, code = self.items[idx]
            if bbox[0] <= lon <= bbox[2] and bbox[1] <= lat <= bbox[3] and point_in_polygons(lon, lat, polys):
                return name, sggnm, code
        return None


def compact(s: str) -> str:
    return "".join(s.split())


def dong_from_address(index: "DongIndex", address: str | None, sigungu: str | None):
    """행정동 from the address text, only when it is unambiguous: the address's legal dong is
    itself a 행정동 name of that sigungu, or maps to exactly one numbered 행정동 (망원동 →
    망원1동 only if 망원2동 does not exist)."""
    legal = extract_dong(address, sigungu)
    if not legal:
        return None
    sg = compact((sigungu or "").replace("(구)", ""))
    names = set()
    for key, vals in index.names_by_sgg.items():
        if sg and (key == sg or key.endswith(sg) or sg.endswith(key)):
            names |= vals
    if legal in names:
        return legal
    base = re.sub(r"동$", "", re.sub(r"\d*가$", "", legal))
    cands = [n for n in names if re.fullmatch(re.escape(base) + r"(제?\d+(·\d+)*)?(동|가)", n)]
    return cands[0] if len(cands) == 1 else None


def main(data_path: str, geojson_path: str) -> int:
    data = json.load(open(data_path, encoding="utf-8"))
    if data.get("format") != "columnar_v1":
        print("FAIL: expected columnar_v1 data")
        return 1
    index = DongIndex(json.load(open(geojson_path, encoding="utf-8"))["features"])
    fields = list(data["fields"])
    if "dong" not in fields:
        fields.append("dong")
    di, lat_i, lon_i, sgg_i = fields.index("dong"), fields.index("latitude"), fields.index("longitude"), fields.index("sigungu")
    addr_i = fields.index("address") if "address" in fields else None
    assigned = by_address = mismatch = no_coord = outside = unresolved = 0
    for row in data["rows"]:
        row.extend([None] * (len(fields) - len(row)))
        lat, lon, sigungu = row[lat_i], row[lon_i], row[sgg_i] or ""
        row[di] = None
        if lat is not None and lon is not None:
            hit = index.lookup(lon, lat)
            if hit:
                name, sggnm, _code = hit
                a, b = compact(sggnm), compact(sigungu).replace("(구)", "")
                # "(구)" marks a pre-reorganisation name (e.g. Incheon 서구(구) -> 검단구/서해구 in 2026);
                # the API lags the boundary change, so those are accepted.
                if not (a and b and "(구)" not in sigungu and not (a in b or b in a or a[:2] == b[:2])):
                    row[di] = name
                    assigned += 1
                    continue
                # The point lies in another sigungu than the facility's address. The owner
                # confirmed (2026-12-09) that the address is right, so the point is dropped:
                # it must not be drawn on the map at the wrong place.
                mismatch += 1
                row[lat_i] = row[lon_i] = None
            else:
                outside += 1
        else:
            no_coord += 1
        # Fallback: the 행정동 named unambiguously by the address text.
        dong = dong_from_address(index, row[addr_i] if addr_i is not None else None, sigungu)
        if dong:
            row[di] = dong
            by_address += 1
        else:
            unresolved += 1
    for row in data["rows"]:
        while row and row[-1] is None:
            row.pop()
    data["fields"] = fields
    meta = data.setdefault("meta", {})
    meta["dong_source"] = "admdongkor HangJeongDong (CC BY 4.0; SGIS boundaries, KOGL Type 1)"
    meta["dong_assigned"] = assigned + by_address
    meta["dong_assigned_by_address"] = by_address
    meta["dong_unassigned"] = unresolved
    meta["coordinates_issues"] = {"no_coordinates": no_coord, "outside_boundaries": outside,
                                  "dropped_sigungu_mismatch": mismatch}
    json.dump(data, open(data_path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(f"DONG: by coordinates {assigned}, by address {by_address}, unresolved {unresolved}; "
          f"no coords {no_coord}, outside {outside}, wrong-sigungu coords dropped {mismatch}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))

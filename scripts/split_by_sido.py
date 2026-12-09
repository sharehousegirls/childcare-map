"""Split data/facilities.json (columnar_v1) into a small index plus one file per 시·도.

The page downloads only data/index.json first (picker tree, per-region summaries,
sido bounding boxes), then the selected 시·도 file. Summaries follow app.js's
buildRegions rules: operating facilities only (정상·재개·blank status); a facility's
waiting count is the reported total, else the age-bucket sum when every bucket is known.

Usage: python scripts/split_by_sido.py data/facilities.json data
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

WORKPLACE_TYPES = ("직장", "협동")
AGE_FIELDS = ["wait_0", "wait_1", "wait_2", "wait_3", "wait_4", "wait_5", "wait_6_plus"]


def is_operating(row: dict) -> bool:
    return row.get("status") in (None, "", "정상", "재개")


def waiting_of(row: dict):
    total = row.get("wait_total")
    if isinstance(total, (int, float)) and total >= 0:
        return total
    ages = [row.get(k) for k in AGE_FIELDS]
    if all(isinstance(v, (int, float)) and v >= 0 for v in ages):
        return sum(ages)
    return None


def region_record(name: str, sido: str, rows: list[dict]) -> dict:
    waits = [w for w in (waiting_of(r) for r in rows) if w is not None]
    n, known = len(rows), len(waits)
    return {
        "name": name,
        "district": sido,
        "facilities": n,
        "waiting": sum(waits) if known else None,
        "waitingFacilities": known,
        "missingWaitlistFacilities": n - known,
        "zero": sum(1 for w in waits if w == 0),
        "waitSum": sum(waits),
        "avg": (sum(waits) / known) if known else None,
        "coverage": (known / n) if n else 0,
        "zeroWaitRate": (sum(1 for w in waits if w == 0) / known) if known else None,
        "waitTotalComplete": n == known,
        # 직장·협동 어린이집 serve employees' / members' children and publish no waitlist.
        "workplaceNoWait": sum(1 for r in rows if waiting_of(r) is None and r.get("type") in WORKPLACE_TYPES),
    }


def main(src: str, out_dir: str) -> int:
    data = json.load(open(src, encoding="utf-8"))
    if data.get("format") != "columnar_v1":
        print("FAIL: expected columnar_v1")
        return 1
    fields = data["fields"]
    rows = [dict(zip(fields, r)) for r in data["rows"]]
    out = Path(out_dir)
    (out / "sido").mkdir(parents=True, exist_ok=True)

    by_sido: dict[str, list[list]] = {}
    for raw, row in zip(data["rows"], rows):
        if row.get("sido"):
            by_sido.setdefault(row["sido"], []).append(raw)

    sidos, regions = [], []
    for i, sido in enumerate(sorted(by_sido), 1):
        key = f"s{i:02d}"
        part = {k: v for k, v in data.items() if k not in ("rows", "count")}
        part.update({"sido": sido, "count": len(by_sido[sido]), "rows": by_sido[sido]})
        (out / "sido" / f"{key}.json").write_text(
            json.dumps(part, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

        srows = [r for r in rows if r.get("sido") == sido and is_operating(r)]
        lats = [r["latitude"] for r in srows if r.get("latitude") is not None]
        lons = [r["longitude"] for r in srows if r.get("longitude") is not None]
        sigungus = {}
        for r in srows:
            sigungus.setdefault(r.get("sigungu") or "", []).append(r)
        tree_children = []
        for sg in sorted(sigungus, key=lambda x: x):
            if not sg:
                continue
            grp = sigungus[sg]
            regions.append(region_record(f"{sido} {sg}", sido, grp))
            dongs: dict[str, int] = {}
            for r in grp:
                if r.get("dong"):
                    dongs[r["dong"]] = dongs.get(r["dong"], 0) + 1
            tree_children.append({"name": sg, "count": len(grp), "dongs": sorted(dongs.items())})
        sidos.append({
            "sido": sido, "file": f"sido/{key}.json", "count": len(srows), "allCount": len(by_sido[sido]),
            "bbox": [min(lats), min(lons), max(lats), max(lons)] if lats else None,
            "sigungus": tree_children,
        })

    index = {
        "source": data.get("source"), "service": data.get("service"), "format": "split_v1",
        "count": data.get("count"), "fields": fields, "meta": data.get("meta", {}),
        "sidos": sidos, "regions": regions,
    }
    (out / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    total = sum(s["allCount"] for s in sidos)
    print(f"SPLIT: {len(sidos)} sido files, {total} rows, {len(regions)} regions, "
          f"index {(out / 'index.json').stat().st_size // 1024} KB")
    return 0 if total == data.get("count") else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2]))

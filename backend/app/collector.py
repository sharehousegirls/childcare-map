"""Collect cpmsapi030 (어린이집별 기본정보 조회) into a static JSON snapshot.

Spec: OpenAPI서비스명세서_030_v1.7 (2026-04-16).
Request params: key (required), arcode (required, 5-digit sigungu code), stcode (optional).

Rules applied here (see docs/api-connection-verified-2026-12-08.md):
- Never log the key, request URL or raw response.
- Missing/blank values stay ``None``; they are never turned into 0.
- Live responses send some tags in UPPERCASE although the spec lists lowercase,
  so tag names are lower-cased before lookup.
- The live response uses ``sigunname`` where the spec says ``sigunguname``; both are accepted.
- Coordinates are kept only when inside Korea's bounding box (la = latitude, lo = longitude).
- Representative name (crrepname) is personal data and is not collected.

Stdlib only so it runs in GitHub Actions without installing packages.
Also supports cpmsapi021 (전국 어린이집 정보조회, spec v1.0: basic fields only;
region names are filled from the requested arcode).
Usage: KOREACHILDCARE_INFO_API=... python backend/app/collector.py --service cpmsapi021 --out data/facilities.json
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date, datetime, timezone
from pathlib import Path

ENDPOINT_TEMPLATE = "https://api.childcare.go.kr/mediate/rest/{s}/{s}/request"

# Daegu sigungu codes (arcode). 27720 = 군위군 (incorporated into Daegu in 2023).
DAEGU_ARCODES = {
    "27110": "중구",
    "27140": "동구",
    "27170": "서구",
    "27200": "남구",
    "27230": "북구",
    "27260": "수성구",
    "27290": "달서구",
    "27710": "달성군",
    "27720": "군위군",
}

SEOUL_ARCODES = {
    "11110": "종로구", "11140": "중구", "11170": "용산구", "11200": "성동구", "11215": "광진구",
    "11230": "동대문구", "11260": "중랑구", "11290": "성북구", "11305": "강북구", "11320": "도봉구",
    "11350": "노원구", "11380": "은평구", "11410": "서대문구", "11440": "마포구", "11470": "양천구",
    "11500": "강서구", "11530": "구로구", "11545": "금천구", "11560": "영등포구", "11590": "동작구",
    "11620": "관악구", "11650": "서초구", "11680": "강남구", "11710": "송파구", "11740": "강동구",
}

# arcode -> (sido, sigungu). cpmsapi021 responses carry no region names, so they come from here.
REGIONS: dict[str, tuple[str, str]] = {
    **{code: ("서울특별시", name) for code, name in SEOUL_ARCODES.items()},
    **{code: ("대구광역시", name) for code, name in DAEGU_ARCODES.items()},
}

SERVICES = {
    # 어린이집별 기본정보 조회 (spec v1.7): waitlist, coordinates, enrolment, source date.
    "cpmsapi030": {"key_env": "CHILDCARE_API", "note": "어린이집별 기본정보 조회"},
    # 전국 어린이집 정보조회 (spec v1.0): ID, name, phone, fax, address, homepage, capacity only.
    "cpmsapi021": {"key_env": "KOREACHILDCARE_INFO_API", "note": "전국 어린이집 정보조회"},
}

WAIT_TAGS = {
    "wait_0": "ew_cnt_00",
    "wait_1": "ew_cnt_01",
    "wait_2": "ew_cnt_02",
    "wait_3": "ew_cnt_03",
    "wait_4": "ew_cnt_04",
    "wait_5": "ew_cnt_05",
    "wait_6_plus": "ew_cnt_m6",
}

# API-level messages from the spec's error table.
API_MESSAGES = {
    "ERROR-100": "required_value_missing",
    "ERROR-200": "server_error",
    "INFO-100": "invalid_key",
    "INFO-200": "no_results",
    "INFO-300": "daily_limit_exceeded",
    "INFO-400": "key_expired",
}
FATAL_CODES = {"INFO-100", "INFO-300", "INFO-400"}

LAT_RANGE = (33.0, 38.7)
LON_RANGE = (124.5, 132.0)

# Generous per-sido bounding boxes (lat_min, lat_max, lon_min, lon_max), matched by name keyword.
# Live data contained Daegu facilities placed at Seoul City Hall (a geocoding fallback),
# so coordinates outside the facility's own sido are discarded.
SIDO_BOXES = [
    ("서울", (37.41, 37.72, 126.76, 127.19)), ("부산", (34.87, 35.40, 128.75, 129.32)),
    ("대구", (35.55, 36.35, 128.30, 128.95)), ("인천", (37.00, 37.98, 124.50, 126.80)),
    ("광주", (35.05, 35.26, 126.64, 127.02)), ("대전", (36.18, 36.50, 127.24, 127.56)),
    ("울산", (35.32, 35.73, 128.95, 129.47)), ("세종", (36.40, 36.74, 127.10, 127.41)),
    ("경기", (36.89, 38.30, 126.37, 127.86)), ("강원", (37.02, 38.62, 127.08, 129.37)),
    ("충청북", (36.00, 37.27, 127.27, 128.66)), ("충청남", (35.97, 37.07, 125.98, 127.65)),
    ("전라북", (35.28, 36.16, 125.90, 127.92)), ("전북", (35.28, 36.16, 125.90, 127.92)),
    ("전라남", (33.90, 35.51, 125.00, 127.90)), ("경상북", (35.56, 37.56, 128.00, 131.90)),
    ("경상남", (34.45, 35.92, 127.56, 129.25)), ("제주", (33.10, 34.00, 126.10, 127.00)),
]
# Seoul City Hall: seen as a default value for facilities elsewhere.
DEFAULT_POINTS = {(37.5665, 126.978)}


def sido_box(sido: str | None) -> tuple[float, float, float, float] | None:
    if not sido:
        return None
    for keyword, box in SIDO_BOXES:
        if keyword in sido:
            return box
    return None


class FatalApiError(Exception):
    """Stop the whole run (bad/expired key, daily limit)."""


def _text(item: ET.Element, *tags: str) -> str | None:
    for tag in tags:
        node = item.find(tag)
        if node is not None:
            value = (node.text or "").strip()
            return value or None
    return None


def to_int(value: str | None) -> int | None:
    if value is None:
        return None
    try:
        number = float(value.replace(",", ""))
    except ValueError:
        return None
    if number < 0 or number != int(number):
        return None
    return int(number)


def to_coord(value: str | None, low: float, high: float) -> float | None:
    if value is None:
        return None
    try:
        number = float(value)
    except ValueError:
        return None
    return number if low <= number <= high else None


def to_iso_date(value: str | None) -> str | None:
    if value is None:
        return None
    digits = value.replace("-", "").strip()
    if len(digits) != 8 or not digits.isdigit():
        return None
    try:
        return date(int(digits[:4]), int(digits[4:6]), int(digits[6:])).isoformat()
    except ValueError:
        return None


def normalize_item(item: ET.Element, arcode: str | None = None) -> dict:
    """Map one <item> (tags already lower-cased) to the frontend row shape."""
    waits = {key: to_int(_text(item, tag)) for key, tag in WAIT_TAGS.items()}
    reported_total = to_int(_text(item, "ew_cnt_tot"))
    age_sum = sum(waits.values()) if all(v is not None for v in waits.values()) else None
    raw_lat, raw_lon = _text(item, "la"), _text(item, "lo")
    lat = to_coord(raw_lat, *LAT_RANGE)
    lon = to_coord(raw_lon, *LON_RANGE)
    flags = []
    if (raw_lat or raw_lon) and (lat is None or lon is None):
        flags.append("coordinate_out_of_range_or_invalid")
    sido_value = _text(item, "sidoname") or REGIONS.get(arcode or "", (None, None))[0]
    box = sido_box(sido_value)
    if lat is not None and lon is not None:
        if (round(lat, 4), round(lon, 4)) in DEFAULT_POINTS and not (sido_value or "").startswith("서울"):
            flags.append("coordinate_default_placeholder")
            lat = lon = None
        elif box and not (box[0] <= lat <= box[1] and box[2] <= lon <= box[3]):
            flags.append("coordinate_outside_sido")
            lat = lon = None
    if lat is None or lon is None:
        lat = lon = None
        flags.append("no_valid_coordinates")
    if reported_total is None and age_sum is None:
        flags.append("waitlist_unknown")
    if reported_total is not None and age_sum is not None and reported_total != age_sum:
        flags.append("waitlist_total_mismatch")
    sido_default, sigungu_default = REGIONS.get(arcode or "", (None, None))
    return {
        "facility_id": _text(item, "stcode"),
        "name": _text(item, "crname"),
        "sido": _text(item, "sidoname") or sido_default,
        "sigungu": _text(item, "sigunname", "sigunguname") or sigungu_default,
        "type": _text(item, "crtypename"),
        "status": _text(item, "crstatusname"),
        "address": _text(item, "craddr"),
        "phone": _text(item, "crtelno", "crtel"),
        "capacity": to_int(_text(item, "crcapat")),
        "enrolled": to_int(_text(item, "crchcnt")),
        "latitude": lat,
        "longitude": lon,
        "data_date": to_iso_date(_text(item, "datastdrdt")),
        # Spec v1.7: crpausebegindt/crpauseenddt (휴지 기간), crabldt (폐지일자).
        "pause_begin": to_iso_date(_text(item, "crpausebegindt")),
        "pause_end": to_iso_date(_text(item, "crpauseenddt")),
        "closed_date": to_iso_date(_text(item, "crabldt")),
        **waits,
        # Provider-reported total is kept separately from the age-bucket sum.
        "wait_total": reported_total,
        "wait_age_sum": age_sum,
        "quality_flags": flags,
    }


def parse_response(body: bytes, arcode: str | None = None) -> tuple[str | None, list[dict]]:
    root = ET.fromstring(body)
    for node in root.iter():
        node.tag = node.tag.lower()
    code = root.findtext(".//errcode")
    code = code.strip() if code else None
    items = [normalize_item(item, arcode) for item in root.iter("item")]
    return code, items


def fetch_arcode(key: str, arcode: str, service: str = "cpmsapi030", timeout: int = 40) -> tuple[str | None, list[dict]]:
    query = urllib.parse.urlencode({"key": key, "arcode": arcode})
    endpoint = ENDPOINT_TEMPLATE.format(s=service)
    request = urllib.request.Request(endpoint + "?" + query, headers={"Accept": "application/xml"})
    last_error = "unknown"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return parse_response(response.read(20_000_000), arcode)
        except urllib.error.HTTPError as exc:
            last_error = f"http_{exc.code}"
            if exc.code < 500:
                break
        except ET.ParseError:
            last_error = "invalid_xml"
            break
        except Exception as exc:  # noqa: BLE001 - never print text (may contain URL)
            last_error = type(exc).__name__
        time.sleep(3 * (attempt + 1))
    raise RuntimeError(last_error)


def is_placeholder(row: dict) -> bool:
    """Development accounts return a dummy item whose fields hold column numbers
    ("01", "02", ... ; stcode "03", crname "04"). Real stcode is 11 digits (spec)
    and a real name is never purely numeric."""
    fid = row.get("facility_id") or ""
    name = row.get("name") or ""
    return not (len(fid) == 11 and fid.isdigit()) or name.isdigit()


def build_snapshot(results: dict[str, dict], collected_at: datetime, service: str = "cpmsapi030") -> dict:
    facilities: list[dict] = []
    seen: set[str] = set()
    duplicates = closed = missing_id = placeholder = 0
    for arcode, result in results.items():
        for row in result.get("items", []):
            fid = row["facility_id"]
            if not fid:
                missing_id += 1
                continue
            if is_placeholder(row):
                placeholder += 1
                continue
            if fid in seen:
                duplicates += 1
                continue
            seen.add(fid)
            if row["status"] == "폐지" or row.get("closed_date"):
                closed += 1
                continue
            row["arcode"] = arcode
            facilities.append(row)
    dates = sorted({f["data_date"] for f in facilities if f["data_date"]})
    return {
        "source": "official_api",
        "service": service,
        "service_name": SERVICES.get(service, {}).get("note"),
        "provider": "한국사회보장정보원 어린이집 정보공개포털",
        "count": len(facilities),
        "facilities": facilities,
        "meta": {
            "collected_at": collected_at.astimezone(timezone.utc).isoformat(),
            "source_data_date": dates[0] if len(dates) == 1 else None,
            "source_data_dates": dates,
            "mixed_source_data_dates": len(dates) > 1,
            "records_with_source_data_date": sum(1 for f in facilities if f["data_date"]),
            "records_without_source_data_date": sum(1 for f in facilities if not f["data_date"]),
            "records_with_coordinates": sum(1 for f in facilities if f["latitude"] is not None),
            "records_with_waitlist": sum(
                1 for f in facilities if f["wait_total"] is not None or f["wait_age_sum"] is not None
            ),
            "excluded_closed": closed,
            "excluded_duplicate_id": duplicates,
            "excluded_missing_id": missing_id,
            "excluded_placeholder": placeholder,
            "regions": {
                arcode: {"name": r["name"], "status": r["status"], "records": len(r.get("items", []))}
                for arcode, r in results.items()
            },
            "fields_available": sorted(
                k for k in ("wait_total", "latitude", "enrolled", "data_date", "type")
                if any(f.get(k) is not None for f in facilities)
            ),
            "account_note": "현재 수집 지역은 서울·대구입니다. 전국 확대를 준비하고 있습니다.",
        },
    }


def compact_row(row: dict) -> dict:
    """Shrink the published JSON: drop null/empty fields (the frontend treats a missing
    field as unknown, never as 0), drop the age-sum when it equals the reported total,
    and round coordinates to ~10 cm."""
    out = {}
    for key, value in row.items():
        if value is None or value == [] or value == "":
            continue
        if key == "wait_age_sum" and value == row.get("wait_total"):
            continue
        if key in ("latitude", "longitude"):
            value = round(value, 6)
        out[key] = value
    return out


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="data/facilities.json")
    parser.add_argument("--service", default="cpmsapi021", choices=sorted(SERVICES))
    parser.add_argument("--key-env", default=None)
    args = parser.parse_args(argv)
    args.key_env = args.key_env or SERVICES[args.service]["key_env"]

    key = os.environ.get(args.key_env, "").strip()
    if not key:
        print(f"BLOCKED: environment variable {args.key_env} is empty.")
        return 1

    results: dict[str, dict] = {}
    try:
        for arcode, (sido, name) in REGIONS.items():
            name = f"{sido} {name}"
            try:
                code, items = fetch_arcode(key, arcode, args.service)
            except RuntimeError as exc:
                results[arcode] = {"name": name, "status": f"request_failed:{exc}", "items": []}
                print(f"{arcode} {name}: request failed ({exc})")
                continue
            if code and code in FATAL_CODES:
                raise FatalApiError(f"{code} {API_MESSAGES[code]}")
            status = API_MESSAGES.get(code, code) if code else "ok"
            results[arcode] = {"name": name, "status": status, "items": items}
            print(f"{arcode} {name}: {status}, {len(items)} records")
            time.sleep(0.5)
    except FatalApiError as exc:
        print(f"FAIL: {exc}. Existing snapshot left unchanged.")
        return 1

    snapshot = build_snapshot(results, datetime.now(timezone.utc), args.service)
    if snapshot["count"] == 0:
        meta = snapshot["meta"]
        if meta["excluded_placeholder"]:
            print(f"FAIL: only placeholder/test records received ({meta['excluded_placeholder']}); "
                  "a development account does not return real cpmsapi030 data. Snapshot left unchanged.")
        else:
            print("FAIL: no usable records. Existing snapshot left unchanged.")
        return 1

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    published = dict(snapshot, facilities=[compact_row(r) for r in snapshot["facilities"]])
    out.write_text(json.dumps(published, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    meta = snapshot["meta"]
    print(
        f"PASS: {snapshot['count']} facilities written; coordinates {meta['records_with_coordinates']}, "
        f"waitlist known {meta['records_with_waitlist']}, source dates {meta['source_data_dates']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

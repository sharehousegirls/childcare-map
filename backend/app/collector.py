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
Usage: CHILDCARE_API=... python backend/app/collector.py --out data/facilities.json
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

ENDPOINT = "https://api.childcare.go.kr/mediate/rest/cpmsapi030/cpmsapi030/request"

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


def normalize_item(item: ET.Element) -> dict:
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
    if lat is None or lon is None:
        lat = lon = None
        flags.append("no_valid_coordinates")
    if reported_total is None and age_sum is None:
        flags.append("waitlist_unknown")
    if reported_total is not None and age_sum is not None and reported_total != age_sum:
        flags.append("waitlist_total_mismatch")
    return {
        "facility_id": _text(item, "stcode"),
        "name": _text(item, "crname"),
        "sido": _text(item, "sidoname"),
        "sigungu": _text(item, "sigunname", "sigunguname"),
        "type": _text(item, "crtypename"),
        "status": _text(item, "crstatusname"),
        "address": _text(item, "craddr"),
        "phone": _text(item, "crtelno"),
        "capacity": to_int(_text(item, "crcapat")),
        "enrolled": to_int(_text(item, "crchcnt")),
        "latitude": lat,
        "longitude": lon,
        "data_date": to_iso_date(_text(item, "datastdrdt")),
        **waits,
        # Provider-reported total is kept separately from the age-bucket sum.
        "wait_total": reported_total,
        "wait_age_sum": age_sum,
        "quality_flags": flags,
    }


def parse_response(body: bytes) -> tuple[str | None, list[dict]]:
    root = ET.fromstring(body)
    for node in root.iter():
        node.tag = node.tag.lower()
    code = root.findtext(".//errcode")
    code = code.strip() if code else None
    items = [normalize_item(item) for item in root.iter("item")]
    return code, items


def fetch_arcode(key: str, arcode: str, timeout: int = 40) -> tuple[str | None, list[dict]]:
    query = urllib.parse.urlencode({"key": key, "arcode": arcode})
    request = urllib.request.Request(ENDPOINT + "?" + query, headers={"Accept": "application/xml"})
    last_error = "unknown"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return parse_response(response.read(20_000_000))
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


def build_snapshot(results: dict[str, dict], collected_at: datetime) -> dict:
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
            if row["status"] == "폐지":
                closed += 1
                continue
            row["arcode"] = arcode
            facilities.append(row)
    dates = sorted({f["data_date"] for f in facilities if f["data_date"]})
    return {
        "source": "official_api",
        "service": "cpmsapi030",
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
            "account_note": "개발계정 응답은 시군구별 일부 시설만 포함될 수 있어 전체 현황이 아닙니다.",
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="data/facilities.json")
    parser.add_argument("--key-env", default="CHILDCARE_API")
    args = parser.parse_args(argv)

    key = os.environ.get(args.key_env, "").strip()
    if not key:
        print(f"BLOCKED: environment variable {args.key_env} is empty.")
        return 1

    results: dict[str, dict] = {}
    try:
        for arcode, name in DAEGU_ARCODES.items():
            try:
                code, items = fetch_arcode(key, arcode)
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

    snapshot = build_snapshot(results, datetime.now(timezone.utc))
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
    out.write_text(json.dumps(snapshot, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    meta = snapshot["meta"]
    print(
        f"PASS: {snapshot['count']} facilities written; coordinates {meta['records_with_coordinates']}, "
        f"waitlist known {meta['records_with_waitlist']}, source dates {meta['source_data_dates']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

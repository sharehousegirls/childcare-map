"""Build the nationwide sigungu (arcode) list from admdongkor's index (CC BY 4.0,
boundaries from SGIS under KOGL Type 1). Runs in GitHub Actions (needs pandas+pyarrow).

Usage: python scripts/build_arcodes.py <path-to-admdongkor/_index.parquet> backend/app/arcodes.json
The childcare API's arcode is the 5-digit sigungu code (it equals the first five digits of
each facility's stcode), so codes are validated by the collector: INFO-200 just means no data.
"""
import json
import sys

import pandas as pd

src, out = sys.argv[1], sys.argv[2]
df = pd.read_parquet(src)
print("COLUMNS:", list(df.columns))
print("LEVELS:", df["level"].value_counts().to_dict() if "level" in df else "n/a")
latest = sorted(df["version_key"].astype(str).unique())[-1]
print("LATEST VERSION:", latest)
cur = df[df["version_key"].astype(str) == latest]
sgg = cur[cur["level"].astype(str).str.lower().isin(["sgg", "sigungu"])].copy()
print("SGG ROWS:", len(sgg))
print(sgg.head(5).to_string())
codes = {}
for _, r in sgg.iterrows():
    code = str(r["code"]).strip()[:5]
    if len(code) == 5 and code.isdigit():
        codes[code] = {"sido": str(r.get("sidonm") or "").strip(), "sigungu": str(r.get("name") or "").strip()}
print("UNIQUE CODES:", len(codes))

# The childcare system still files some facilities under older sigungu codes
# (e.g. 여주군, 당진군), so every historical sgg code is probed too. Names come from the
# most recent version in which each code existed; the API's own names are used for display.
legacy = {}
allsgg = df[df["level"].astype(str).str.lower() == "sgg"].sort_values("version_key")
for _, r in allsgg.iterrows():
    code = str(r["code"]).strip()[:5]
    if len(code) == 5 and code.isdigit() and code not in codes:
        legacy[code] = {"sido": str(r.get("sidonm") or "").strip(), "sigungu": str(r.get("name") or "").strip(),
                        "last_seen": str(r["version_key"])}
print("LEGACY CODES:", len(legacy))
# Keep the classification learned by the collector (active_legacy / legacy_no_data).
try:
    prev = json.load(open(out, encoding="utf-8"))
except (OSError, ValueError):
    prev = {}
json.dump({"source": "admdongkor (CC BY 4.0; SGIS boundaries, KOGL Type 1)", "version": latest,
           "codes": dict(sorted(codes.items())), "legacy_codes": dict(sorted(legacy.items())),
           "active_legacy": [c for c in prev.get("active_legacy", []) if c in legacy],
           "legacy_no_data": [c for c in prev.get("legacy_no_data", []) if c in legacy]},
          open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=0)

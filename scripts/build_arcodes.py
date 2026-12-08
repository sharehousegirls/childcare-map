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
json.dump({"source": "admdongkor (CC BY 4.0; SGIS boundaries, KOGL Type 1)", "version": latest,
           "codes": dict(sorted(codes.items()))}, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=0)

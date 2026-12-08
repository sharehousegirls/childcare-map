import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


class SplitTests(unittest.TestCase):
    def test_split_counts_and_summaries(self):
        fields = ["facility_id", "name", "sido", "sigungu", "status", "wait_total", "latitude", "longitude", "dong"]
        rows = [
            ["27110000001", "A", "대구광역시", "중구", "정상", 3, 35.86, 128.59, "남산1동"],
            ["27110000002", "B", "대구광역시", "중구", "휴지", None, 35.87, 128.6, "남산2동"],
            ["11110000001", "C", "서울특별시", "종로구", "정상", None, 37.57, 126.98, "사직동"],
        ]
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "facilities.json"
            src.write_text(json.dumps({"source": "official_api", "format": "columnar_v1", "count": 3,
                                       "fields": fields, "rows": rows, "meta": {}}), encoding="utf-8")
            r = subprocess.run([sys.executable, str(ROOT / "scripts/split_by_sido.py"), str(src), tmp],
                               capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            idx = json.loads((Path(tmp) / "index.json").read_text(encoding="utf-8"))
            daegu = next(s for s in idx["sidos"] if s["sido"] == "대구광역시")
            self.assertEqual((daegu["count"], daegu["allCount"]), (1, 2))  # 휴지 excluded from operating count
            self.assertEqual(daegu["sigungus"][0]["dongs"], [["남산1동", 1]])
            jung = next(x for x in idx["regions"] if x["name"] == "대구광역시 중구")
            self.assertEqual((jung["waiting"], jung["waitingFacilities"]), (3, 1))
            jongno = next(x for x in idx["regions"] if x["name"] == "서울특별시 종로구")
            self.assertIsNone(jongno["waiting"])
            part = json.loads((Path(tmp) / daegu["file"]).read_text(encoding="utf-8"))
            self.assertEqual(len(part["rows"]), 2)


if __name__ == "__main__":
    unittest.main()

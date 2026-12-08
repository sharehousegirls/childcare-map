import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.collector import PUBLISHED_FIELDS, build_snapshot, compact_row, parse_response, to_columnar, to_int, to_iso_date

SAMPLE = """<response><item>
<sidoname>대구광역시</sidoname><sigunname>중구</sigunname><stcode>27110000001</stcode>
<crname>테스트어린이집</crname><crtypename>민간</crtypename><crstatusname>정상</crstatusname>
<craddr>대구광역시 중구 예시로 1</craddr><crcapat>40</crcapat><crchcnt>35</crchcnt>
<la>35.8691</la><lo>128.6060</lo><datastdrdt>20261201</datastdrdt>
<crrepname>홍길동</crrepname>
<EW_CNT_00>0</EW_CNT_00><EW_CNT_01>4</EW_CNT_01><EW_CNT_02>5</EW_CNT_02><EW_CNT_03>2</EW_CNT_03>
<EW_CNT_04>3</EW_CNT_04><EW_CNT_05>2</EW_CNT_05><EW_CNT_M6>2</EW_CNT_M6><EW_CNT_TOT>18</EW_CNT_TOT>
</item></response>""".encode("utf-8")

BLANK_WAIT = """<response><item>
<stcode>27110000002</stcode><crname>빈값어린이집</crname><crstatusname>정상</crstatusname>
<la>47.59</la><lo>137.06</lo>
<EW_CNT_00></EW_CNT_00><EW_CNT_TOT></EW_CNT_TOT>
</item></response>""".encode("utf-8")


class CollectorTests(unittest.TestCase):
    def test_uppercase_waitlist_tags_are_read(self):
        code, items = parse_response(SAMPLE)
        self.assertIsNone(code)
        row = items[0]
        self.assertEqual(row["wait_total"], 18)
        self.assertEqual(row["wait_age_sum"], 18)
        self.assertEqual(row["wait_0"], 0)
        self.assertEqual(row["sigungu"], "중구")
        self.assertEqual(row["data_date"], "2026-12-01")
        self.assertAlmostEqual(row["latitude"], 35.8691)
        self.assertEqual(row["quality_flags"], [])

    def test_representative_name_not_collected(self):
        _, items = parse_response(SAMPLE)
        self.assertNotIn("홍길동", str(items[0]))

    def test_blank_waitlist_stays_unknown_not_zero(self):
        _, items = parse_response(BLANK_WAIT)
        row = items[0]
        self.assertIsNone(row["wait_total"])
        self.assertIsNone(row["wait_0"])
        self.assertIn("waitlist_unknown", row["quality_flags"])

    def test_coordinates_outside_korea_are_dropped(self):
        _, items = parse_response(BLANK_WAIT)
        self.assertIsNone(items[0]["latitude"])
        self.assertIsNone(items[0]["longitude"])
        self.assertIn("coordinate_out_of_range_or_invalid", items[0]["quality_flags"])

    def test_error_envelope_code_is_returned(self):
        code, items = parse_response(b"<response><errcode>INFO-200</errcode><errmsg>x</errmsg></response>")
        self.assertEqual(code, "INFO-200")
        self.assertEqual(items, [])

    def test_number_and_date_parsing(self):
        self.assertIsNone(to_int(None))
        self.assertIsNone(to_int("-1"))
        self.assertIsNone(to_int("abc"))
        self.assertEqual(to_int("1,200"), 1200)
        self.assertIsNone(to_iso_date("20261340"))

    def test_snapshot_dedupes_and_excludes_closed(self):
        _, a = parse_response(SAMPLE)
        _, b = parse_response(SAMPLE)
        closed = dict(a[0], facility_id="27110000009", status="폐지")
        results = {"27110": {"name": "중구", "status": "ok", "items": a + b + [closed]}}
        snap = build_snapshot(results, datetime(2026, 12, 8, tzinfo=timezone.utc))
        self.assertEqual(snap["count"], 2)  # closed rows are kept for the status filter
        self.assertEqual(snap["meta"]["excluded_duplicate_id"], 1)
        self.assertEqual(snap["meta"]["closed_records"], 1)
        self.assertEqual(snap["meta"]["source_data_date"], "2026-12-01")


    def test_development_placeholder_record_is_rejected(self):
        dummy = ("<response><item><sidoname>01</sidoname><sigunname>02</sigunname><stcode>03</stcode>"
                 "<crname>04</crname><crcapat>17</crcapat></item></response>").encode()
        _, items = parse_response(dummy)
        snap = build_snapshot({"27110": {"name": "중구", "status": "ok", "items": items}},
                              datetime(2026, 12, 8, tzinfo=timezone.utc))
        self.assertEqual(snap["count"], 0)
        self.assertEqual(snap["meta"]["excluded_placeholder"], 1)


    def test_cpmsapi021_basic_record_gets_region_from_arcode(self):
        body = ("<response><item><stcode>27290000123</stcode><crname>달서어린이집</crname>"
                "<crtel>053-000-0000</crtel><craddr>대구광역시 달서구 예시로</craddr><crcapat>39</crcapat>"
                "</item></response>").encode()
        _, items = parse_response(body, "27290")
        row = items[0]
        self.assertEqual((row["sido"], row["sigungu"]), ("대구광역시", "달서구"))
        self.assertEqual(row["phone"], "053-000-0000")
        self.assertEqual(row["capacity"], 39)
        self.assertIsNone(row["wait_total"])
        self.assertIsNone(row["latitude"])
        snap = build_snapshot({"27290": {"name": "대구 달서구", "status": "ok", "items": items}},
                              datetime(2026, 12, 8, tzinfo=timezone.utc), "cpmsapi021")
        self.assertEqual(snap["count"], 1)
        self.assertEqual(snap["service"], "cpmsapi021")
        self.assertNotIn("wait_total", snap["meta"]["fields_available"])


    def test_coordinates_outside_own_sido_are_dropped(self):
        body = ("<response><item><sidoname>대구광역시</sidoname><sigunname>동구</sigunname>"
                "<stcode>27140000001</stcode><crname>동구어린이집</crname>"
                "<la>37.5665</la><lo>126.978</lo></item>"
                "<item><sidoname>서울특별시</sidoname><sigunname>은평구</sigunname>"
                "<stcode>11380000001</stcode><crname>은평어린이집</crname>"
                "<la>38.2736</la><lo>126.1235</lo></item>"
                "<item><sidoname>서울특별시</sidoname><sigunname>중구</sigunname>"
                "<stcode>11140000001</stcode><crname>중구어린이집</crname>"
                "<la>37.5665</la><lo>126.978</lo></item></response>").encode()
        _, items = parse_response(body)
        self.assertIsNone(items[0]["latitude"])
        self.assertIn("coordinate_default_placeholder", items[0]["quality_flags"])
        self.assertIsNone(items[1]["latitude"])
        self.assertIn("coordinate_outside_sido", items[1]["quality_flags"])
        self.assertAlmostEqual(items[2]["latitude"], 37.5665)  # a real Seoul point is kept

    def test_compact_row_drops_nulls_but_keeps_zero(self):
        _, items = parse_response(SAMPLE)
        row = compact_row(items[0])
        self.assertEqual(row["wait_0"], 0)
        self.assertNotIn("wait_age_sum", row)
        self.assertNotIn("quality_flags", row)
        self.assertNotIn("phone", row)


    def test_pause_dates_kept_and_closed_date_excluded(self):
        body = ("<response><item><stcode>27110000011</stcode><crname>휴지어린이집</crname>"
                "<crstatusname>휴지</crstatusname><crpausebegindt>20261101</crpausebegindt>"
                "<crpauseenddt>20270228</crpauseenddt></item>"
                "<item><stcode>27110000012</stcode><crname>폐지어린이집</crname>"
                "<crstatusname></crstatusname><crabldt>20261130</crabldt></item></response>").encode()
        _, items = parse_response(body, "27110")
        self.assertEqual(items[0]["pause_begin"], "2026-11-01")
        self.assertEqual(items[0]["pause_end"], "2027-02-28")
        snap = build_snapshot({"27110": {"name": "중구", "status": "ok", "items": items}},
                              datetime(2026, 12, 8, tzinfo=timezone.utc))
        self.assertEqual(snap["count"], 2)
        self.assertEqual(snap["meta"]["closed_records"], 1)


    def test_columnar_output_roundtrip(self):
        _, items = parse_response(SAMPLE)
        snap = build_snapshot({"27110": {"name": "중구", "status": "ok", "items": items}},
                              datetime(2026, 12, 8, tzinfo=timezone.utc))
        pub = to_columnar(snap)
        self.assertEqual(pub["format"], "columnar_v1")
        self.assertNotIn("facilities", pub)
        row = dict(zip(pub["fields"], pub["rows"][0]))
        self.assertEqual(row["wait_total"], 18)
        self.assertEqual(row["wait_0"], 0)
        self.assertEqual(len(pub["rows"]), pub["count"])
        self.assertLessEqual(len(pub["rows"][0]), len(PUBLISHED_FIELDS))


if __name__ == "__main__":
    unittest.main()

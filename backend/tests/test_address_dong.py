import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from address_dong import extract_dong  # noqa: E402
from assign_dong import DongIndex, dong_from_address  # noqa: E402


def square(lon, lat, d=0.01):
    return {"type": "Polygon", "coordinates": [[[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d], [lon, lat]]]}


FEATURES = [
    {"properties": {"adm_nm": "서울특별시 마포구 망원1동", "sggnm": "마포구"}, "geometry": square(126.90, 37.55)},
    {"properties": {"adm_nm": "서울특별시 마포구 망원2동", "sggnm": "마포구"}, "geometry": square(126.91, 37.55)},
    {"properties": {"adm_nm": "서울특별시 마포구 서교동", "sggnm": "마포구"}, "geometry": square(126.92, 37.55)},
    {"properties": {"adm_nm": "대구광역시 중구 대신동", "sggnm": "중구"}, "geometry": square(128.58, 35.86)},
    {"properties": {"adm_nm": "대구광역시 중구 남산1동", "sggnm": "중구"}, "geometry": square(128.59, 35.86)},
]


class AddressDongTests(unittest.TestCase):
    def setUp(self):
        self.index = DongIndex(FEATURES)

    def test_extract_legal_dong(self):
        self.assertEqual(extract_dong("서울특별시 마포구 월드컵로 1 (서교동)", "마포구"), "서교동")
        self.assertEqual(extract_dong("경기도 가평군 가평읍 문화로 1", "가평군"), "가평읍")
        self.assertIsNone(extract_dong("서울특별시 마포구 월드컵로 1 (101동 2층)", "마포구"))
        self.assertIsNone(extract_dong(None, "마포구"))

    def test_exact_admin_name(self):
        self.assertEqual(dong_from_address(self.index, "서울특별시 마포구 월드컵로 1 (서교동)", "마포구"), "서교동")

    def test_ambiguous_numbered_dongs_stay_unknown(self):
        self.assertIsNone(dong_from_address(self.index, "서울특별시 마포구 망원로 1 (망원동)", "마포구"))

    def test_single_numbered_dong(self):
        self.assertEqual(dong_from_address(self.index, "대구광역시 중구 명륜로 1 (남산동)", "중구"), "남산1동")

    def test_unknown_when_address_names_no_dong(self):
        self.assertIsNone(dong_from_address(self.index, "대구광역시 중구 달구벌대로 1", "중구"))


if __name__ == "__main__":
    unittest.main()

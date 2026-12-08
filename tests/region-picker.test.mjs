import test from "node:test";
import assert from "node:assert/strict";
import {
  buildRegionTree, dongSelectionValue, matchesSelection, parseSelection, regionLevel, selectionLabel, shortSidoName, sidoSelectionValue,
} from "../region-picker.mjs";

const rows = [
  { sido: "서울특별시", sigungu: "종로구", region: "서울특별시 종로구", dong: "사직동" },
  { sido: "서울특별시", sigungu: "강남구", region: "서울특별시 강남구" },
  { sido: "서울특별시", sigungu: "강남구", region: "서울특별시 강남구" },
  { sido: "대구광역시", sigungu: "중구", region: "대구광역시 중구" },
  { sido: "경상남도", sigungu: "창원시 성산구", region: "경상남도 창원시 성산구" },
  { sigungu: "시도없음" },
];

test("regionLevel separates metropolitan cities from provinces", () => {
  assert.equal(regionLevel("서울특별시"), "city");
  assert.equal(regionLevel("대구광역시"), "city");
  assert.equal(regionLevel("세종특별자치시"), "city");
  assert.equal(regionLevel("경상남도"), "province");
  assert.equal(regionLevel("제주특별자치도"), "province");
});

test("buildRegionTree groups sido and counts sigungu", () => {
  const tree = buildRegionTree(rows);
  assert.deepEqual(tree.city.map(e => e.sido), ["대구광역시", "서울특별시"]);
  assert.deepEqual(tree.province.map(e => e.sido), ["경상남도"]);
  const seoul = tree.city.find(e => e.sido === "서울특별시");
  assert.equal(seoul.count, 3);
  assert.deepEqual(seoul.sigungus.map(s => [s.name, s.count]), [["강남구", 2], ["종로구", 1]]);
  assert.equal(seoul.label, "서울");
});

test("rows without sido are skipped and bad input rejected", () => {
  assert.equal(buildRegionTree([{ sigungu: "x" }]).city.length, 0);
  assert.throws(() => buildRegionTree(null), TypeError);
});

test("matchesSelection handles all, sido and exact region", () => {
  assert.equal(matchesSelection("all", "서울특별시 종로구", "서울특별시"), true);
  assert.equal(matchesSelection(sidoSelectionValue("서울특별시"), "서울특별시 종로구", "서울특별시"), true);
  assert.equal(matchesSelection(sidoSelectionValue("서울특별시"), "대구광역시 중구", "대구광역시"), false);
  assert.equal(matchesSelection(sidoSelectionValue("대구광역시"), "대구광역시 중구", ""), true);
  assert.equal(matchesSelection("서울특별시 종로구", "서울특별시 종로구", "서울특별시"), true);
  assert.equal(matchesSelection("서울특별시 종로구", "서울특별시 중구", "서울특별시"), false);
});

test("selection parsing and labels", () => {
  assert.deepEqual(parseSelection(""), { kind: "all" });
  assert.equal(selectionLabel("sido:대구광역시"), "대구광역시 전체");
  assert.equal(selectionLabel("all"), "전체 지역");
  assert.equal(shortSidoName("경상북도"), "경북");
  assert.equal(shortSidoName("알수없음"), "알수없음");
});

test("dong level: tree, selection and matching", () => {
  const tree = buildRegionTree(rows);
  const jongno = tree.city.find(e => e.sido === "서울특별시").sigungus.find(s => s.name === "종로구");
  assert.deepEqual(jongno.dongs, [{ name: "사직동", count: 1 }]);
  const sel = dongSelectionValue("서울특별시 종로구", "사직동");
  assert.deepEqual(parseSelection(sel), { kind: "dong", region: "서울특별시 종로구", dong: "사직동" });
  assert.equal(matchesSelection(sel, "서울특별시 종로구", "서울특별시", "사직동"), true);
  assert.equal(matchesSelection(sel, "서울특별시 종로구", "서울특별시", "청운효자동"), false);
  assert.equal(matchesSelection(sel, "서울특별시 종로구", "서울특별시", null), false);
  assert.equal(matchesSelection(sel, "서울특별시 종로구", "서울특별시"), true); // region record
  assert.equal(selectionLabel(sel), "서울특별시 종로구 사직동");
});

test("sigungu and dong kinds group chips", async () => {
  const { sigunguKind, dongKind, groupByKind } = await import("../region-picker.mjs");
  assert.equal(sigunguKind("종로구"), "구");
  assert.equal(sigunguKind("서구(구)"), "구");
  assert.equal(sigunguKind("달성군"), "군");
  assert.equal(sigunguKind("포항시"), "시");
  assert.equal(sigunguKind("청주시 서원구"), "시");
  assert.equal(sigunguKind("수원시장안구"), "시");
  assert.equal(dongKind("남산동"), "동");
  assert.equal(dongKind("신문로2가"), "동");
  assert.equal(dongKind("가평읍"), "읍");
  assert.equal(dongKind("상면"), "면");
  const g = groupByKind(["달성군", "중구", "동구"], sigunguKind, ["구", "시", "군"]);
  assert.deepEqual(g.map(x => [x.kind, x.items]), [["구", ["중구", "동구"]], ["군", ["달성군"]]]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { naverMapUrl, kakaoMapUrl, searchQuery } from "../maplinks.mjs";

const f = { name: "미키어린이집", region: "강원특별자치도 강릉시", latitude: 37.76, longitude: 128.9 };

test("naver search uses region and name", () => {
  assert.equal(searchQuery(f), "강원특별자치도 강릉시 미키어린이집");
  assert.equal(naverMapUrl(f), "https://map.naver.com/p/search/" + encodeURIComponent("강원특별자치도 강릉시 미키어린이집"));
});

test("kakao pins exact coordinates when present", () => {
  assert.equal(kakaoMapUrl(f), "https://map.kakao.com/link/map/" + encodeURIComponent("미키어린이집") + ",37.76,128.9");
});

test("kakao falls back to search without valid coordinates", () => {
  for (const g of [{ ...f, latitude: null }, { ...f, latitude: 0, longitude: 0 }, { ...f, latitude: "x" }]) {
    assert.match(kakaoMapUrl(g), /^https:\/\/map\.kakao\.com\/\?q=/);
  }
});

test("commas in names do not break the kakao pin link", () => {
  assert.ok(!decodeURIComponent(kakaoMapUrl({ ...f, name: "A,B" }).split("/link/map/")[1]).startsWith("A,B"));
});

import { naverAppUrl, kakaoAppUrl, isPhone } from "../maplinks.mjs";
test("app deep links and phone detection", () => {
  assert.match(naverAppUrl(f, "site"), /^nmap:\/\/search\?query=.+&appname=site$/);
  assert.match(kakaoAppUrl(f), /^kakaomap:\/\/search\?q=.+&p=37\.76,128\.9$/);
  assert.match(kakaoAppUrl({ ...f, latitude: null }), /^kakaomap:\/\/search\?q=[^&]+$/);
  assert.equal(isPhone("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)"), true);
  assert.equal(isPhone("Mozilla/5.0 (Windows NT 10.0)"), false);
});

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { romanize, waitText, summarize, esc, build } from "../scripts/build_region_pages.mjs";

test("romanized slugs are ascii and distinct", () => {
  assert.equal(romanize("경기도 화성시 동탄구"), "gyeonggido-hwaseongsi-dongtangu");
  assert.equal(romanize("서울특별시 강남구"), "seoulteukbyeolsi-gangnamgu");
  assert.match(romanize("세종특별자치시 세종시"), /^[a-z0-9-]+$/);
});

test("wait text follows the site's rules", () => {
  assert.equal(waitText({ wait_total: 12, type: "민간" }), "대기 12명");
  assert.equal(waitText({ wait_total: null, type: "민간" }), "대기 없음");
  assert.equal(waitText({ wait_total: null, type: "직장" }), "대기 비공개");
  assert.equal(waitText({ wait_total: 0, type: "국공립" }), "대기 없음");
});

test("summary counts and age-specific waitlists", () => {
  const s = summarize([
    { type: "국공립", wait_total: 3, wait_0: 1, wait_1: 2, wait_2: 0 },
    { type: "직장", wait_total: null, wait_0: null, wait_1: 1 },
    { type: "민간", wait_total: null, wait_0: 4, wait_1: null },
  ]);
  assert.deepEqual([s.total, s.waiting, s.withWait, s.noWait, s.hidden], [3, 3, 1, 1, 1]);
  assert.equal(s.typeList[0][0], "국공립");
  assert.deepEqual(s.ages.slice(0, 2), [
    { label: "0세", total: 5, facilities: 2 },
    { label: "1세", total: 3, facilities: 2 },
  ]);
});

test("html is escaped", () => {
  assert.equal(esc(`<a href="x">&'`), "&lt;a href=&quot;x&quot;&gt;&amp;&#39;");
});

test("build makes one page per region with a unique url and a sitemap", () => {
  const out = mkdtempSync(join(tmpdir(), "rp-"));
  const r = build(new URL("..", import.meta.url).pathname, out, "t");
  const files = readdirSync(join(out, "region")).filter((f) => f !== "index.html");
  assert.equal(files.length, r.pages);
  assert.ok(r.pages > 200);
  const sm = readFileSync(join(out, "sitemap.xml"), "utf8");
  assert.equal((sm.match(/<loc>/g) || []).length, r.urls);
  const one = readFileSync(join(out, "region", files[0]), "utf8");
  assert.match(one, /<title>.+ 어린이집 입소 대기 현황 \| 어린이집 지도<\/title>/);
  assert.match(one, /application\/ld\+json/);
});

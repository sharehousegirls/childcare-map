import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { todayKst, isOpenOn, buildWorkplaceLookup } from "../workplace.mjs";

const wp = JSON.parse(readFileSync(new URL("../content/workplace-daycares.json", import.meta.url)));
const open = JSON.parse(readFileSync(new URL("../content/regional-open.json", import.meta.url)));

test("todayKst uses Korean date", () => {
  assert.equal(todayKst(new Date("2026-12-09T15:30:00Z")), "2026-12-10");
  assert.equal(todayKst(new Date("2026-12-09T14:59:00Z")), "2026-12-09");
});

test("isOpenOn includes both ends and rejects bad items", () => {
  const it = { start: "2026-12-01", end: "2026-12-14" };
  assert.equal(isOpenOn(it, "2026-12-01"), true);
  assert.equal(isOpenOn(it, "2026-12-14"), true);
  assert.equal(isOpenOn(it, "2026-12-15"), false);
  assert.equal(isOpenOn(it, "2026-11-30"), false);
  assert.equal(isOpenOn({}, "2026-12-01"), false);
  assert.equal(isOpenOn(null, "2026-12-01"), false);
});

test("content files are well formed", () => {
  assert.ok(Object.keys(wp.ids).length > 1000);
  for (const [id, d] of Object.entries(wp.ids)) {
    assert.match(id, /^\d{11}$/);
    assert.match(d, /^\d{4}-\d{2}-\d{2}$/);
  }
  assert.ok(open.url.startsWith("https://"));
  for (const it of open.items) {
    assert.match(it.facility_id, /^\d{11}$/);
    assert.match(it.start, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(it.end, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(it.start <= it.end);
    assert.ok(it.name && it.ages);
  }
});

test("lookup hides expired 지역개방 items", () => {
  const lk = buildWorkplaceLookup(wp, open, "2026-12-09");
  assert.equal(lk.workplaceLoaded, true);
  assert.equal(lk.open.size, 11);
  const later = buildWorkplaceLookup(wp, open, "2027-01-05");
  assert.ok(later.open.size < 11);
  const none = buildWorkplaceLookup(null, null, "2026-12-09");
  assert.equal(none.workplaceLoaded, false);
  assert.equal(none.open.size, 0);
});

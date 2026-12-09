import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateFeedback, buildPayload, TITLE_MAX, BODY_MAX } from "../feedback.mjs";
import { handleFeedback } from "../src/worker.js";
import { safeText, rowsFromWrangler, buildDigest } from "../scripts/feedback_digest.mjs";

test("title only, content only and both are accepted", () => {
  assert.equal(validateFeedback("정렬 기능", "").ok, true);
  assert.equal(validateFeedback("", "정원순 정렬이 있으면 좋겠어요").ok, true);
  assert.equal(validateFeedback("제목", "내용").ok, true);
});

test("empty and too long input is rejected", () => {
  assert.equal(validateFeedback("  ", "\n").ok, false);
  assert.equal(validateFeedback("가".repeat(TITLE_MAX + 1), "").ok, false);
  assert.equal(validateFeedback("", "가".repeat(BODY_MAX + 1)).ok, false);
});

test("payload carries only title, body, honeypot and page", () => {
  assert.deepEqual(Object.keys(buildPayload("t", "b", false, "/")).sort(), ["body", "botcheck", "page", "title"]);
});

test("config file", () => {
  const cfg = JSON.parse(readFileSync(new URL("../content/feedback.json", import.meta.url)));
  assert.equal(typeof cfg.enabled, "boolean");
});

function fakeDb() {
  const rows = [];
  return {
    rows,
    prepare(sql) {
      let args = [];
      const stmt = {
        bind(...a) { args = a; return stmt; },
        async run() { if (sql.startsWith("INSERT")) rows.push(args); return {}; },
        async first() { return { n: rows.filter((r) => r[0] >= args[0]).length }; },
      };
      return stmt;
    },
  };
}
const req = (body, init = {}) => new Request("https://x/api/feedback", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), ...init,
});

test("worker stores valid requests and rejects bad ones", async () => {
  const env = { DB: fakeDb() };
  assert.equal((await handleFeedback(req({ title: "정렬", body: "" }), env)).status, 200);
  assert.equal(env.DB.rows.length, 1);
  assert.equal((await handleFeedback(req({ title: "", body: "" }), env)).status, 400);
  assert.equal((await handleFeedback(req({ title: "x", botcheck: true }), env)).status, 200);
  assert.equal(env.DB.rows.length, 1, "honeypot is not stored");
  assert.equal((await handleFeedback(new Request("https://x/api/feedback"), env)).status, 405);
  assert.equal((await handleFeedback(req({ title: "a" }), {})).status, 503);
});

test("worker flood guard", async () => {
  const env = { DB: fakeDb() };
  const now = new Date("2026-12-09T10:00:00Z");
  for (let i = 0; i < 30; i++) await handleFeedback(req({ title: "t" + i }), env, now);
  assert.equal((await handleFeedback(req({ title: "over" }), env, now)).status, 429);
});

test("digest neutralises mentions and html", () => {
  assert.equal(safeText("@owner <b>hi</b> #12"), "@​owner &lt;b&gt;hi&lt;/b&gt; #​12");
  const rows = rowsFromWrangler([{ results: [{ id: 3, created_at: "2026-12-09T05:00:00Z", title: "정렬", body: "" }] }]);
  assert.equal(rows.length, 1);
  const md = buildDigest(rows);
  assert.match(md, /기능 요청 1건/);
  assert.match(md, /\(내용 없음\)/);
});

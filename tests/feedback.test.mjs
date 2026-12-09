import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateFeedback, buildPayload, isValidAccessKey, TITLE_MAX, BODY_MAX } from "../feedback.mjs";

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

test("payload marks missing parts and carries the key", () => {
  const p = buildPayload("k", "", "내용", "https://x/");
  assert.equal(p.access_key, "k");
  assert.match(p.subject, /제목 없음/);
  assert.equal(p["내용"], "내용");
  assert.equal(buildPayload("k", "제목", "", "u")["내용"], "(내용 없음)");
});

test("access key format and config file", () => {
  assert.equal(isValidAccessKey("12345678-abcd-4abc-8abc-123456789abc"), true);
  assert.equal(isValidAccessKey(""), false);
  assert.equal(isValidAccessKey("not-a-key"), false);
  const cfg = JSON.parse(readFileSync(new URL("../content/feedback.json", import.meta.url)));
  assert.equal(cfg.provider, "web3forms");
  assert.ok(cfg.access_key === "" || isValidAccessKey(cfg.access_key));
});

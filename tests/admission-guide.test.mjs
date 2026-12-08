import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

for (const file of ["admission-guide.json", "etc-guide.json"]) test(`content/${file} is valid and links are https`, () => {
  const guide = JSON.parse(readFileSync(new URL(`../content/${file}`, import.meta.url), "utf8"));
  assert.match(guide.reviewed, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(Array.isArray(guide.sections) && guide.sections.length > 0);
  for (const sec of guide.sections) {
    assert.ok(sec.title && Array.isArray(sec.items) && sec.items.length, `section ${sec.id} needs title and items`);
    for (const src of sec.sources || []) assert.match(src.url, /^https:\/\//, `${sec.id}: ${src.label}`);
  }
});

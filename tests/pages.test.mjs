import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PAGES, currentPage } from "../nav.mjs";
import { normalizeEntries, formatDate } from "../release-notes.mjs";

test("nav lists the pages and marks the current one", () => {
  assert.deepEqual(PAGES.map((p) => p.href), ["/", "/region/", "/guide.html", "/releases.html", "/etc.html"]);
  assert.equal(currentPage("/guide.html"), "/guide.html");
  assert.equal(currentPage("/"), "/");
  assert.equal(currentPage("/region/11110.html"), "/region/");
  assert.equal(currentPage("/unknown.html"), "/");
});

test("release notes file is valid and planned items come first", () => {
  const json = JSON.parse(readFileSync(new URL("../content/release-notes.json", import.meta.url)));
  const e = normalizeEntries(json);
  assert.ok(e.length >= 1);
  assert.equal(e[0].status, "planned");
  for (const x of e) {
    if (x.status === "done") assert.ok(x.updated, x.title + " needs an update date");
    if (x.request) assert.ok(x.requested, x.title + " needs a request date");
  }
});

test("bad entries are dropped and dates are formatted", () => {
  assert.deepEqual(normalizeEntries({ entries: [null, { title: "" }, { title: "a", updated: "x" }] }).map((e) => e.updated), [""]);
  assert.equal(formatDate("2026-12-11"), "2026. 12. 11.");
  assert.equal(formatDate("bad"), "");
});

test("every page loads the side panel", () => {
  for (const f of ["guide.html", "releases.html", "etc.html"]) assert.match(readFileSync(new URL("../" + f, import.meta.url), "utf8"), /initNav\(\)/);
  assert.match(readFileSync(new URL("../app.js", import.meta.url), "utf8"), /initNav\(\)/);
});

// Turns `wrangler d1 execute --json` output into a Markdown digest and an id list.
// Usage: node scripts/feedback_digest.mjs rows.json digest.md ids.txt
import { readFileSync, writeFileSync } from "node:fs";

// Visitor text goes into a GitHub issue: neutralise mentions, issue links and HTML so it cannot ping or format anyone.
export function safeText(s) {
  return String(s ?? "")
    .replace(/[<>]/g, (c) => (c === "<" ? "&lt;" : "&gt;"))
    .replace(/@/g, "@​")
    .replace(/#(\d)/g, "#​$1")
    .replace(/\r\n?/g, "\n")
    .trim();
}

export function rowsFromWrangler(json) {
  const parts = Array.isArray(json) ? json : [json];
  const rows = [];
  for (const p of parts) if (p && Array.isArray(p.results)) rows.push(...p.results);
  return rows.filter((r) => Number.isSafeInteger(Number(r.id)));
}

function kst(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  // Format by hand: CI runners may lack Korean locale data.
  const k = new Date(d.getTime() + 9 * 3600 * 1000);
  const h = k.getUTCHours();
  const ampm = h < 12 ? "오전" : "오후";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${ampm} ${h12}:${String(k.getUTCMinutes()).padStart(2, "0")}`;
}

export function buildDigest(rows) {
  const lines = [`어린이집 지도에 들어온 기능 요청 ${rows.length}건입니다.`, ""];
  rows.forEach((r, i) => {
    const title = safeText(r.title) || "(제목 없음)";
    const body = safeText(r.body) || "(내용 없음)";
    lines.push(`### ${i + 1}. ${title.replace(/\n/g, " ")}`);
    lines.push(`<sub>${kst(r.created_at)}</sub>`, "");
    lines.push(body.split("\n").map((l) => "> " + l).join("\n"), "");
  });
  lines.push("---", "이 알림은 매일 자정에 한 번, 새 요청이 있을 때만 옵니다.");
  return lines.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , inFile, mdFile, idFile] = process.argv;
  const rows = rowsFromWrangler(JSON.parse(readFileSync(inFile, "utf8")));
  writeFileSync(idFile, rows.map((r) => String(Number(r.id))).join("\n") + (rows.length ? "\n" : ""));
  writeFileSync(mdFile, rows.length ? buildDigest(rows) : "");
  console.log(`${rows.length} new request(s)`);
}

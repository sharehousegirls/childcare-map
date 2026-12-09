// Cloudflare Worker for the site.
// Static files are served from dist/ by the assets layer; this script only runs for /api/* (see wrangler.jsonc).
// POST /api/feedback stores a 기능 요청 in D1. A GitHub Actions job reads unsent rows at midnight KST
// and mails them to the owner as one digest, so no secret lives in this Worker.

import { validateFeedback } from "../feedback-core.mjs";

const SCHEMA = `CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  page TEXT NOT NULL,
  sent_at TEXT
)`;
// Flood guard across all visitors (no IP is stored): at most this many requests per 10 minutes.
const MAX_PER_10_MIN = 30;

function json(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export async function handleFeedback(request, env, now = new Date()) {
  if (request.method !== "POST") return json(405, { ok: false, error: "POST만 받습니다." });
  if (!env.DB) return json(503, { ok: false, error: "아직 준비 중입니다." });
  const type = request.headers.get("content-type") || "";
  if (!type.includes("application/json")) return json(415, { ok: false, error: "형식이 올바르지 않습니다." });
  const text = await request.text();
  if (text.length > 12000) return json(413, { ok: false, error: "내용이 너무 깁니다." });
  let data;
  try { data = JSON.parse(text); } catch { return json(400, { ok: false, error: "형식이 올바르지 않습니다." }); }
  if (!data || typeof data !== "object") return json(400, { ok: false, error: "형식이 올바르지 않습니다." });
  // Honeypot filled in: pretend success, store nothing.
  if (data.botcheck) return json(200, { ok: true });
  const v = validateFeedback(data.title, data.body);
  if (!v.ok) return json(400, { ok: false, error: v.error });
  const page = typeof data.page === "string" ? data.page.slice(0, 200) : "";

  await env.DB.prepare(SCHEMA).run();
  const since = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM feedback WHERE created_at >= ?").bind(since).first();
  if (recent && Number(recent.n) >= MAX_PER_10_MIN) {
    return json(429, { ok: false, error: "요청이 많아 잠시 후 다시 보내 주세요." });
  }
  await env.DB.prepare("INSERT INTO feedback (created_at, title, body, page) VALUES (?, ?, ?, ?)")
    .bind(now.toISOString(), v.title, v.body, page)
    .run();
  return json(200, { ok: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/feedback") {
      try {
        return await handleFeedback(request, env);
      } catch {
        return json(500, { ok: false, error: "보내지 못했어요. 잠시 후 다시 시도해 주세요." });
      }
    }
    if (url.pathname.startsWith("/api/")) return json(404, { ok: false, error: "없는 주소입니다." });
    return env.ASSETS.fetch(request);
  },
};

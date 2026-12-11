// Renders content/release-notes.json: each entry has 업데이트 날짜, and for 기능 요청 also 요청 날짜 and 요청 내용.
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeEntries(json) {
  const items = json && Array.isArray(json.entries) ? json.entries : [];
  return items
    .filter((e) => e && typeof e.title === "string" && e.title.trim())
    .map((e) => ({
      title: e.title.trim(),
      updated: DATE.test(e.updated) ? e.updated : "",
      requested: DATE.test(e.requested) ? e.requested : "",
      request: typeof e.request === "string" ? e.request.trim() : "",
      change: typeof e.change === "string" ? e.change.trim() : "",
      status: e.status === "planned" ? "planned" : "done",
    }))
    .sort((a, b) => (a.status === b.status ? (b.updated || b.requested).localeCompare(a.updated || a.requested) : a.status === "planned" ? -1 : 1));
}

export function formatDate(d) {
  if (!DATE.test(d)) return "";
  const [y, m, day] = d.split("-").map(Number);
  return `${y}. ${m}. ${day}.`;
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

export async function renderReleaseNotes(box) {
  let json = null;
  try { const r = await fetch("content/release-notes.json", { cache: "no-store" }); if (r.ok) json = await r.json(); } catch { /* keep fallback */ }
  const entries = normalizeEntries(json);
  box.replaceChildren();
  if (!entries.length) { box.append(el("p", "chips-empty", "릴리즈 노트를 불러오지 못했습니다.")); return; }
  for (const e of entries) {
    const card = el("article", "release-card" + (e.status === "planned" ? " planned" : ""));
    const top = el("div", "release-top");
    top.append(el("h3", "", e.title), el("span", "release-status " + e.status, e.status === "planned" ? "반영 예정" : "반영 완료"));
    const meta = el("dl", "release-meta");
    const add = (k, v) => { meta.append(el("dt", "", k), el("dd", "", v)); };
    add("요청 날짜", e.requested ? formatDate(e.requested) : "—");
    add("업데이트 날짜", e.updated ? formatDate(e.updated) : "준비 중");
    card.append(top, meta);
    if (e.request) {
      const q = el("blockquote", "release-request");
      q.append(el("span", "release-label", "요청 내용"), el("p", "", e.request));
      card.append(q);
    }
    if (e.change) card.append(el("p", "release-change", e.change));
    box.append(card);
  }
}

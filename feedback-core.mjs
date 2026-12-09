// Shared rules for 기능 요청, used by the page (feedback.mjs) and the Worker (src/worker.js).
export const TITLE_MAX = 100;
export const BODY_MAX = 2000;

// Returns { ok, title, body, error }. At least one of title/body is required.
export function validateFeedback(rawTitle, rawBody) {
  const title = String(rawTitle ?? "").trim();
  const body = String(rawBody ?? "").trim();
  if (!title && !body) return { ok: false, title, body, error: "제목이나 내용 중 하나는 적어 주세요." };
  if (title.length > TITLE_MAX) return { ok: false, title, body, error: `제목은 ${TITLE_MAX}자까지 쓸 수 있어요.` };
  if (body.length > BODY_MAX) return { ok: false, title, body, error: `내용은 ${BODY_MAX}자까지 쓸 수 있어요.` };
  return { ok: true, title, body, error: "" };
}

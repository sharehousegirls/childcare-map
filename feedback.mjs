// 기능 요청 popup: visitors write a title and/or content. The Worker (/api/feedback) stores it,
// and a GitHub Actions job mails the day's requests to the owner once at midnight KST.
// The button stays hidden until content/feedback.json has "enabled": true.

import { validateFeedback, TITLE_MAX, BODY_MAX } from "./feedback-core.mjs";
export { validateFeedback, TITLE_MAX, BODY_MAX };
export const COOLDOWN_MS = 30 * 1000;

export function buildPayload(title, body, botcheck, page) {
  return { title, body, botcheck: Boolean(botcheck), page };
}

function el(tag, attrs = {}, text) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
}

export async function initFeedback() {
  let config = null;
  try {
    const r = await fetch("content/feedback.json", { cache: "no-store" });
    if (r.ok) config = await r.json();
  } catch { /* no config: keep hidden */ }
  if (!config || config.enabled !== true) return;

  const open = el("button", { type: "button", class: "feedback-tab", "aria-haspopup": "dialog" }, "💡 기능 요청");
  const dialog = el("dialog", { class: "feedback-dialog", "aria-labelledby": "feedbackTitle" });
  const form = el("form", { method: "dialog", class: "feedback-form", novalidate: "" });
  const heading = el("h2", { id: "feedbackTitle" }, "기능 요청");
  const intro = el("p", { class: "feedback-intro" }, "필요한 기능이나 불편한 점을 알려 주세요. 제목이나 내용 중 하나만 적어도 보낼 수 있어요.");
  const titleLabel = el("label", { for: "feedbackTitleInput" }, "제목");
  const titleInput = el("input", { id: "feedbackTitleInput", type: "text", maxlength: String(TITLE_MAX), placeholder: "예: 정원 많은 순으로 정렬", autocomplete: "off" });
  const bodyLabel = el("label", { for: "feedbackBodyInput" }, "내용");
  const bodyInput = el("textarea", { id: "feedbackBodyInput", rows: "6", maxlength: String(BODY_MAX), placeholder: "자세히 적어 주시면 더 좋아요." });
  // Honeypot: real visitors never see or fill this.
  const trap = el("input", { type: "checkbox", name: "botcheck", class: "feedback-trap", tabindex: "-1", "aria-hidden": "true" });
  const note = el("p", { class: "feedback-note" }, "이름·연락처 등 개인정보와 특정 어린이집에 대한 비방은 적지 말아 주세요. 보낸 글은 하루 한 번 운영자 메일로만 전달되고, 사이트에 공개되지 않습니다.");
  const status = el("p", { class: "feedback-status", role: "status", "aria-live": "polite" });
  const actions = el("div", { class: "feedback-actions" });
  const cancel = el("button", { type: "button", class: "feedback-cancel" }, "닫기");
  const send = el("button", { type: "submit", class: "feedback-send" }, "보내기");
  actions.append(cancel, send);
  form.append(heading, intro, titleLabel, titleInput, bodyLabel, bodyInput, trap, note, status, actions);
  dialog.append(form);
  document.body.append(open, dialog);

  const refresh = () => { send.disabled = !(titleInput.value.trim() || bodyInput.value.trim()); };
  titleInput.addEventListener("input", refresh);
  bodyInput.addEventListener("input", refresh);
  refresh();

  open.addEventListener("click", () => {
    status.textContent = "";
    status.className = "feedback-status";
    if (typeof dialog.showModal === "function") dialog.showModal(); else dialog.setAttribute("open", "");
    titleInput.focus();
  });
  cancel.addEventListener("click", () => dialog.close ? dialog.close() : dialog.removeAttribute("open"));
  dialog.addEventListener("click", (e) => { if (e.target === dialog && dialog.close) dialog.close(); });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = validateFeedback(titleInput.value, bodyInput.value);
    if (!v.ok) { status.textContent = v.error; status.className = "feedback-status error"; return; }
    let last = 0;
    try { last = Number(localStorage.getItem("feedbackSentAt") || 0); } catch { /* storage blocked */ }
    if (Date.now() - last < COOLDOWN_MS) {
      status.textContent = "방금 보내셨어요. 잠시 후 다시 보내 주세요.";
      status.className = "feedback-status error";
      return;
    }
    send.disabled = true;
    status.textContent = "보내는 중…";
    status.className = "feedback-status";
    try {
      const r = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(buildPayload(v.title, v.body, trap.checked, location.pathname)),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data.ok !== true) {
        if (data && typeof data.error === "string" && r.status !== 500) { status.textContent = data.error; status.className = "feedback-status error"; return; }
        throw new Error(String(r.status));
      }
      try { localStorage.setItem("feedbackSentAt", String(Date.now())); } catch { /* ignore */ }
      titleInput.value = "";
      bodyInput.value = "";
      status.textContent = "보냈어요. 소중한 의견 고맙습니다!";
      status.className = "feedback-status ok";
    } catch {
      status.textContent = "보내지 못했어요. 잠시 후 다시 시도해 주세요.";
      status.className = "feedback-status error";
    } finally {
      refresh();
    }
  });
}

// 기능 요청 popup: visitors write a title and/or content, sent to the owner's email through Web3Forms.
// The Web3Forms access key is public by design (it only routes mail to the owner), so it lives in content/feedback.json.
// While the key is empty the button stays hidden.

export const TITLE_MAX = 100;
export const BODY_MAX = 2000;
export const COOLDOWN_MS = 30 * 1000;

// Returns { ok, title, body, error }. At least one of title/body is required.
export function validateFeedback(rawTitle, rawBody) {
  const title = String(rawTitle ?? "").trim();
  const body = String(rawBody ?? "").trim();
  if (!title && !body) return { ok: false, title, body, error: "제목이나 내용 중 하나는 적어 주세요." };
  if (title.length > TITLE_MAX) return { ok: false, title, body, error: `제목은 ${TITLE_MAX}자까지 쓸 수 있어요.` };
  if (body.length > BODY_MAX) return { ok: false, title, body, error: `내용은 ${BODY_MAX}자까지 쓸 수 있어요.` };
  return { ok: true, title, body, error: "" };
}

export function buildPayload(accessKey, title, body, pageUrl) {
  return {
    access_key: accessKey,
    subject: "[어린이집 지도] 기능 요청: " + (title || "(제목 없음)"),
    from_name: "어린이집 지도 기능 요청",
    "제목": title || "(제목 없음)",
    "내용": body || "(내용 없음)",
    "보낸 페이지": pageUrl,
  };
}

export function isValidAccessKey(key) {
  return typeof key === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key.trim());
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
  const key = config && isValidAccessKey(config.access_key) ? config.access_key.trim() : "";
  if (!key) return;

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
  const note = el("p", { class: "feedback-note" }, "이름·연락처 등 개인정보와 특정 어린이집에 대한 비방은 적지 말아 주세요. 보낸 글은 Web3Forms를 거쳐 운영자 메일로만 전달되고, 사이트에 공개되지 않습니다.");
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
    if (trap.checked) { status.textContent = "보냈어요. 고맙습니다!"; return; }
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
      const r = await fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(buildPayload(key, v.title, v.body, location.origin + location.pathname)),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data.success === false) throw new Error(data.message || String(r.status));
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

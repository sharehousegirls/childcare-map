// Side panel for moving between pages. Injected into every page's top bar.
export const PAGES = [
  { href: "/", label: "어린이집 지도", desc: "지역별 입소 대기 현황", icon: "🗺️" },
  { href: "/region/", label: "지역별 현황", desc: "시·군·구별 어린이집 목록과 대기", icon: "📍" },
  { href: "/guide.html", label: "입소·서비스 안내", desc: "우선순위·내 순번 확인·유의사항", icon: "📘" },
  { href: "/releases.html", label: "릴리즈 노트", desc: "업데이트와 반영된 기능 요청", icon: "📝" },
  { href: "/etc.html", label: "기타 안내", desc: "정보공시·위반사실 공표", icon: "📎" },
];

export function currentPage(pathname) {
  const path = String(pathname || "/");
  if (path.startsWith("/region/")) return "/region/";
  const hit = PAGES.find((p) => p.href !== "/" && p.href !== "/region/" && path.endsWith(p.href));
  return hit ? hit.href : "/";
}

export function initNav() {
  const bar = document.querySelector(".topbar");
  if (!bar || bar.querySelector(".menu-button")) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "menu-button";
  btn.setAttribute("aria-label", "메뉴 열기");
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-controls", "sidePanel");
  btn.innerHTML = '<span aria-hidden="true">☰</span><span class="menu-label">메뉴</span>';
  bar.append(btn);

  const overlay = document.createElement("div");
  overlay.className = "side-overlay";
  overlay.hidden = true;
  const panel = document.createElement("nav");
  panel.id = "sidePanel";
  panel.className = "side-panel";
  panel.setAttribute("aria-label", "페이지 이동");
  panel.hidden = true;
  const head = document.createElement("div");
  head.className = "side-head";
  const title = document.createElement("strong");
  title.textContent = "어린이집 지도";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "side-close";
  close.setAttribute("aria-label", "메뉴 닫기");
  close.textContent = "✕";
  head.append(title, close);
  const list = document.createElement("ul");
  const here = currentPage(location.pathname);
  for (const p of PAGES) {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = p.href;
    if (p.href === here) a.setAttribute("aria-current", "page");
    const ic = document.createElement("span"); ic.className = "side-ico"; ic.textContent = p.icon; ic.setAttribute("aria-hidden", "true");
    const txt = document.createElement("span");
    const l = document.createElement("strong"); l.textContent = p.label;
    const d = document.createElement("small"); d.textContent = p.desc;
    txt.append(l, d);
    a.append(ic, txt);
    li.append(a);
    list.append(li);
  }
  panel.append(head, list);
  document.body.append(overlay, panel);

  const open = () => { overlay.hidden = false; panel.hidden = false; requestAnimationFrame(() => panel.classList.add("open")); btn.setAttribute("aria-expanded", "true"); close.focus(); };
  const shut = () => { panel.classList.remove("open"); overlay.hidden = true; panel.hidden = true; btn.setAttribute("aria-expanded", "false"); btn.focus(); };
  btn.addEventListener("click", open);
  close.addEventListener("click", shut);
  overlay.addEventListener("click", shut);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) shut(); });
}

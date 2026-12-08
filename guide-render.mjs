/** Render a guide content file (content/*.json) into a page section.
 * Shared by the main page (입소 안내) and etc.html (기타 안내). Content is data:
 * text goes in via textContent and links must be https. */
export function safeHttpsUrl(u) {
  try {
    const url = new URL(String(u));
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export async function renderGuide({ url, box, title, reviewed, fallback }) {
  if (!box) return;
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw Error("HTTP " + res.status);
    const guide = await res.json();
    if (!guide || !Array.isArray(guide.sections)) throw Error("bad guide");
    if (title && guide.title) title.textContent = String(guide.title);
    if (reviewed) reviewed.textContent = guide.reviewed ? "내용 확인일 " + String(guide.reviewed) : "";
    box.replaceChildren();
    for (const sec of guide.sections) {
      const card = document.createElement("article");
      card.className = "guide-card";
      if (sec.id) card.id = "guide-" + String(sec.id).replace(/[^a-z0-9-]/gi, "");
      const h = document.createElement("h3");
      h.textContent = String(sec.title || "");
      card.append(h);
      const ul = document.createElement("ul");
      for (const t of Array.isArray(sec.items) ? sec.items : []) {
        const li = document.createElement("li");
        li.textContent = String(t);
        ul.append(li);
      }
      card.append(ul);
      const links = (Array.isArray(sec.sources) ? sec.sources : [])
        .map(src => ({ href: safeHttpsUrl(src && src.url), label: String((src && src.label) || "") }))
        .filter(x => x.href && x.label);
      if (links.length) {
        const p = document.createElement("p");
        p.className = "guide-sources";
        p.append("출처·바로가기: ");
        links.forEach((l, i) => {
          const a = document.createElement("a");
          a.href = l.href; a.target = "_blank"; a.rel = "noopener"; a.textContent = l.label;
          if (i) p.append(" · ");
          p.append(a);
        });
        card.append(p);
      }
      box.append(card);
    }
  } catch {
    box.replaceChildren();
    const p = document.createElement("p");
    p.className = "chips-empty";
    p.textContent = fallback || "안내를 불러오지 못했습니다.";
    box.append(p);
  }
}

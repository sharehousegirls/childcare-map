// Builds one static page per 시·군·구 (dist/region/<code>.html), a region index (dist/region/index.html)
// and the full sitemap (dist/sitemap.xml) from data/index.json and data/sido/*.json.
// Search engines see the whole site as one page otherwise; these pages carry each region's name and numbers as text.
// Usage: node scripts/build_region_pages.mjs <repo root> <dist dir>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export const SITE = "https://childcare-map.korea-data.workers.dev";
const OPERATING = new Set(["정상", "재개", "", null, undefined]);
const WORKPLACE = new Set(["직장", "협동"]);
const TYPE_ORDER = ["국공립", "사회복지법인", "법인·단체등", "민간", "가정", "협동", "직장"];

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function rowsOf(file) {
  const ix = Object.fromEntries(file.fields.map((f, i) => [f, i]));
  return file.rows.map((r) => Object.fromEntries(Object.entries(ix).map(([k, i]) => [k, i < r.length ? r[i] : null])));
}

// 5-digit 시군구 code: the most common prefix of the region's facility ids (ids start with the code).
export function regionCode(facilities) {
  const count = new Map();
  for (const f of facilities) {
    const c = String(f.facility_id || "").slice(0, 5);
    if (/^\d{5}$/.test(c)) count.set(c, (count.get(c) || 0) + 1);
  }
  let best = "", n = 0;
  for (const [c, k] of count) if (k > n || (k === n && c < best)) { best = c; n = k; }
  return best;
}

// Simple Revised Romanization for URL slugs (letters only, no sound-change rules): "경기도 화성시 동탄구" → "gyeonggido-hwaseongsi-dongtangu".
const CHO = ["g","kk","n","d","tt","r","m","b","pp","s","ss","","j","jj","ch","k","t","p","h"];
const JUNG = ["a","ae","ya","yae","eo","e","yeo","ye","o","wa","wae","oe","yo","u","wo","we","wi","yu","eu","ui","i"];
const JONG = ["","k","k","k","n","n","n","t","l","k","m","l","l","l","p","l","m","p","p","t","t","ng","t","t","k","t","p","t"];
export function romanize(text) {
  let out = "";
  for (const ch of String(text)) {
    const c = ch.codePointAt(0) - 0xac00;
    if (c >= 0 && c < 11172) out += CHO[Math.floor(c / 588)] + JUNG[Math.floor((c % 588) / 28)] + JONG[c % 28];
    else if (/[A-Za-z0-9]/.test(ch)) out += ch.toLowerCase();
    else out += "-";
  }
  return out.replace(/-+/g, "-").replace(/^-|-$/g, "");
}
export function regionSlug(name) { return romanize(name); }

export function waitText(f) {
  if (typeof f.wait_total === "number") return f.wait_total > 0 ? `대기 ${f.wait_total.toLocaleString("en-US")}명` : "대기 없음";
  return WORKPLACE.has(f.type) ? "대기 비공개" : "대기 없음";
}

export function summarize(facilities) {
  const types = new Map();
  const ageFields = ["wait_0", "wait_1", "wait_2", "wait_3", "wait_4", "wait_5", "wait_6_plus"];
  const ageLabels = ["0세", "1세", "2세", "3세", "4세", "5세", "6세 이상"];
  const ages = ageFields.map((field, i) => ({ label: ageLabels[i], total: 0, facilities: 0 }));
  let waiting = 0, withWait = 0, noWait = 0, hidden = 0;
  for (const f of facilities) {
    types.set(f.type || "기타", (types.get(f.type || "기타") || 0) + 1);
    if (typeof f.wait_total === "number" && f.wait_total > 0) { waiting += f.wait_total; withWait++; }
    else if (f.wait_total == null && WORKPLACE.has(f.type)) hidden++;
    else noWait++;
    ageFields.forEach((field, i) => {
      if (typeof f[field] === "number" && Number.isFinite(f[field]) && f[field] >= 0) {
        ages[i].total += f[field];
        ages[i].facilities++;
      }
    });
  }
  const typeList = [...types].sort((a, b) => {
    const ia = TYPE_ORDER.indexOf(a[0]), ib = TYPE_ORDER.indexOf(b[0]);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a[0].localeCompare(b[0], "ko");
  });
  return { total: facilities.length, waiting, withWait, noWait, hidden, typeList, ages };
}

function kstDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const k = new Date(d.getTime() + 9 * 3600 * 1000);
  return `${k.getUTCFullYear()}. ${k.getUTCMonth() + 1}. ${k.getUTCDate()}.`;
}

function shell({ title, description, canonical, body, jsonld, version }) {
  return `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="canonical" href="${esc(canonical)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="어린이집 지도">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${esc(canonical)}">
  <meta property="og:image" content="${SITE}/assets/og-image.png">
  <link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32.png">
  <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
  <link rel="stylesheet" href="/styles.css?v=${version}">
${jsonld ? `  <script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>\n` : ""}</head>
<body>
  <header class="topbar">
    <a class="brand" href="/"><span class="brand-mark">🏡</span><div><strong>어린이집 지도</strong><small>지역 선택을 위한 데이터</small></div></a>
  </header>
  <main class="region-page">
${body}
  </main>
  <footer><span>어린이집 지도 · 베타 · <a href="/region/">지역별 현황</a> · <a href="/guide.html">입소·서비스 안내</a></span><span>데이터 출처: 한국사회보장정보원 어린이집 정보공개포털</span></footer>
  <script type="module">import { initNav } from "/nav.mjs?v=${version}"; import { initFeedback } from "/feedback.mjs?v=${version}"; initNav(); initFeedback();</script>
</body>
</html>
`;
}

export function regionPage(region, facilities, meta, siblings, version) {
  const s = summarize(facilities);
  const date = kstDate(meta.collected_at);
  const code = regionSlug(region.name);
  const canonical = `${SITE}/region/${code}.html`;
  const name = region.name;
  const title = `${name} 어린이집 입소 대기 현황 | 어린이집 지도`;
  const pub = s.typeList.find(([t]) => t === "국공립");
  const description = `${name} 어린이집 ${s.total}곳의 0~5세·6세 이상 연령별 입소 대기 현황, 국공립·민간 등 시설 유형과 정원·현원을 확인하세요. 대기 합계 ${s.waiting.toLocaleString("en-US")}명. ${date} 수집한 공공데이터 기준.`;
  const byDong = new Map();
  for (const f of facilities) { const d = f.dong || "읍·면·동 미확인"; byDong.set(d, (byDong.get(d) || 0) + 1); }
  const sorted = [...facilities].sort((a, b) => String(a.name).localeCompare(String(b.name), "ko"));
  const mapLink = "/?r=" + encodeURIComponent(name);
  const rows = sorted.map((f) => {
    const ageValues = ["wait_0", "wait_1", "wait_2", "wait_3", "wait_4", "wait_5", "wait_6_plus"]
      .map((key) => typeof f[key] === "number" && Number.isFinite(f[key]) ? f[key].toLocaleString("en-US") : "—");
    return `        <tr><th scope="row">${esc(f.name)}</th><td>${esc(waitText(f))}</td><td>${ageValues.join(" / ")}</td><td>${esc(f.type)}</td><td>${esc(f.dong || "")}</td><td>${f.capacity ?? "—"} / ${f.enrolled ?? "—"}</td></tr>`;
  }).join("\n");
  const ageSummary = s.ages.map((a) => `<li><strong>${a.label}</strong> ${a.total.toLocaleString("en-US")}명 <span>(값 공개 ${a.facilities}곳)</span></li>`).join("");
  const body = `    <section class="section">
      <nav class="crumbs" aria-label="위치"><a href="/region/">지역별 현황</a> › ${esc(region.district)} › <span aria-current="page">${esc(name.slice(region.district.length).trim())}</span></nav>
      <span class="eyebrow">REGION</span>
      <h1 class="region-title">${esc(name)} 어린이집 입소 대기 현황</h1>
      <p class="region-lead">${esc(date)} 수집한 공공데이터 기준, 운영 중인 어린이집 ${s.total}곳의 대기 인원입니다. 대기 인원은 대기 중인 아이의 총수이며 내 아이의 순번이 아닙니다.</p>
      <p><a class="primary-link" href="${esc(mapLink)}">지도에서 ${esc(name)} 보기 →</a></p>
      <div class="region-stats">
        <div><span>어린이집</span><strong>${s.total.toLocaleString("en-US")}곳</strong></div>
        <div><span>대기 합계</span><strong>${s.waiting.toLocaleString("en-US")}명</strong></div>
        <div><span>대기 있는 곳</span><strong>${s.withWait}곳</strong></div>
        <div><span>대기 없음</span><strong>${s.noWait}곳</strong></div>
      </div>
      <h2>연령별 입소 대기 인원</h2>
      <p class="region-lead">아래 합계는 해당 연령의 대기 인원이 숫자로 공개된 시설만 합산한 값입니다. 괄호 안은 값이 공개된 시설 수이며, 미공개 값은 0명으로 계산하지 않습니다.</p>
      <ul class="region-age-summary">${ageSummary}</ul>
      <h2>유형별 어린이집</h2>
      <p class="region-types">${s.typeList.map(([t, n]) => `${esc(t)} ${n}곳`).join(" · ")}${s.hidden ? ` (직장·협동 ${s.hidden}곳은 대기 비공개)` : ""}</p>
      <h2>읍·면·동별 어린이집 수</h2>
      <p class="region-dongs">${[...byDong].sort((a, b) => a[0].localeCompare(b[0], "ko")).map(([d, n]) => `${esc(d)} ${n}`).join(" · ")}</p>
      <h2>어린이집 목록</h2>
      <p class="region-lead">연령별 대기 값은 0세부터 6세 이상 순서입니다. ‘—’는 해당 연령 값이 공개되지 않았음을 뜻하며, 대기 0명과 다릅니다. 전체 대기 인원은 별도 제공 항목입니다.</p>
      <div class="table-wrap"><table class="region-table">
        <thead><tr><th scope="col">어린이집</th><th scope="col">전체 대기</th><th scope="col">연령별 대기<br>(0·1·2·3·4·5·6세 이상)</th><th scope="col">유형</th><th scope="col">읍·면·동</th><th scope="col">정원 / 현원</th></tr></thead>
        <tbody>
${rows}
        </tbody>
      </table></div>
      <p class="region-lead">자료 기준일: ${esc(meta.source_data_date || "확인 불가")} · 수집일: ${esc(date || "확인 불가")}.</p>
      <p class="region-lead">자료 출처: <a href="https://info.childcare.go.kr/" target="_blank" rel="noopener">한국사회보장정보원 어린이집 정보공개포털</a>. 실제 입소 가능 여부와 내 아이의 대기 순번은 해당 어린이집 또는 <a href="https://www.childcare.go.kr/" target="_blank" rel="noopener">임신육아종합포털 아이사랑</a>에서 확인하세요.</p>
      ${siblings.length ? `<h2>${esc(region.district)}의 다른 지역</h2>
      <p class="region-siblings">${siblings.map((x) => `<a href="/region/${x.code}.html">${esc(x.short)}</a>`).join(" · ")}</p>` : ""}
    </section>`;
  const jsonld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "어린이집 지도", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "지역별 현황", item: `${SITE}/region/` },
        { "@type": "ListItem", position: 3, name, item: canonical },
      ] },
      { "@type": "Dataset", name: `${name} 어린이집 입소 대기 현황`, description, url: canonical,
        dateModified: meta.source_data_date || undefined, inLanguage: "ko",
        isBasedOn: "https://info.childcare.go.kr", spatialCoverage: { "@type": "Place", name } },
    ],
  };
  return { code, canonical, html: shell({ title, description, canonical, body, jsonld, version }) };
}

export function indexPage(groups, meta, version) {
  const canonical = `${SITE}/region/`;
  const date = kstDate(meta.collected_at);
  const body = `    <section class="section">
      <span class="eyebrow">REGIONS</span>
      <h1 class="region-title">지역별 어린이집 입소 대기 현황</h1>
      <p class="region-lead">전국 시·군·구별 어린이집 대기 인원을 모았습니다. ${esc(date)} 수집한 공공데이터 기준입니다.</p>
${groups.map((g) => `      <h2>${esc(g.sido)}</h2>
      <p class="region-siblings">${g.items.map((x) => `<a href="/region/${x.code}.html">${esc(x.short)}</a>`).join(" · ")}</p>`).join("\n")}
    </section>`;
  return shell({ title: "지역별 어린이집 입소 대기 현황 | 어린이집 지도", description: "전국 시·군·구별 어린이집 연령별 입소 대기 인원, 정원·현원을 지역별 페이지로 정리했습니다.", canonical, body, jsonld: null, version });
}

export function sitemap(urls, lastmod) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${esc(u)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`;
}

export function build(root, dist, version = "1") {
  const index = JSON.parse(readFileSync(join(root, "data/index.json"), "utf8"));
  const meta = index.meta || {};
  mkdirSync(join(dist, "region"), { recursive: true });
  const byRegion = new Map();
  for (const s of index.sidos) {
    for (const f of rowsOf(JSON.parse(readFileSync(join(root, "data", s.file), "utf8")))) {
      if (!OPERATING.has(f.status)) continue;
      const name = `${f.sido} ${f.sigungu}`.trim();
      if (!byRegion.has(name)) byRegion.set(name, []);
      byRegion.get(name).push(f);
    }
  }
  const made = [];
  for (const region of index.regions) {
    const list = byRegion.get(region.name) || [];
    if (!list.length) continue;
    made.push({ region, list, code: regionSlug(region.name), short: region.name.slice(region.district.length).trim() || region.name });
  }
  const seen = new Set();
  const pages = made.filter((m) => m.code && !seen.has(m.code) && seen.add(m.code));
  const groups = [];
  for (const m of pages) {
    let g = groups.find((x) => x.sido === m.region.district);
    if (!g) groups.push((g = { sido: m.region.district, items: [] }));
    g.items.push(m);
  }
  for (const g of groups) g.items.sort((a, b) => a.short.localeCompare(b.short, "ko"));
  groups.sort((a, b) => a.sido.localeCompare(b.sido, "ko"));
  const urls = [`${SITE}/`, `${SITE}/guide.html`, `${SITE}/releases.html`, `${SITE}/etc.html`, `${SITE}/region/`];
  for (const m of pages) {
    const siblings = groups.find((g) => g.sido === m.region.district).items.filter((x) => x.code !== m.code);
    const page = regionPage(m.region, m.list, meta, siblings, version);
    writeFileSync(join(dist, "region", `${page.code}.html`), page.html);
    urls.push(page.canonical);
  }
  writeFileSync(join(dist, "region", "index.html"), indexPage(groups, meta, version));
  writeFileSync(join(dist, "sitemap.xml"), sitemap(urls, meta.source_data_date || ""));
  return { pages: pages.length, urls: urls.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , root = ".", dist = "dist", version = "1"] = process.argv;
  const r = build(root, dist, version);
  console.log(`region pages: ${r.pages}, sitemap urls: ${r.urls}`);
}

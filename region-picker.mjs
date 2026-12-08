/** Two-level region picker helpers (시·도 → 구·군).
 * Presentation-only grouping built from the facility rows that are actually loaded;
 * regions without collected data are not listed.
 */

const CITY_SUFFIXES = ["특별시", "광역시", "특별자치시"];

/** "city" for 특별시·광역시·특별자치시, otherwise "province" (도·특별자치도). */
export function regionLevel(sido) {
  const name = typeof sido === "string" ? sido.trim() : "";
  return CITY_SUFFIXES.some(suffix => name.endsWith(suffix)) ? "city" : "province";
}

/** Short label for chips: "서울특별시" → "서울", "경상남도" → "경남". Falls back to the full name. */
const SHORT = {
  서울특별시: "서울", 부산광역시: "부산", 대구광역시: "대구", 인천광역시: "인천", 광주광역시: "광주",
  대전광역시: "대전", 울산광역시: "울산", 세종특별자치시: "세종", 경기도: "경기", 강원도: "강원",
  강원특별자치도: "강원", 충청북도: "충북", 충청남도: "충남", 전라북도: "전북", 전북특별자치도: "전북",
  전라남도: "전남", 전남광주통합특별시: "전남광주", 경상북도: "경북", 경상남도: "경남", 제주특별자치도: "제주",
};
export function shortSidoName(sido) {
  return SHORT[sido] || sido;
}

/** Build { city: [...], province: [...] } where each entry is
 * { sido, label, count, sigungus: [{ name, region, count }] }, sorted in Korean order. */
export function buildRegionTree(rows) {
  if (!Array.isArray(rows)) throw new TypeError("Expected facility rows to be an array.");
  const bySido = new Map();
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const sido = typeof row.sido === "string" ? row.sido.trim() : "";
    const sigungu = typeof row.sigungu === "string" ? row.sigungu.trim() : "";
    if (!sido) continue;
    if (!bySido.has(sido)) bySido.set(sido, { sido, label: shortSidoName(sido), count: 0, sigungus: new Map() });
    const entry = bySido.get(sido);
    entry.count += 1;
    if (sigungu) {
      const region = `${sido} ${sigungu}`;
      const child = entry.sigungus.get(region) || { name: sigungu, region, count: 0, dongs: new Map() };
      child.count += 1;
      const dong = typeof row.dong === "string" ? row.dong.trim() : "";
      if (dong) child.dongs.set(dong, (child.dongs.get(dong) || 0) + 1);
      entry.sigungus.set(region, child);
    }
  }
  const tree = { city: [], province: [] };
  for (const entry of [...bySido.values()].sort((a, b) => a.sido.localeCompare(b.sido, "ko"))) {
    tree[regionLevel(entry.sido)].push({
      ...entry,
      sigungus: [...entry.sigungus.values()]
        .map(child => ({
          ...child,
          dongs: [...child.dongs.entries()]
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => a.name.localeCompare(b.name, "ko")),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, "ko")),
    });
  }
  return tree;
}

/** Selection values: "all", "sido:<시도명>", or an exact "<시도> <시군구>" region name. */
export function sidoSelectionValue(sido) {
  return `sido:${sido}`;
}

export function dongSelectionValue(region, dong) {
  return `dong:${region}|${dong}`;
}

export function parseSelection(selection) {
  const value = typeof selection === "string" ? selection : "all";
  if (value === "all" || !value) return { kind: "all" };
  if (value.startsWith("sido:")) return { kind: "sido", sido: value.slice(5) };
  if (value.startsWith("dong:")) {
    const body = value.slice(5);
    const cut = body.lastIndexOf("|");
    if (cut > 0) return { kind: "dong", region: body.slice(0, cut), dong: body.slice(cut + 1) };
  }
  return { kind: "region", region: value };
}

/** True when a facility (region + sido + dong) or region record (name + district) is inside the
 * selection. For a dong selection, callers without a dong argument (region records) match on
 * the parent region. */
export function matchesSelection(selection, regionName, sido, dong) {
  const parsed = parseSelection(selection);
  if (parsed.kind === "all") return true;
  if (parsed.kind === "dong") {
    if (regionName !== parsed.region) return false;
    return dong === undefined ? true : dong === parsed.dong;
  }
  if (parsed.kind === "sido") {
    if (sido) return sido === parsed.sido;
    return typeof regionName === "string" && regionName.startsWith(`${parsed.sido} `);
  }
  return regionName === parsed.region;
}

/** Human label for the current selection. */
export function selectionLabel(selection) {
  const parsed = parseSelection(selection);
  if (parsed.kind === "all") return "전체 지역";
  if (parsed.kind === "sido") return `${parsed.sido} 전체`;
  if (parsed.kind === "dong") return `${parsed.region} ${parsed.dong}`;
  return parsed.region;
}

/** Sub-group of a 시군구 chip: "구" (자치구), "시" (시, and 일반구 inside a 시 such as
 * "청주시 서원구" or "수원시장안구"), or "군". */
export function sigunguKind(name) {
  const n = typeof name === "string" ? name.replace("(구)", "").trim() : "";
  if (n.endsWith("군")) return "군";
  if (/시\s*\S+구$/.test(n) || n.endsWith("시")) return "시";
  return "구";
}

/** Sub-group of a 동 chip: "읍", "면", or "동" (동·가 and the rest). */
export function dongKind(name) {
  const n = typeof name === "string" ? name.trim() : "";
  if (n.endsWith("읍")) return "읍";
  if (n.endsWith("면")) return "면";
  return "동";
}

/** Split items into ordered groups by kind, dropping empty groups. */
export function groupByKind(items, kindOf, order) {
  const groups = new Map(order.map(k => [k, []]));
  for (const item of items) {
    const k = kindOf(item);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(item);
  }
  return [...groups.entries()].filter(([, list]) => list.length).map(([kind, list]) => ({ kind, items: list }));
}

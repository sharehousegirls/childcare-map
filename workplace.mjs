// 직장·재직자 어린이집 (근로복지공단 목록) and 지역개방 직장어린이집 (아이사랑) helpers.
// Both lists live in content/*.json and are maintained by hand, separately from the daily API data.

// Today's date in Korea as YYYY-MM-DD.
export function todayKst(now = new Date()) {
  const k = new Date(now.getTime() + 9 * 3600 * 1000);
  return k.toISOString().slice(0, 10);
}

// A 지역개방 item counts only inside its 모집기간 (both ends included).
export function isOpenOn(item, today) {
  if (!item || typeof item.start !== "string" || typeof item.end !== "string") return false;
  return item.start <= today && today <= item.end;
}

// Build lookups from the two content files. Bad or missing input gives empty lookups.
export function buildWorkplaceLookup(workplaceJson, openJson, today) {
  const workplace = new Map();
  const ids = workplaceJson && typeof workplaceJson.ids === "object" && workplaceJson.ids ? workplaceJson.ids : {};
  for (const [id, installed] of Object.entries(ids)) workplace.set(String(id), typeof installed === "string" ? installed : "");
  const open = new Map();
  const items = openJson && Array.isArray(openJson.items) ? openJson.items : [];
  for (const it of items) {
    if (it && it.facility_id && isOpenOn(it, today)) open.set(String(it.facility_id), it);
  }
  return {
    workplace,
    open,
    workplaceLoaded: workplace.size > 0,
    openChecked: openJson && typeof openJson.checked === "string" ? openJson.checked : "",
    openUrl: openJson && typeof openJson.url === "string" && openJson.url.startsWith("https://") ? openJson.url : "",
  };
}

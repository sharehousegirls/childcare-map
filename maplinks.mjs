// Links that open a facility in Naver Map or Kakao Map (web; phones hand them to the installed app).
function clean(s) { return String(s ?? "").replace(/\s+/g, " ").trim(); }

export function searchQuery(f) {
  return clean([f.region || [f.sido, f.sigungu].filter(Boolean).join(" "), f.name].filter(Boolean).join(" "));
}

export function naverMapUrl(f) {
  return "https://map.naver.com/p/search/" + encodeURIComponent(searchQuery(f));
}

// Kakao can drop a pin on exact coordinates; without them it falls back to a search.
export function kakaoMapUrl(f) {
  const lat = Number(f.latitude), lng = Number(f.longitude);
  const ok = Number.isFinite(lat) && Number.isFinite(lng) && lat > 32 && lat < 39.5 && lng > 124 && lng < 132.5;
  if (ok && f.name) return "https://map.kakao.com/link/map/" + encodeURIComponent(clean(f.name).replace(/,/g, " ")) + "," + lat + "," + lng;
  return "https://map.kakao.com/?q=" + encodeURIComponent(searchQuery(f));
}

// App deep links (used on phones; the web URL above is the fallback when the app is not installed).
export function naverAppUrl(f, appName) {
  return "nmap://search?query=" + encodeURIComponent(searchQuery(f)) + "&appname=" + encodeURIComponent(appName || "childcare-map");
}

export function kakaoAppUrl(f) {
  const lat = Number(f.latitude), lng = Number(f.longitude);
  const ok = Number.isFinite(lat) && Number.isFinite(lng) && lat > 32 && lat < 39.5 && lng > 124 && lng < 132.5;
  return "kakaomap://search?q=" + encodeURIComponent(searchQuery(f)) + (ok ? "&p=" + lat + "," + lng : "");
}

export function isPhone(ua) {
  return /Android|iPhone|iPad|iPod/i.test(String(ua || ""));
}

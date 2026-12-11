import { readSavedSearches, saveSavedSearch, removeSavedSearch } from "./saved-searches.mjs";
import { groupRegionOptions } from "./region-selector.mjs";
import { readSavedRegions, saveSavedRegion, removeSavedRegion } from "./saved-regions.mjs";
import { buildRegions } from "./regional-summary.mjs";
import { readSavedFacilities, saveSavedFacility, removeSavedFacility } from "./saved-facilities.mjs";
import { formatDataQualityDetails } from "./data-quality.mjs";
import { formatDataFreshness } from "./data-freshness.mjs";
import { buildSavedRegionComparison } from "./saved-region-comparison.mjs";
import { renderGuide } from "./guide-render.mjs";
import { buildWorkplaceLookup, todayKst } from "./workplace.mjs";
import { naverMapUrl, kakaoMapUrl, naverAppUrl, kakaoAppUrl, isPhone } from "./maplinks.mjs";
import { initFeedback } from "./feedback.mjs";
import { initNav } from "./nav.mjs";
initNav();
initFeedback();
const TYPE_CLASS={"국공립":"public","민간":"private","가정":"home","직장":"work","협동":"coop","사회복지법인":"welfare","법인·단체등":"corp"};
let wpInfo=buildWorkplaceLookup(null,null,todayKst());
import { buildRegionTree, matchesSelection, selectionLabel, sidoSelectionValue, dongSelectionValue, parseSelection, sigunguKind, dongKind, groupByKind, regionLevel, shortSidoName } from "./region-picker.mjs";

// Live backend is preferred when configured; otherwise clearly labeled fictional demo.
const DEMO_REGIONS=[
{name:"안성시",district:"경기도",facilities:42,waiting:318,zero:11,avg:7.6},
{name:"대구 수성구",district:"대구광역시",facilities:56,waiting:426,zero:14,avg:8.1},
{name:"대구 달서구",district:"대구광역시",facilities:63,waiting:504,zero:18,avg:8.0},
{name:"수원시 영통구",district:"경기도",facilities:71,waiting:610,zero:16,avg:8.6},
{name:"천안시 서북구",district:"충청남도",facilities:49,waiting:352,zero:13,avg:7.2},
{name:"청주시 흥덕구",district:"충청북도",facilities:45,waiting:290,zero:15,avg:6.4}];
const DEMO_FACILITIES=[
{facilityId:"demo-ansung-sunshine",name:"햇살 국공립 어린이집",region:"안성시",type:"국공립",address:"경기도 안성시 (예시 주소)",waiting:0,capacity:80,enrolled:72},
{facilityId:"demo-ansung-greenforest",name:"푸른숲 어린이집",region:"안성시",type:"민간",address:"경기도 안성시 (예시 주소)",waiting:12,capacity:45,enrolled:43},
{facilityId:"demo-suseong-starlight",name:"별빛 어린이집",region:"대구 수성구",type:"가정",address:"대구 수성구 (예시 주소)",waiting:3,capacity:20,enrolled:18},
{facilityId:"demo-suseong-dreamwork",name:"꿈나무 직장 어린이집",region:"대구 수성구",type:"직장",address:"대구 수성구 (예시 주소)",waiting:0,capacity:60,enrolled:55},
{facilityId:"demo-dalseo-hanmaum",name:"한마음 어린이집",region:"대구 달서구",type:"민간",address:"대구 달서구 (예시 주소)",waiting:17,capacity:55,enrolled:52},
{facilityId:"demo-dalseo-forest",name:"아이숲 어린이집",region:"대구 달서구",type:"국공립",address:"대구 달서구 (예시 주소)",waiting:6,capacity:70,enrolled:68},
{facilityId:"demo-yeongtong-happy",name:"영통 행복 어린이집",region:"수원시 영통구",type:"국공립",address:"수원시 영통구 (예시 주소)",waiting:0,capacity:90,enrolled:84},
{facilityId:"demo-cheonan-sprout",name:"새싹 어린이집",region:"천안시 서북구",type:"가정",address:"천안시 서북구 (예시 주소)",waiting:4,capacity:20,enrolled:19},
{facilityId:"demo-heungdeok-dream",name:"청주 꿈 어린이집",region:"청주시 흥덕구",type:"민간",address:"청주시 흥덕구 (예시 주소)",waiting:9,capacity:50,enrolled:46}];
let regions=DEMO_REGIONS,facilities=DEMO_FACILITIES,allFacilities=DEMO_FACILITIES,liveData=false,liveError="",liveMeta=null;
const regionSelect=document.querySelector("#regionSelect"),regionCards=document.querySelector("#regionCards"),facilityList=document.querySelector("#facilityList"),statusEl=document.querySelector("#dataStatus"),dataQualityDetails=document.querySelector("#dataQualityDetails");
const dataFreshnessDetails=document.querySelector("#dataFreshnessDetails");
const savedRegionComparison=document.querySelector("#savedRegionComparison"),savedRegionComparisonHint=document.querySelector("#savedRegionComparisonHint");
const facilitySearch=document.querySelector("#facilitySearch"),typeFilter=document.querySelector("#typeFilter"),zeroFilter=document.querySelector("#zeroFilter");
const savedSearchForm=document.querySelector("#savedSearchForm"),savedSearchName=document.querySelector("#savedSearchName"),savedSearchStatus=document.querySelector("#savedSearchStatus"),savedSearchList=document.querySelector("#savedSearchList");
const saveRegionButton=document.querySelector("#saveRegionButton"),savedRegionStatus=document.querySelector("#savedRegionStatus"),savedRegionList=document.querySelector("#savedRegionList");
const savedFacilityStatus=document.querySelector("#savedFacilityStatus"),savedFacilityList=document.querySelector("#savedFacilityList");
// Saved regions/searches/facilities are on hold (needs login for cross-device use). Flip to re-enable.
const SAVED_FEATURES_ENABLED=false;
let focusedFacilityId=null;
// Split data (data/index.json + data/sido/*.json): the page first loads the small index,
// then each 시·도 file on demand. splitIndex is null when only data/facilities.json exists.
let splitIndex=null;const sidoLoads=new Map();
// 내 주변 mode: {lat,lon,radiusKm} while active. The position stays in this page only.
let nearby=null;
const statusFilter=document.querySelector("#statusFilter");
let facilityMap=null,markerLayer=null;
// "대기 없음" (owner decision 2026-12-08): a reported 0 or, for live data, a blank waitlist.
// The live API never reports a total of 0, so blank and 0 are shown the same way.
// Stored values stay null; operating status (휴지/재개) is shown separately.
// 직장·협동 어린이집 take employees' / members' children and publish no waitlist,
// so a blank there means "not public", not "nobody waiting".
function isWorkplace(f){return liveData&&f.waiting==null&&(f.type==="직장"||f.type==="협동");}
function isNoWait(f){return f.waiting===0||(liveData&&f.waiting==null&&!isWorkplace(f));}
// Default views show operating facilities only (정상·재개; blank status counts as operating).
// 휴지/재개/폐지 are reachable through the status filter on the 대기 현황 tab.
function isOperating(f){return !f.status||f.status==="정상"||f.status==="재개";}
function expandColumnar(data){
  if(!data||data.format!=="columnar_v1")return data;
  if(!Array.isArray(data.fields)||!Array.isArray(data.rows))throw Error("Malformed columnar data");
  const fields=data.fields.map(String);
  return {...data,facilities:data.rows.map(row=>{const o={};fields.forEach((k,i)=>{if(Array.isArray(row)&&i<row.length)o[k]=row[i];});return o;})};
}
function num(v){if(v==null||v==="")return null;const n=Number(String(v).replace(/,/g,""));return Number.isFinite(n)?n:null;}
function escapeHtml(value){return String(value??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");}
function mapApiRows(rows){return rows.map(r=>{const ages=[r.wait_0,r.wait_1,r.wait_2,r.wait_3,r.wait_4,r.wait_5,r.wait_6_plus].map(num);let waiting=num(r.wait_total);if(waiting===null&&ages.every(v=>v!==null))waiting=ages.reduce((a,b)=>a+b,0);return{name:String(r.name||"이름 미확인 시설"),region:[r.sido,r.sigungu].filter(Boolean).map(String).join(" ")||"지역 미분류",sido:String(r.sido||""),sigungu:String(r.sigungu||""),type:String(r.type||"유형 미확인"),address:String(r.address||"주소 미확인"),waiting,capacity:num(r.capacity),enrolled:num(r.enrolled),facilityId:r.facility_id==null?null:String(r.facility_id).trim()||null,ages,status:r.status==null?"":String(r.status),pauseBegin:r.pause_begin?String(r.pause_begin):"",pauseEnd:r.pause_end?String(r.pause_end):"",closedDate:r.closed_date?String(r.closed_date):"",dong:r.dong?String(r.dong):"",latitude:num(r.latitude),longitude:num(r.longitude),dataDate:r.data_date==null?"":String(r.data_date)};});}
function populateRegions(){
  regionSelect.replaceChildren();
  const all=document.createElement("option");
  all.value="all";
  all.textContent="전체 지역";
  regionSelect.append(all);
  groupRegionOptions(regions).forEach(group=>{
    const optgroup=document.createElement("optgroup");
    optgroup.label=group.parent;
    group.options.forEach(option=>{
      const o=document.createElement("option");
      o.value=option.value;
      o.textContent=option.label;
      optgroup.append(o);
    });
    regionSelect.append(optgroup);
  });
  const sidos=splitIndex?splitIndex.sidos.map(x=>x.sido):[...new Set(facilities.map(f=>f.sido).filter(Boolean))];
  sidos.forEach(sido=>{const o=document.createElement("option");o.value=sidoSelectionValue(sido);o.textContent=sido+" 전체";regionSelect.append(o);});
}
function selectedRegion(){return regionSelect.value;}
function renderSummary(){
  const rs=selectedRegionRecords();
  const fac=rs.reduce((s,r)=>s+r.facilities,0);
  const known=rs.reduce((s,r)=>s+(r.waitingFacilities||0),0);
  const missing=fac-known;
  const recsHaveWorkplace=rs.length&&rs.every(x=>typeof x.workplaceNoWait==="number");
  const workplace=recsHaveWorkplace?rs.reduce((a,x)=>a+x.workplaceNoWait,0):facilities.filter(f=>matchesSelection(selectedRegion(),f.region,f.sido,f.dong||null)&&isWorkplace(f)).length;
  const wait=known?rs.reduce((s,r)=>s+(r.waiting??0),0):null;
  const demoWait=rs.reduce((s,r)=>s+(r.waiting||0),0);
  const stats=document.querySelector("#summaryStats");
  stats.innerHTML=liveData
    ? '<div class="stat"><span>시설 수</span><strong>'+fac.toLocaleString()+'개</strong></div><div class="stat"><span>확인된 대기 합계</span><strong>'+(wait===null?"—":wait.toLocaleString())+'명</strong><small>대기 확인 시설 '+(known+Math.max(0,missing-workplace)).toLocaleString()+' / '+fac.toLocaleString()+'개'+(workplace?' · 직장·협동(대기 비공개) '+workplace.toLocaleString()+'곳':'')+'</small></div>'
    : '<div class="stat"><span>시설 수 (예시)</span><strong>'+fac.toLocaleString()+'개</strong></div><div class="stat"><span>대기 인원 (예시)</span><strong>'+demoWait.toLocaleString()+'명</strong></div>';
}
function renderRegions(){
  const rs=selectedRegionRecords();
  const max=Math.max(1,...regions.map(r=>r.avg||0));
  regionCards.innerHTML=rs.map(r=>{
    const waiting=r.waiting===null?"—":r.waiting.toLocaleString();
    const avg=r.avg==null?"—":r.avg.toFixed(1);
    const known=liveData?(r.waitingFacilities||0):r.facilities;
    const missing=liveData?(r.missingWaitlistFacilities||0):0;
    const zeroRate=liveData
      ? (r.zeroWaitRate==null?"—":Math.round(r.zeroWaitRate*100)+"%")
      : (known?Math.round((r.zero||0)/known*100)+"%":"—");
    return '<article class="region-card"><h3>'+escapeHtml(r.name)+'</h3><p>'+escapeHtml(r.district||"지역")+' · 시설 '+r.facilities+'개'+(liveData?'':' (예시)')+'</p><div class="region-metrics">'
      +'<div class="metric"><small>'+(liveData?'확인된 대기 합계':'총 대기 (예시)')+'</small><strong>'+waiting+(liveData?'건':'명')+'</strong></div>'
      +'<div class="metric"><small>'+(liveData?'대기 확인 시설당 평균':'시설당 평균 (예시)')+'</small><strong>'+avg+'건</strong></div>'
      +'<div class="metric"><small>'+(liveData?'대기 0건 시설':'대기 0명 시설 (예시)')+'</small><strong>'+(r.zero||0)+'개</strong></div>'
      +'<div class="metric"><small>'+(liveData?'0건 비율 (확인 시설 기준)':'0명 비율 (예시)')+'</small><strong>'+zeroRate+'</strong></div>'
      +'<div class="metric"><small>'+(liveData?'대기 없음·비공개 시설':'대기 정보 없음 (예시)')+'</small><strong>'+missing+'개</strong></div>'
      +'</div><div class="bar"><i style="width:'+Math.min(100,(r.avg||0)/max*100)+'%"></i></div></article>';
  }).join("");
}
function renderFacilities(){
  const statusSel=statusFilter?statusFilter.value:"operating";
  const source=statusSel==="operating"?facilities:allFacilities.filter(f=>f.status===statusSel);
  let rows=nearby?nearbyRows(source):source.filter(f=>matchesSelection(selectedRegion(),f.region,f.sido,f.dong||null));
  if(!nearby&&splitIndex){
    const sel=selectedRegion(),sido=sidoOfSelection(sel);
    const msg=sel==="all"?"시·도를 고르거나 '내 주변 어린이집'을 누르면 어린이집 목록이 나타납니다.":!isSidoLoaded(sido)?"어린이집 목록을 불러오는 중입니다…":"";
    if(msg){facilityList.replaceChildren();const m=document.createElement("div");m.className="empty";m.textContent=msg;facilityList.append(m);return;}
  }
  const q=facilitySearch.value.trim().toLowerCase(),type=typeFilter.value,zero=zeroFilter.checked;
  if(focusedFacilityId)rows=rows.filter(f=>String(f.facilityId||"")===focusedFacilityId);
  if(q)rows=rows.filter(f=>String(f.name||"").toLowerCase().includes(q));
  if(type!=="all")rows=rows.filter(f=>f.type===type);
  if(zero)rows=rows.filter(isNoWait);
  facilityList.replaceChildren();
  if(!rows.length){const empty=document.createElement("div");empty.className="empty";empty.textContent="조건에 맞는 시설이 없습니다.";facilityList.append(empty);return;}
  const saved=readSavedFacilities();
  const LIMIT=200,total=rows.length;
  if(total>LIMIT)rows=rows.slice(0,LIMIT);
  rows.forEach(f=>{
    const card=document.createElement("article");card.className="facility-card";
    if(f.facilityId)card.dataset.facilityId=String(f.facilityId);
    const details=document.createElement("div");details.className="facility-details";
    const heading=document.createElement("h3");heading.textContent=f.name||"이름 미확인 시설";
    const mapLinks=document.createElement("div");mapLinks.className="map-links";
    for(const [label,web,app,cls] of [["네이버 지도",naverMapUrl(f),naverAppUrl(f,location.hostname),"naver"],["카카오맵",kakaoMapUrl(f),kakaoAppUrl(f),"kakao"]]){
      const a=document.createElement("a");a.href=web;a.target="_blank";a.rel="noopener noreferrer";a.className="map-link "+cls;a.title=label+"에서 보기";
      const ic=document.createElement("span");ic.className="map-ico";ic.setAttribute("aria-hidden","true");
      a.append(ic,document.createTextNode(label));
      a.addEventListener("click",ev=>{if(!isPhone(navigator.userAgent))return;ev.preventDefault();openApp(app,web);});
      mapLinks.append(a);
    }
    const lines=[(nearby&&f._distanceKm!=null?"📍 "+formatKm(f._distanceKm)+" · ":"")+String(f.region||"지역 미확인")+" · "+String(f.type||"유형 미확인"),String(f.address||"주소 미확인")];
    const seats=[];if(f.capacity!=null)seats.push("정원 "+Number(f.capacity).toLocaleString()+"명");if(f.enrolled!=null)seats.push("현원 "+Number(f.enrolled).toLocaleString()+"명");
    if(seats.length)lines.push(seats.join(" · "));
    if(statusSel!=="operating"&&f.closedDate)lines.push("폐지일자: "+f.closedDate);
    if(statusSel!=="operating"&&f.status==="휴지")lines.push("휴업 기간: "+(f.pauseBegin||"시작일 미확인")+" ~ "+(f.pauseEnd||"종료일 미확인"));
    const opn=openInfo(f);if(opn)lines.push("지역개방 모집: "+opn.ages+" · ~"+opn.end+" (아이사랑 "+(wpInfo.openChecked||"")+" 기준)");
    const info=document.createElement("p");info.textContent=lines.join("\n");details.append(info);
    if(Array.isArray(f.ages)&&f.ages.some(v=>v!=null)){
      const labels=["0세","1세","2세","3세","4세","5세","6세+"];
      const ageBox=document.createElement("div");ageBox.className="age-waits";ageBox.setAttribute("aria-label","연령별 대기 인원");
      const cap=document.createElement("span");cap.className="age-waits-title";cap.textContent="연령별 대기";ageBox.append(cap);
      const grid=document.createElement("div");grid.className="age-grid";
      f.ages.forEach((v,i)=>{const cell=document.createElement("div");cell.className="age-cell"+(v>0?" has-wait":"");const l=document.createElement("small");l.textContent=labels[i];const n=document.createElement("strong");n.textContent=v==null?"-":Number(v).toLocaleString();cell.append(l,n);grid.append(cell);});
      ageBox.append(grid);details.append(ageBox);
    }
    const badge=document.createElement("span");badge.className="facility-badge"+(isNoWait(f)?" zero":f.waiting==null?" unknown":"");
    if(isWorkplace(f))badge.title="공공데이터에 대기 인원이 공개되지 않은 어린이집입니다. 입소 가능 여부는 어린이집에 문의하세요.";
    badge.textContent=f.waiting==null?(isWorkplace(f)?(isEmployerType(f)?"대기 비공개":f.type+" 어린이집 · 대기 비공개"):liveData?"대기 없음":"대기 확인 불가"):(liveData?"대기 "+Number(f.waiting).toLocaleString()+"명":"대기 "+Number(f.waiting).toLocaleString()+"명 (예시)");
    const save=document.createElement("button");save.type="button";save.className="saved-facility-save";if(!SAVED_FEATURES_ENABLED)save.hidden=true;
    const facilityId=typeof f.facilityId==="string"?f.facilityId.trim():"";
    const isSaved=facilityId&&saved.some(item=>item.facilityId===facilityId);
    save.textContent=isSaved?"저장됨":"관심 시설 저장";save.disabled=!facilityId||Boolean(isSaved);
    save.setAttribute("aria-label",isSaved?heading.textContent+" 관심 시설 저장됨":heading.textContent+" 관심 시설 저장");
    if(facilityId)save.dataset.saveFacility=facilityId;else save.title="시설 고유 ID가 없어 저장할 수 없습니다.";
    const head=document.createElement("div");head.className="facility-head";
    const typeChip=document.createElement("span");typeChip.className="type-chip type-"+(TYPE_CLASS[f.type]||"other");typeChip.textContent=f.type||"유형 미상";
    const actions=document.createElement("div");actions.className="facility-actions";actions.append(typeChip,badge,save);
    const op=openInfo(f);if(op){const ob=document.createElement("span");ob.className="status-pill status-open";ob.textContent="지역개방 모집 중";ob.title="재직자가 아니어도 지역 주민이 신청할 수 있도록 모집 중입니다.";heading.append(" ",ob);}
    if(isEmployerType(f)){const wp=document.createElement("span");wp.className="status-pill status-workplace";wp.textContent="직장·재직자 어린이집";wp.title="회사·기관이 소속 근로자를 위해 설치한 어린이집입니다. 재직자가 아니어도 접수할 수 있는 곳이 있으니 어린이집에 문의하세요.";heading.append(" ",wp);}
    if(statusSel!=="operating"&&f.status&&f.status!=="정상"){const st=document.createElement("span");st.className="status-pill status-"+(f.status==="휴지"?"pause":"other");st.textContent=f.status==="휴지"?"휴업 중":f.status==="재개"?"운영 재개":f.status==="폐지"?"폐지":f.status;heading.append(" ",st);}
    const titleBox=document.createElement("div");titleBox.className="facility-title";titleBox.append(heading,mapLinks);head.append(titleBox,actions);card.append(head,details);facilityList.append(card);
  });
  if(total>LIMIT){const more=document.createElement("p");more.className="empty";more.textContent="총 "+total.toLocaleString()+"곳 중 "+LIMIT+"곳만 표시합니다. 지역을 선택하거나 시설명으로 검색하세요.";facilityList.append(more);}
}function render(){
 const dates=liveMeta?.source_data_dates?.length?liveMeta.source_data_dates:[...new Set(facilities.map(f=>f.dataDate).filter(Boolean))];
 const sourceDate=liveMeta?.source_data_date||(dates.length===1?dates[0]:null);
 const dateLabel=sourceDate?"기준일 "+sourceDate:dates.length>1?"시설별 기준일 혼재":"기준일 미확인";
 const collectedAt=liveMeta?.collected_at?new Date(liveMeta.collected_at):null;
 const collectionLabel=collectedAt&&!Number.isNaN(collectedAt.getTime())?collectedAt.toLocaleString("ko-KR",{timeZone:"Asia/Seoul",year:"numeric",month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit"})+" 수집":"수집 시각 확인 불가";
 statusEl.textContent=liveData?collectionLabel:"가상 데모 데이터 · 실제 현황 아님";
 statusEl.className="data-status "+(liveData?"live":"demo");
 if(liveData){
   statusEl.title="";
   dataQualityDetails.textContent=formatDataQualityDetails(liveMeta,facilities.length);
   dataFreshnessDetails.textContent=formatDataFreshness(liveMeta);
 }else{
   statusEl.title=liveError&&!liveData?"Backend 연결 오류: "+liveError:"";
   dataQualityDetails.textContent="가상 데모에는 실제 기준일 품질 진단이 없습니다.";
   dataFreshnessDetails.textContent="가상 데모에는 실제 데이터 최신성 정보가 없습니다.";
 }
 syncUrl();renderSummary();renderRegions();renderFacilities();renderSavedRegionComparison();renderLiveLabels();renderMap();renderPicker();renderTitles();
}
async function tryLoadIndex(){
  try{
    const res=await fetch("data/index.json",{cache:"no-store"});if(!res.ok)return false;
    const idx=await res.json();
    if(idx.format!=="split_v1"||idx.source!=="official_api"||!Array.isArray(idx.sidos)||!Array.isArray(idx.regions))return false;
    splitIndex=idx;regions=idx.regions;facilities=[];allFacilities=[];
    liveMeta=idx.meta&&typeof idx.meta==="object"?idx.meta:null;liveData=true;liveError="";
    return true;
  }catch{return false;}
}
function ensureSido(sido){
  if(!splitIndex||!sido)return Promise.resolve();
  if(sidoLoads.has(sido))return sidoLoads.get(sido);
  const entry=splitIndex.sidos.find(x=>x.sido===sido);if(!entry)return Promise.resolve();
  const p=fetch("data/"+String(entry.file).replace(/^\/+/,""),{cache:"no-store"}).then(res=>{if(!res.ok)throw Error("HTTP "+res.status);return res.json();}).then(data=>{
    const mapped=mapApiRows(expandColumnar(data).facilities);
    allFacilities=allFacilities.concat(mapped);facilities=facilities.concat(mapped.filter(isOperating));
  }).catch(()=>{sidoLoads.delete(sido);});
  sidoLoads.set(sido,p);return p;
}
function sidoOfSelection(value){
  const sel=parseSelection(value);
  if(sel.kind==="sido")return sel.sido;
  if(sel.kind==="region"||sel.kind==="dong")return regions.find(x=>x.name===sel.region)?.district||"";
  return "";
}
function isSidoLoaded(sido){return !splitIndex||(sido&&sidoLoads.has(sido)&&facilities.some(f=>f.sido===sido));}
async function tryLoadLive(){if(await tryLoadIndex()){populateRegions();render();await applyUrlState();return;}try{const res=await fetch("data/facilities.json",{cache:"no-store"});if(!res.ok)throw Error("Data HTTP "+res.status);const data=expandColumnar(await res.json());if(data.source!=="official_api"||!Array.isArray(data.facilities))throw Error("Unexpected data payload");if(!Number.isInteger(data.count)||data.count!==data.facilities.length)throw Error("Record count does not match facilities");const mapped=mapApiRows(data.facilities);if(!mapped.length)throw Error("No usable facility records");allFacilities=mapped;facilities=mapped.filter(isOperating);regions=buildRegions(facilities);liveMeta=data.meta&&typeof data.meta==="object"?data.meta:null;liveData=true;liveError="";}catch(e){liveData=false;liveError=e.message||String(e);liveMeta=null;facilities=DEMO_FACILITIES;allFacilities=DEMO_FACILITIES;regions=DEMO_REGIONS;}populateRegions();render();}
function showSavedSearchStatus(message,isError=false){savedSearchStatus.textContent=message;savedSearchStatus.className="saved-search-status"+(isError?" error":"");}
function savedSearchDescription(item){return [selectionLabel(item.region),item.query||"시설명 전체",item.type==="all"?"전체 유형":item.type,item.zeroWait?"대기 없음":"전체 대기"].join(" · ");}
function createSavedSearchId(){try{if(typeof crypto!=="undefined"&&crypto.randomUUID)return crypto.randomUUID();}catch{}return Date.now()+"-"+Math.random().toString(36).slice(2,10);}
function renderSavedSearches(){savedSearchList.replaceChildren();const items=readSavedSearches();if(!items.length){const empty=document.createElement("p");empty.className="saved-search-empty";empty.textContent="저장된 검색 조건이 없습니다.";savedSearchList.append(empty);return;}items.forEach(item=>{const row=document.createElement("article");row.className="saved-search-item";const info=document.createElement("div");info.className="saved-search-info";const name=document.createElement("strong");name.textContent=item.name;const meta=document.createElement("small");meta.textContent=savedSearchDescription(item);info.append(name,meta);const actions=document.createElement("div");actions.className="saved-search-actions";const load=document.createElement("button");load.type="button";load.className="saved-search-load";load.textContent="불러오기";load.dataset.loadSavedSearch=item.id;load.setAttribute("aria-label",item.name+" 검색 조건 불러오기");const remove=document.createElement("button");remove.type="button";remove.className="saved-search-delete";remove.textContent="삭제";remove.dataset.deleteSavedSearch=item.id;remove.setAttribute("aria-label",item.name+" 검색 조건 삭제");actions.append(load,remove);row.append(info,actions);savedSearchList.append(row);});}
function applySavedSearch(item){const regionExists=[...regionSelect.options].some(option=>option.value===item.region);regionSelect.value=regionExists?item.region:"all";facilitySearch.value=item.query;typeFilter.value=[...typeFilter.options].some(option=>option.value===item.type)?item.type:"all";zeroFilter.checked=item.zeroWait;render();showSavedSearchStatus(regionExists?"저장된 검색 조건을 적용했습니다.":"저장된 지역을 찾을 수 없어 전체 지역으로 적용했습니다.",!regionExists);}
savedSearchForm.addEventListener("submit",event=>{event.preventDefault();const region=selectedRegion(),query=facilitySearch.value.trim(),type=typeFilter.value,zeroWait=zeroFilter.checked;const generatedName=[selectionLabel(region),query||"시설명 전체",type==="all"?"전체 유형":type,zeroWait?"대기 0명":"전체 대기"].join(" · ").slice(0,60);const item={id:createSavedSearchId(),name:savedSearchName.value.trim()||generatedName,region,query,type,zeroWait,savedAt:new Date().toISOString()};const result=saveSavedSearch(item);if(result.ok){savedSearchName.value="";renderSavedSearches();showSavedSearchStatus("검색 조건을 저장했습니다.");}else{const messages={duplicate:"같은 이름과 조건의 검색이 이미 저장되어 있습니다.",limit:"저장 한도(20개)에 도달했습니다. 기존 조건을 삭제한 후 저장하세요.", "storage-unavailable":"브라우저 저장 기능을 사용할 수 없습니다.","storage-error":"브라우저 저장 공간에 기록하지 못했습니다.","invalid":"저장 조건을 확인해주세요."};showSavedSearchStatus(messages[result.reason]||"저장하지 못했습니다.",true);}});
savedSearchList.addEventListener("click",event=>{const loadButton=event.target.closest("button[data-load-saved-search]");if(loadButton){const item=readSavedSearches().find(entry=>entry.id===loadButton.dataset.loadSavedSearch);if(item)applySavedSearch(item);return;}const deleteButton=event.target.closest("button[data-delete-saved-search]");if(deleteButton){const result=removeSavedSearch(deleteButton.dataset.deleteSavedSearch);renderSavedSearches();showSavedSearchStatus(result.ok?"검색 조건을 삭제했습니다.":"검색 조건을 삭제하지 못했습니다.",!result.ok);}});
function showSavedRegionStatus(message,isError=false){savedRegionStatus.textContent=message;savedRegionStatus.className="saved-region-status"+(isError?" error":"");}
function createSavedRegionId(){try{if(typeof crypto!=="undefined"&&crypto.randomUUID)return crypto.randomUUID();}catch{}return Date.now()+"-"+Math.random().toString(36).slice(2,10);}
function comparisonMetric(card,label,value,detail){
  const metric=document.createElement("div");metric.className="saved-region-comparison-metric";
  const title=document.createElement("span");title.textContent=label;
  const strong=document.createElement("strong");strong.textContent=value;
  const note=document.createElement("small");note.textContent=detail;
  metric.append(title,strong,note);card.append(metric);
}
function renderSavedRegionComparison(){
  savedRegionComparison.replaceChildren();
  const items=readSavedRegions();
  if(!items.length){savedRegionComparisonHint.textContent="관심 지역을 저장하면 현재 데이터 기준으로 요약을 비교할 수 있습니다.";return;}
  const rows=buildSavedRegionComparison(regions,items,{liveData});
  savedRegionComparisonHint.textContent=items.length===1
    ?"저장 지역 1곳입니다. 다른 지역을 저장하면 함께 비교할 수 있습니다. 대기 합계는 시설별 합이며 동일 아동이 여러 시설에 중복될 수 있습니다."
    :"저장된 지역의 현재 요약을 비교합니다. 대기 합계는 확인된 시설의 합이며 부분 합계일 수 있고, 동일 아동이 여러 시설에 대기할 수 있습니다.";
  rows.forEach(row=>{
    const card=document.createElement("article");card.className="saved-region-comparison-card";
    const heading=document.createElement("h4");heading.textContent=row.region;card.append(heading);
    if(!row.available){
      const unavailable=document.createElement("p");unavailable.className="saved-region-comparison-unavailable";unavailable.textContent=row.reason;card.append(unavailable);savedRegionComparison.append(card);return;
    }
    const facilityValue=row.facilities===null?"확인 불가":row.facilities.toLocaleString()+"개";
    const waitingValue=row.waiting===null?"확인 불가":liveData
      ?row.waiting.toLocaleString()+"건"+(row.totalComplete?"":"*")
      :row.waiting.toLocaleString()+"명 (예시)";
    const waitingDetail=liveData
      ?row.totalComplete?"모든 시설 대기 정보 확인":row.coverageValid&&row.facilities>0?"확인된 시설 기준 · 부분 합계":"대기 정보 확인 범위 불명 · 합계 검증 필요"
      :"가상 집계 · 실제 데이터 아님";
    const averageValue=row.average===null?"확인 불가":liveData
      ?row.average.toFixed(1)+"건"
      :row.average.toFixed(1)+"명 (예시)";
    const averageDetail=liveData?"대기 확인 시설당 평균":"가상 평균 · 실제 데이터 아님";
    const zeroValue=row.zeroWaitFacilities===null?"확인 불가":liveData
      ?row.zeroWaitFacilities.toLocaleString()+"개"
      :row.zeroWaitFacilities.toLocaleString()+"개 (예시)";
    const zeroDetail=liveData?"대기 0건 시설":"가상 시설 수 · 실제 데이터 아님";
    let coverageValue="확인 불가",coverageDetail="시설별 대기 원자료가 없습니다.";
    if(liveData&&row.coverage!==null){
      coverageValue=row.knownFacilities.toLocaleString()+"/"+row.facilities.toLocaleString()+"개 · "+(row.coverage*100).toFixed(1)+"%";
      coverageDetail="대기 없음·비공개 "+row.missingWaitlistFacilities.toLocaleString()+"개";
    }else if(liveData){
      coverageDetail="시설 수 또는 대기 확인 수를 검증할 수 없습니다.";
    }
    const metrics=document.createElement("div");metrics.className="saved-region-comparison-metrics";
    comparisonMetric(metrics,"시설 수",facilityValue,"현재 데이터 기준");
    comparisonMetric(metrics,"대기 합계",waitingValue,waitingDetail);
    comparisonMetric(metrics,"시설당 평균",averageValue,averageDetail);
    comparisonMetric(metrics,"대기 0건 시설",zeroValue,zeroDetail);
    comparisonMetric(metrics,"대기 확인률",coverageValue,coverageDetail);
    card.append(metrics);savedRegionComparison.append(card);
  });
}
function renderSavedRegions(){
  savedRegionList.replaceChildren();const items=readSavedRegions();
  if(!items.length){const empty=document.createElement("p");empty.className="saved-region-empty";empty.textContent="저장된 관심 지역이 없습니다.";savedRegionList.append(empty);renderSavedRegionComparison();return;}
  items.forEach(item=>{const row=document.createElement("article");row.className="saved-region-item";const info=document.createElement("div");info.className="saved-region-info";const name=document.createElement("strong");name.textContent=item.region;const meta=document.createElement("small");const date=new Date(item.savedAt);meta.textContent="저장일 "+(Number.isNaN(date.getTime())||date.getTime()===0?"날짜 미확인":date.toLocaleDateString("ko-KR"));info.append(name,meta);const actions=document.createElement("div");actions.className="saved-region-actions";const load=document.createElement("button");load.type="button";load.className="saved-region-load";load.textContent="지역 보기";load.dataset.loadSavedRegion=item.id;load.setAttribute("aria-label",item.region+" 선택");const remove=document.createElement("button");remove.type="button";remove.className="saved-region-delete";remove.textContent="삭제";remove.dataset.deleteSavedRegion=item.id;remove.setAttribute("aria-label",item.region+" 관심 지역 삭제");actions.append(load,remove);row.append(info,actions);savedRegionList.append(row);});
  renderSavedRegionComparison();
}
function applySavedRegion(item){const exists=[...regionSelect.options].some(option=>option.value===item.region);if(!exists){showSavedRegionStatus("저장된 지역을 현재 데이터에서 찾을 수 없습니다.",true);return;}regionSelect.value=item.region;render();showSavedRegionStatus("저장된 관심 지역을 선택했습니다.");}
saveRegionButton.addEventListener("click",()=>{const region=selectedRegion();if(parseSelection(region).kind!=="region"){showSavedRegionStatus("구·군을 선택한 뒤 저장하세요.",true);return;}const result=saveSavedRegion({id:createSavedRegionId(),region,savedAt:new Date().toISOString()});if(result.ok){renderSavedRegions();showSavedRegionStatus("관심 지역을 저장했습니다.");}else{const messages={duplicate:"이미 저장된 관심 지역입니다.","duplicate-id":"저장 식별자가 중복되었습니다. 다시 시도하세요.",limit:"저장 한도(20개)에 도달했습니다. 기존 지역을 삭제한 후 저장하세요.","storage-unavailable":"브라우저 저장 기능을 사용할 수 없습니다.","storage-error":"브라우저 저장 공간에 기록하지 못했습니다.",invalid:"지역 정보를 확인해주세요."};showSavedRegionStatus(messages[result.reason]||"저장하지 못했습니다.",true);}});
savedRegionList.addEventListener("click",event=>{const loadButton=event.target.closest("button[data-load-saved-region]");if(loadButton){const item=readSavedRegions().find(entry=>entry.id===loadButton.dataset.loadSavedRegion);if(item)applySavedRegion(item);return;}const deleteButton=event.target.closest("button[data-delete-saved-region]");if(deleteButton){const result=removeSavedRegion(deleteButton.dataset.deleteSavedRegion);renderSavedRegions();showSavedRegionStatus(result.ok?"관심 지역을 삭제했습니다.":"관심 지역을 삭제하지 못했습니다.",!result.ok);}});
function showSavedFacilityStatus(message,isError=false){savedFacilityStatus.textContent=message;savedFacilityStatus.className="saved-facility-status"+(isError?" error":"");}
function renderSavedFacilities(){
  savedFacilityList.replaceChildren();const items=readSavedFacilities();
  if(!items.length){const empty=document.createElement("p");empty.className="saved-facility-empty";empty.textContent="저장된 관심 시설이 없습니다.";savedFacilityList.append(empty);return;}
  items.forEach(item=>{
    const row=document.createElement("article");row.className="saved-facility-item";
    const info=document.createElement("div");info.className="saved-facility-info";
    const name=document.createElement("strong");name.textContent=item.name;
    const meta=document.createElement("small");meta.textContent=[item.region,item.type].filter(Boolean).join(" · ");
    info.append(name,meta);if(item.address){const address=document.createElement("small");address.textContent=item.address;info.append(address);}
    const actions=document.createElement("div");actions.className="saved-facility-actions";
    const load=document.createElement("button");load.type="button";load.className="saved-facility-load";load.textContent="시설 찾기";load.dataset.loadSavedFacility=item.facilityId;load.setAttribute("aria-label",item.name+" 시설 찾기");
    const remove=document.createElement("button");remove.type="button";remove.className="saved-facility-delete";remove.textContent="삭제";remove.dataset.deleteSavedFacility=item.facilityId;remove.setAttribute("aria-label",item.name+" 관심 시설 삭제");
    actions.append(load,remove);row.append(info,actions);savedFacilityList.append(row);
  });
}
function applySavedFacility(item){
  const current=facilities.find(f=>String(f.facilityId||"")===item.facilityId);
  if(!current){showSavedFacilityStatus("저장된 시설을 현재 데이터에서 찾을 수 없습니다. 데이터가 갱신되었을 수 있습니다.",true);return;}
  const regionExists=[...regionSelect.options].some(option=>option.value===current.region);
  if(!regionExists){showSavedFacilityStatus("저장된 시설의 지역을 현재 데이터에서 찾을 수 없습니다.",true);return;}
  regionSelect.value=current.region;facilitySearch.value=current.name||item.name;typeFilter.value="all";zeroFilter.checked=false;focusedFacilityId=item.facilityId;render();
  const card=[...facilityList.querySelectorAll("article[data-facility-id]")].find(element=>element.dataset.facilityId===item.facilityId);
  card?.scrollIntoView({behavior:"smooth",block:"start"});showSavedFacilityStatus("저장된 시설을 목록에서 찾았습니다.");
}
facilityList.addEventListener("click",event=>{
  const button=event.target.closest("button[data-save-facility]");if(!button)return;
  const facility=facilities.find(f=>String(f.facilityId||"")===button.dataset.saveFacility);if(!facility)return;
  const result=saveSavedFacility({facilityId:facility.facilityId,name:facility.name,region:facility.region,type:facility.type,address:facility.address,savedAt:new Date().toISOString()});
  if(result.ok){renderFacilities();renderSavedFacilities();showSavedFacilityStatus("관심 시설을 저장했습니다.");}
  else{const messages={duplicate:"이미 저장된 관심 시설입니다.",limit:"저장 한도(50개)에 도달했습니다. 기존 시설을 삭제한 후 저장하세요.","storage-unavailable":"브라우저 저장 기능을 사용할 수 없습니다.","storage-error":"브라우저 저장 공간에 기록하지 못했습니다.",invalid:"시설 정보를 확인해주세요."};showSavedFacilityStatus(messages[result.reason]||"저장하지 못했습니다.",true);}
});
savedFacilityList.addEventListener("click",event=>{
  const loadButton=event.target.closest("button[data-load-saved-facility]");if(loadButton){const item=readSavedFacilities().find(entry=>entry.facilityId===loadButton.dataset.loadSavedFacility);if(item)applySavedFacility(item);return;}
  const deleteButton=event.target.closest("button[data-delete-saved-facility]");if(deleteButton){const result=removeSavedFacility(deleteButton.dataset.deleteSavedFacility);renderSavedFacilities();renderFacilities();showSavedFacilityStatus(result.ok?"관심 시설을 삭제했습니다.":"관심 시설을 삭제하지 못했습니다.",!result.ok);}
});
regionSelect.addEventListener("change",()=>{focusedFacilityId=null;render();});facilitySearch.addEventListener("input",()=>{focusedFacilityId=null;renderFacilities();});typeFilter.addEventListener("change",()=>{focusedFacilityId=null;renderFacilities();});zeroFilter.addEventListener("change",()=>{focusedFacilityId=null;renderFacilities();});populateRegions();render();renderSavedSearches();renderSavedRegions();renderSavedFacilities();tryLoadLive();

// ---- Live labels and map (real data only; demo rows are never placed on the map) ----
function renderLiveLabels(){
  const regionNote=document.querySelector("#regionNote"),eyebrow=document.querySelector("#heroEyebrow"),notice=document.querySelector("#accountNotice");
  if(regionNote)regionNote.textContent=liveData?"※ 실제 공공데이터 · 개발계정 범위":"※ 예시 데이터 · 실제 공공데이터 아님";
  if(eyebrow)eyebrow.textContent=liveData?"CHILDCARE DATA · LIVE (BETA)":"CHILDCARE DATA · DEMO";
  if(notice){const text=liveData&&liveMeta?.account_note?String(liveMeta.account_note):"";notice.textContent=text;notice.hidden=!text;}
}
function waitLabel(f){return f.waiting==null?(isWorkplace(f)?"대기 비공개":"대기 없음"):"대기 "+Number(f.waiting).toLocaleString()+"명";}
// 직장·재직자 label follows the 근로복지공단 list (content/workplace-daycares.json); the API type is the fallback until it loads.
// On phones try the map app first; if the page is still visible shortly after, the app is missing, so open the web map.
function openApp(appUrl,webUrl){
  let left=false;const onHide=()=>{if(document.hidden)left=true;};
  document.addEventListener("visibilitychange",onHide);
  window.location.href=appUrl;
  setTimeout(()=>{document.removeEventListener("visibilitychange",onHide);if(!left&&!document.hidden)window.location.href=webUrl;},1500);
}
function isEmployerType(f){return wpInfo.workplaceLoaded?Boolean(f.facilityId&&wpInfo.workplace.has(f.facilityId)):f.type==="직장";}
function openInfo(f){return f.facilityId?wpInfo.open.get(f.facilityId)||null:null;}
Promise.all(["content/workplace-daycares.json","content/regional-open.json"].map(u=>fetch(u,{cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null))).then(([w,o])=>{wpInfo=buildWorkplaceLookup(w,o,todayKst());if(facilities.length)renderFacilities();});
function renderMap(){
  const mapEl=document.querySelector("#facilityMap"),statusMap=document.querySelector("#mapStatus");
  if(!mapEl)return;
  if(!liveData){statusMap.textContent="실제 데이터가 연결되지 않아 지도를 표시하지 않습니다.";mapEl.hidden=true;return;}
  const anyCoords=splitIndex?true:facilities.some(f=>Number.isFinite(f.latitude)&&Number.isFinite(f.longitude));
  if(!anyCoords){statusMap.textContent="현재 연결된 데이터(전국 어린이집 정보조회)에는 좌표가 없어 지도를 표시하지 않습니다. 대기·좌표 데이터 승인 후 지도가 켜집니다. 아래 목록에서 시설을 확인하세요.";mapEl.hidden=true;return;}
  if(typeof window.L==="undefined"){statusMap.textContent="지도 라이브러리를 불러오지 못했습니다. 아래 목록에서 시설을 확인하세요.";mapEl.hidden=true;return;}
  mapEl.hidden=false;
  if(!facilityMap){
    facilityMap=window.L.map(mapEl,{scrollWheelZoom:false,preferCanvas:true}).setView([35.87,128.6],11);
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"&copy; OpenStreetMap contributors"}).addTo(facilityMap);
    markerLayer=window.L.layerGroup().addTo(facilityMap);
  }
  markerLayer.clearLayers();
  if(!nearby&&splitIndex&&selectedRegion()==="all"){markerLayer.clearLayers();statusMap.textContent="지역을 고르거나 '내 주변 어린이집'을 누르면 지도에 표시됩니다.";mapEl.hidden=true;return;}
  const rows=nearby?nearbyRows(facilities):facilities.filter(f=>matchesSelection(selectedRegion(),f.region,f.sido,f.dong||null));
  const placed=rows.filter(f=>Number.isFinite(f.latitude)&&Number.isFinite(f.longitude));
  placed.forEach(f=>{
    const color=isNoWait(f)?"#2e9d5b":f.waiting==null?"#9a9a9a":"#e0663a";
    const html='<div class="map-popup"><strong>'+escapeHtml(f.name)+'</strong><span>'+(isEmployerType(f)?"직장·재직자 어린이집":escapeHtml(f.type))+(openInfo(f)?" · 지역개방 모집 중":"")+' · '+escapeHtml(f.region)+'</span><span>'+escapeHtml(waitLabel(f))+'</span>'
      +(f.capacity!=null?'<span>정원 '+Number(f.capacity).toLocaleString()+'명'+(f.enrolled!=null?' · 현원 '+Number(f.enrolled).toLocaleString()+'명':'')+'</span>':'')
      +'<span>'+escapeHtml(f.address)+'</span>'+(f.dataDate?'<span>기준일 '+escapeHtml(f.dataDate)+'</span>':'')+'</div>';
    window.L.circleMarker([f.latitude,f.longitude],{radius:9,color:"#fff",weight:2,fillColor:color,fillOpacity:.9}).bindPopup(html).addTo(markerLayer);
  });
  if(nearby){window.L.circleMarker([nearby.lat,nearby.lon],{radius:7,color:"#fff",weight:3,fillColor:"#2563eb",fillOpacity:1}).bindPopup("내 위치").addTo(markerLayer);window.L.circle([nearby.lat,nearby.lon],{radius:nearby.radiusKm*1000,color:"#2563eb",weight:1,fillOpacity:.04}).addTo(markerLayer);}
  if(nearby)facilityMap.fitBounds(window.L.latLng(nearby.lat,nearby.lon).toBounds(nearby.radiusKm*2000),{padding:[20,20]});
  else if(placed.length)facilityMap.fitBounds(window.L.latLngBounds(placed.map(f=>[f.latitude,f.longitude])),{padding:[30,30],maxZoom:15});
  const missing=rows.length-placed.length;
  statusMap.textContent="지도 표시 "+placed.length.toLocaleString()+"곳"+(missing?" · 좌표 없음 "+missing.toLocaleString()+"곳(목록에만 표시)":"")+" · 초록=대기 없음, 주황=대기 있음, 회색=직장·협동(대기 비공개)";
  setTimeout(()=>facilityMap.invalidateSize(),0);
}

// ---- Region picker (시·도 → 구·군) and tabs ----
function chip(label,value,count,active){const b=document.createElement("button");b.type="button";b.className="chip"+(active?" active":"");b.dataset.region=value;b.setAttribute("aria-pressed",active?"true":"false");b.textContent=label;if(count!=null){const c=document.createElement("small");c.textContent=" "+count.toLocaleString();b.append(c);}return b;}
function chipGroup(label,chips){const wrap=document.createElement("div");wrap.className="chip-group";const h=document.createElement("span");h.className="chip-group-label";h.textContent=label;const row=document.createElement("div");row.className="chips";chips.forEach(c=>row.append(c));wrap.append(h,row);return wrap;}
// Region records for the current selection. A 동 selection is narrower than any region
// record, so its summary is built from that dong's facilities.
function selectedRegionRecords(){
  const sel=selectedRegion();
  if(parseSelection(sel).kind==="dong")return buildRegions(facilities.filter(f=>matchesSelection(sel,f.region,f.sido,f.dong||null)));
  return regions.filter(r=>matchesSelection(sel,r.name,r.district));
}
function totalOperating(){return splitIndex?splitIndex.sidos.reduce((a,x)=>a+x.count,0):facilities.length;}
function pickerTree(){
  if(!splitIndex)return buildRegionTree(facilities);
  const tree={city:[],province:[]};
  splitIndex.sidos.forEach(x=>tree[regionLevel(x.sido)].push({sido:x.sido,label:shortSidoName(x.sido),count:x.count,
    sigungus:x.sigungus.map(g=>({name:g.name,region:x.sido+" "+g.name,count:g.count,dongs:(g.dongs||[]).map(([name,count])=>({name,count}))}))}));
  return tree;
}
function renderPicker(){
  const sidoSel=document.querySelector("#sidoSelect"),note=document.querySelector("#pickerMissingNote");
  const block=document.querySelector("#sigunguBlock"),sigSel=document.querySelector("#sigunguSelect"),sigHeading=document.querySelector("#sigunguHeading");
  const dongBlock=document.querySelector("#dongBlock"),dongSel=document.querySelector("#dongSelect"),dongHeading=document.querySelector("#dongHeading"),dongNote=document.querySelector("#dongNote");
  if(!sidoSel)return;
  const tree=pickerTree(),sel=parseSelection(selectedRegion());
  const activeRegion=sel.kind==="region"||sel.kind==="dong"?sel.region:"";
  const activeSido=sel.kind==="sido"?sel.sido:activeRegion?(regions.find(x=>x.name===activeRegion)?.district||facilities.find(f=>f.region===activeRegion)?.sido||""):"";
  // Steps 2-3 always show; until their parent is chosen they hold a disabled "전체".
  const idle=(selEl)=>{fillSelect(selEl,[{value:"",label:"전체"}],[],"");selEl.disabled=true;};
  const hideSteps=()=>{idle(sigSel);idle(dongSel);dongNote.textContent="";};
  if(!tree.city.length&&!tree.province.length){hideSteps();block.hidden=true;dongBlock.hidden=true;sidoSel.closest(".picker-step").hidden=true;regionSelect.hidden=false;note.textContent="시·도 정보가 없는 예시 데이터입니다. 아래 목록에서 지역을 고르세요.";return;}
  regionSelect.hidden=true;sidoSel.closest(".picker-step").hidden=false;block.hidden=false;dongBlock.hidden=false;
  // Step 1: one dropdown, grouped 특별시·광역시 / 도.
  const sidoOpt=e=>({value:sidoSelectionValue(e.sido),label:e.label+" ("+e.count.toLocaleString()+")"});
  fillSelect(sidoSel,[{value:"all",label:"전체 ("+totalOperating().toLocaleString()+")"}],
    [{label:"특별시·광역시",options:tree.city.map(sidoOpt)},{label:"도",options:tree.province.map(sidoOpt)}].filter(g=>g.options.length),
    activeSido?sidoSelectionValue(activeSido):"all");
  note.textContent=liveData?"현재 데이터가 수집된 지역만 표시합니다.":"";
  const entry=[...tree.city,...tree.province].find(e=>e.sido===activeSido);
  if(!entry){hideSteps();return;}
  // Step 2: one dropdown for 구·시·군 (grouped), Step 3: one dropdown for 동·읍·면 (grouped).
  sigSel.disabled=false;sigHeading.textContent="구·시·군";
  fillSelect(sigSel,[{value:sidoSelectionValue(entry.sido),label:"전체 ("+entry.count.toLocaleString()+")"}],
    groupByKind(entry.sigungus,g=>sigunguKind(g.name),["구","시","군"]).map(group=>({label:group.kind,options:group.items.map(g=>({value:g.region,label:g.name+" ("+g.count.toLocaleString()+")"}))})),
    activeRegion||sidoSelectionValue(entry.sido));
  const g=entry.sigungus.find(x=>x.region===activeRegion);
  if(!g||!g.dongs.length){idle(dongSel);dongNote.textContent="";return;}
  dongSel.disabled=false;dongHeading.textContent="읍·면·동";
  fillSelect(dongSel,[{value:g.region,label:"전체 ("+g.count.toLocaleString()+")"}],
    groupByKind(g.dongs,d=>dongKind(d.name),["읍","면","동"]).map(group=>({label:group.kind,options:group.items.map(d=>({value:dongSelectionValue(g.region,d.name),label:d.name+" ("+d.count.toLocaleString()+")"}))})),
    sel.kind==="dong"?dongSelectionValue(g.region,sel.dong):g.region);
  const unknown=g.count-g.dongs.reduce((a,d)=>a+d.count,0);
  dongNote.textContent=unknown>0?"읍·면·동 미확인 "+unknown.toLocaleString()+"곳은 '전체'에서 볼 수 있습니다.":"";
}
function fillSelect(selectEl,top,groups,value){
  selectEl.replaceChildren();
  top.forEach(o=>{const opt=document.createElement("option");opt.value=o.value;opt.textContent=o.label;selectEl.append(opt);});
  groups.forEach(gr=>{const og=document.createElement("optgroup");og.label=gr.label;gr.options.forEach(o=>{const opt=document.createElement("option");opt.value=o.value;opt.textContent=o.label;og.append(opt);});selectEl.append(og);});
  selectEl.value=value;
}

function renderTitles(){
  const label=nearby?"내 주변 "+nearby.radiusKm+"km":selectionLabel(selectedRegion());
  const set=(id,t)=>{const el=document.querySelector(id);if(el)el.textContent=t;};
  set("#homeRegionTitle",label);set("#waitlistTitle",label+" 어린이집 대기 현황");set("#compareTitle",label==="전체 지역"?"지역별 비교":label+" 지역별 비교");
}
function selectRegion(value){
  nearby=null;
  const sido=sidoOfSelection(value);
  if(splitIndex&&sido&&!isSidoLoaded(sido)){setRegionValue(value);render();ensureSido(sido).then(()=>{setRegionValue(value);render();});return;}
  setRegionValue(value);focusedFacilityId=null;render();
}
function setRegionValue(value){
  if(parseSelection(value).kind==="dong"&&![...regionSelect.options].some(o=>o.value===value)){const o=document.createElement("option");o.value=value;o.textContent=selectionLabel(value);o.dataset.dynamic="1";regionSelect.append(o);}
  const exists=[...regionSelect.options].some(o=>o.value===value);
  regionSelect.value=exists?value:"all";focusedFacilityId=null;
}
document.querySelector(".picker")?.addEventListener("click",event=>{const b=event.target.closest("button[data-region]");if(b)selectRegion(b.dataset.region);});
document.querySelector("#sidoSelect")?.addEventListener("change",event=>selectRegion(event.target.value));
document.querySelector("#sigunguSelect")?.addEventListener("change",event=>selectRegion(event.target.value));
document.querySelector("#dongSelect")?.addEventListener("change",event=>selectRegion(event.target.value));
// Single page (tabs removed 2026-12-09): buttons scroll between the picker and the list.
function scrollToId(id){const el=document.querySelector(id);if(el&&el.scrollIntoView)el.scrollIntoView({behavior:"smooth",block:"start"});}
document.querySelector("#goWaitlist")?.addEventListener("click",()=>scrollToId("#facilities"));
document.querySelector("#changeRegion")?.addEventListener("click",()=>scrollToId("#region-picker"));
statusFilter?.addEventListener("change",()=>{focusedFacilityId=null;renderFacilities();});

// ---- 입소 안내: content/admission-guide.json is managed separately from the code ----
if(document.querySelector("#admissionGuide"))renderGuide({url:"content/admission-guide.json",box:document.querySelector("#admissionGuide"),title:document.querySelector("#admissionGuideTitle"),reviewed:document.querySelector("#admissionGuideReviewed"),fallback:"입소 안내를 불러오지 못했습니다. 임신육아종합포털 아이사랑(www.childcare.go.kr, 1566-3232)에서 확인하세요."});

// ---- 내 주변 어린이집 (geolocation stays in the browser; nothing is stored or sent) ----
function distanceKm(a,b,c,d){const R=6371,t=Math.PI/180,dl=(c-a)*t,dn=(d-b)*t;const h=Math.sin(dl/2)**2+Math.cos(a*t)*Math.cos(c*t)*Math.sin(dn/2)**2;return 2*R*Math.asin(Math.sqrt(h));}
function formatKm(k){return k<1?Math.round(k*1000)+"m":k.toFixed(1)+"km";}
function nearbyRows(source){
  if(!nearby)return [];
  return source.filter(f=>Number.isFinite(f.latitude)&&Number.isFinite(f.longitude))
    .map(f=>{f._distanceKm=distanceKm(nearby.lat,nearby.lon,f.latitude,f.longitude);return f;})
    .filter(f=>f._distanceKm<=nearby.radiusKm).sort((a,b)=>a._distanceKm-b._distanceKm);
}
function sidosNear(lat,lon){
  if(!splitIndex)return [];
  const pad=0.06;
  return splitIndex.sidos.filter(x=>x.bbox&&lat>=x.bbox[0]-pad&&lat<=x.bbox[2]+pad&&lon>=x.bbox[1]-pad&&lon<=x.bbox[3]+pad).map(x=>x.sido);
}
const nearbyStatus=document.querySelector("#nearbyStatus"),nearbyRadius=document.querySelector("#nearbyRadius");
function showNearbyStatus(t){if(nearbyStatus)nearbyStatus.textContent=t;}
async function startNearby(){
  if(!navigator.geolocation){showNearbyStatus("이 브라우저에서는 위치를 사용할 수 없습니다.");return;}
  showNearbyStatus("현재 위치를 확인하는 중…");
  navigator.geolocation.getCurrentPosition(async pos=>{
    const lat=pos.coords.latitude,lon=pos.coords.longitude,radiusKm=Number(nearbyRadius?.value||2);
    const sidos=sidosNear(lat,lon);
    if(splitIndex&&!sidos.length){showNearbyStatus("현재 위치 주변에는 수집된 어린이집 데이터가 없습니다.");return;}
    showNearbyStatus("주변 어린이집을 불러오는 중…");
    await Promise.all(sidos.map(ensureSido));
    nearby={lat,lon,radiusKm};render();
    const n=nearbyRows(facilities).length;
    showNearbyStatus("내 위치 "+radiusKm+"km 이내 어린이집 "+n.toLocaleString()+"곳 (가까운 순)");
    document.querySelector("#facilities")?.scrollIntoView({behavior:"smooth",block:"start"});
  },err=>{showNearbyStatus(err&&err.code===1?"위치 권한이 거부되었습니다. 브라우저 설정에서 위치 사용을 허용해 주세요.":"위치를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");},{enableHighAccuracy:false,timeout:15000,maximumAge:300000});
}
document.querySelector("#nearbyButton")?.addEventListener("click",startNearby);
nearbyRadius?.addEventListener("change",()=>{if(nearby){nearby.radiusKm=Number(nearbyRadius.value);render();showNearbyStatus("내 위치 "+nearby.radiusKm+"km 이내 어린이집 "+nearbyRows(facilities).length.toLocaleString()+"곳 (가까운 순)");}});
document.querySelector("#nearbyClear")?.addEventListener("click",()=>{nearby=null;showNearbyStatus("");render();});

// ---- Share link: the selection lives in the URL (?r=…), no login or server needed ----
function urlForSelection(){
  const u=new URL(location.href);u.hash="";
  const sel=selectedRegion();
  if(sel&&sel!=="all")u.searchParams.set("r",sel);else u.searchParams.delete("r");
  return u.toString();
}
let urlApplied=false;
const INITIAL_SELECTION=(()=>{try{return new URL(location.href).searchParams.get("r")||"";}catch{return "";}})();
function syncUrl(){try{if(!splitIndex||!urlApplied)return;const next=urlForSelection();if(next!==location.href)history.replaceState(null,"",next);}catch{}}
async function applyUrlState(){
  const value=INITIAL_SELECTION;
  const sido=value?sidoOfSelection(value):"";
  if(!sido){urlApplied=true;syncUrl();return;}
  await ensureSido(sido);
  setRegionValue(value);render();
  urlApplied=true;render();
}
document.querySelector("#shareButton")?.addEventListener("click",async()=>{
  const url=urlForSelection(),title="어린이집 지도 · "+selectionLabel(selectedRegion());
  const status=document.querySelector("#shareStatus");
  try{
    if(navigator.share){await navigator.share({title,text:title+" 대기 현황",url});return;}
    await navigator.clipboard.writeText(url);if(status)status.textContent="링크를 복사했습니다.";
  }catch(e){if(e&&e.name==="AbortError")return;if(status)status.textContent="링크: "+url;}
});

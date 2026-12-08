# Childcare API connection verified — 2026-12-08

## Summary
ERROR-100 ("필수 값이 누락되어 있습니다") is resolved. The childcare.go.kr gateway expects the
authentication key under the query parameter **`key`** (not `serviceKey`) and, for the Daegu
service `cpmsapi003`, a 5-digit sigungu code **`arcode`**.

Evidence for the parameter names: public, working clients of the same gateway
(e.g. https://github.com/artiveloper/kidzly-sync, `childcare_client.py`) send `key=` + `arcode=`.
The names were then confirmed against the live API with this project's own key (below).
The official technical document (`OpenAPI서비스명세서_003_v1.0.doc`) is still not in hand.

## Live diagnostic runs (workflow `api-diagnostic.yml`, branch `fix/api-diagnostic-key-param`)

| Run | Service | Params | Result |
|---|---|---|---|
| 47988990873 | cpmsapi003 | key, arcode=27110 (대구 중구) | **PASS** — 40 records |
| 47989004786 | cpmsapi003 | key only | FAIL — ERROR-100 (arcode required) |
| 47989174883 | cpmsapi003 | key, arcode=27290 (대구 달서구) | PASS — exactly 50 records (development-account cap) |
| 47989182489 | cpmsapi030 | key, arcode=27110 | FAIL — INFO-100 invalid key (separate approval needed) |

## cpmsapi003 response structure (names only, no values logged)
`response > item (repeated)` with fields:

| Tag | Meaning (inferred from name, confirm with spec) | Filled (중구, 40 rows) |
|---|---|---|
| stcode | 어린이집 코드 (facility ID) | 40 |
| crname | 어린이집명 | 40 |
| crtel | 전화번호 | 40 |
| crfax | 팩스 | 40 |
| craddr | 주소 | 40 |
| crhome | 홈페이지 | 8 |
| crcapat | 정원 | 40 |

**Not provided by cpmsapi003:** 입소 대기 인원, 현원, 좌표(위도·경도), 데이터 기준일, 어린이집 유형.
This service alone cannot power the waitlist map.

## Development-account limit
달서구 returned exactly 50 rows, matching the portal policy (development accounts capped at 50
rows). Real 달서구 counts are higher, so development-account data is **incomplete** and must not
be presented as a full count.

## Path to waitlist data
`cpmsapi030` (어린이집 기본정보 조회, nationwide by `arcode`) is the service that public clients use for
waitlist counts (`ew_cnt_00`…`ew_cnt_05`, `ew_cnt_m6`, `ew_cnt_tot`) and coordinates (`la`, `lo`).
Our current key is rejected there (INFO-100), so a separate application on the childcare portal is
required, followed by an operating-account application to lift the 50-row cap.
Note from the same public client: live cpmsapi030 responses send some tags in UPPERCASE
(`EW_CNT_*`, `CLASS_CNT_*`, …) although the spec lists lowercase — normalize tag case when parsing.

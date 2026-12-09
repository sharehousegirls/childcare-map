"""Extract the legal dong/eup/myeon from a facility address (used when coordinates are
missing or wrong). Returns None when the address names none."""
import re
PAREN = re.compile(r"\(([^)]*)\)")
DONG = re.compile(r"[가-힣][가-힣0-9·.]*(동|가)")
EUPMYEON = re.compile(r"[가-힣][가-힣0-9·]*(읍|면)")
RI = re.compile(r"[가-힣][가-힣0-9·]*리")
NOT_DONG = ("아파트", "빌딩", "타워", "센터", "상가", "동호", "층")

def extract_dong(address, sigungu=None):
    """Legal dong/eup/myeon from a facility address, or None. Prefers 읍·면 over 리."""
    if not address:
        return None
    text = address
    if sigungu:
        i = text.find(sigungu.split()[-1])
        if i >= 0:
            text = text[i + len(sigungu.split()[-1]):]
    tokens = text.replace(",", " ").split()
    for t in tokens:  # 읍/면 in the road-address part
        if EUPMYEON.fullmatch(t):
            return t
    for inner in PAREN.findall(text):  # "(남산동)", "(남산동, 아파트명)", "(세종로, ...)"
        first = inner.split(",")[0].strip()
        if DONG.fullmatch(first) and not any(w in first for w in NOT_DONG) and not re.fullmatch(r"[0-9]+동", first):
            return first
        if re.fullmatch(r"[가-힣][가-힣0-9]*로[0-9]*가?", first) and "," in inner:
            return first  # Seoul legal dongs such as 세종로, 종로1가
    for t in tokens:  # jibun style "신문로2가 새문안로 58"
        if DONG.fullmatch(t) and not any(w in t for w in NOT_DONG) and not re.fullmatch(r"[0-9]+동", t):
            return t
    return None

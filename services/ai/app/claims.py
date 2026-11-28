"""Claim extraction. Gemini does the careful reading (gemini.py); this local pass is the safety net and also catches
things Gemini might miss. Results are merged (union) in the pipeline."""
import json, os, re
from urllib.parse import urlparse
from . import config

URL = re.compile(r"(?:https?://|www\.)[^\s)>\]]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:co\.za|org\.za|gov\.za|ac\.za|mobi|com|net|org|info|me|link|ly)(?:/[^\s)>\]]*)?", re.I)
EMAIL = re.compile(r"[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}", re.I)
PHONE = re.compile(r"(?:\+?27|\b0)[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{4}\b")
AMOUNT = re.compile(r"\bR\s?(\d[\d\s,]*)", re.I)
DEADLINE = re.compile(r"(?:closing date|closes?(?: on)?|deadline|apply before|applications? close)\s*[:\-]?\s*(\d{1,2}\s+[A-Za-z]+(?:\s+\d{4})?)", re.I)
EMPLOYER = re.compile(r"\b([A-Z][\w&]*(?:\s+[A-Z][\w&]*)*\s+(?:Pty|Ltd|Limited|University|College|Foundation|Trust|Municipality|Department|Bank|SETA|Holdings))\b")
KIND = [("bursary", r"bursar"), ("learnership", r"learnership|apprentice"), ("internship", r"internship|graduate programme|trainee"),
        ("study", r"university|tvet|college|nsfas|registration for 20"), ("job", r"vacanc|hiring|jobs?\b|position|posts?\b")]
MARKS = re.compile(r"(?:aps|points?)\D{0,12}(\d{2})|(\d{2})\s*(?:aps|points)", re.I)
SUBJ = re.compile(r"\b(maths(?: literacy)?|mathematics|physical sciences?|life sciences|english|accounting)\b\D{0,12}(\d{2,3})\s*%", re.I)

_official = None
def official_suffixes():
    global _official
    if _official is None:
        with open(os.path.join(config.ROOT, "data", "official_domains.json"), encoding="utf-8") as f:
            _official = json.load(f)["suffixes"]
    return _official

def host_of(u):
    u = u.strip().rstrip(".,;)")
    if not re.match(r"https?://", u, re.I): u = "http://" + u
    return (urlparse(u).hostname or "").lower().removeprefix("www.")

def is_official(host):
    return any(host == s or host.endswith("." + s) for s in official_suffixes())

def local_claims(text):
    urls = sorted({u.rstrip(".,;)") for u in URL.findall(text) if not EMAIL.search(u)})
    emails = sorted({e.lower() for e in EMAIL.findall(text)})
    urls = [u for u in urls if not any(u.lower() in e for e in emails)]
    low = text.lower()
    kind = next((k for k, rx in KIND if re.search(rx, low)), "other")
    m = DEADLINE.search(text); e = EMPLOYER.search(text); ma = MARKS.search(text)
    subj = {s.lower(): int(p) for s, p in SUBJ.findall(text)}
    channels = [c for c, hit in (("whatsapp", re.search(r"whats\s?app", low)), ("phone", PHONE.search(text)),
                                 ("email", emails), ("link", urls)) if hit]
    return {"urls": urls, "domains": sorted({host_of(u) for u in urls}), "emails": emails,
            "phones": sorted(set(PHONE.findall(text))), "amounts": [a.strip() for a in AMOUNT.findall(text)],
            "deadline": m.group(1) if m else None, "employer": e.group(1) if e else None, "opportunity_type": kind,
            "contact_channels": channels, "requirements": {"min_aps": int(next(g for g in ma.groups() if g)) if ma else None,
            "subjects": subj, "province": None, "age_min": None, "age_max": None, "documents": []}}

def merge(local, ai):
    """Union of local + Gemini claims. Gemini wins on employer/type/requirements when it gave a value."""
    if not ai: return local
    out = dict(local)
    for k in ("urls", "emails", "phones", "contact_channels"):
        out[k] = sorted(set(local.get(k, [])) | set(ai.get(k) or []))
    out["domains"] = sorted({host_of(u) for u in out["urls"]})
    for k in ("employer", "deadline"):
        out[k] = ai.get(k) or local.get(k)
    if ai.get("opportunity_type") in ("job", "learnership", "bursary", "internship", "study"): out["opportunity_type"] = ai["opportunity_type"]
    req = dict(local["requirements"]); areq = ai.get("requirements") or {}
    for k, v in areq.items():
        if v not in (None, {}, []): req[k] = v
    out["requirements"] = req
    out["fee_requested_ai"] = bool(ai.get("fee_requested")); out["asks_id_or_pin_ai"] = bool(ai.get("asks_id_or_pin"))
    out["fee_amount"] = ai.get("fee_amount")
    return out

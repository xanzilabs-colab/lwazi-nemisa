"""Eligibility maths. This is CODE, not AI: APS points, course matching, requirement matching, document checklists.
All course data in data/courses.json is ILLUSTRATIVE (fictional institutions) until you replace it with verified data."""
import json, os
from . import config

NSFAS_INCOME_LIMIT = 350_000   # household income per year; CHECK the current NSFAS rules before relying on this
ALIASES = {"maths": "mathematics", "math": "mathematics", "maths literacy": "mathematical literacy",
           "physical science": "physical sciences", "physics": "physical sciences", "lo": "life orientation"}
def _norm(s): s = str(s).strip().lower(); return ALIASES.get(s, s)

def points(pct):
    return 7 if pct >= 80 else 6 if pct >= 70 else 5 if pct >= 60 else 4 if pct >= 50 else 3 if pct >= 40 else 2 if pct >= 30 else 1

def aps(marks):
    """Best six subjects, excluding Life Orientation (many institutions do this; some differ). marks = {subject: percent}"""
    rows = [(_norm(s), float(p)) for s, p in marks.items()]
    counted = sorted([(s, p, points(p)) for s, p in rows if s != "life orientation"], key=lambda r: (-r[2], -r[1]))[:6]
    return {"aps": sum(r[2] for r in counted), "counted": [{"subject": s, "percent": p, "points": pt} for s, p, pt in counted],
            "note": "Institutions calculate APS differently (e.g. Maths Literacy, Life Orientation). Always confirm with the institution."}

def _courses():
    with open(os.path.join(config.ROOT, "data", "courses.json"), encoding="utf-8") as f:
        return json.load(f)

def recommend(profile):
    marks = {_norm(k): float(v) for k, v in (profile.get("marks") or {}).items()}
    a = aps(marks)["aps"]
    income = profile.get("household_income")
    out = {"aps": a, "realistic": [], "stretch": [], "not_yet": [],
           "disclaimer": "Illustrative data. Funding is never promised: check NSFAS and the institution."}
    for c in _courses():
        gaps = [f"{s} {need}% (you have {marks.get(_norm(s), 0):.0f}%)" for s, need in c["requirements"].items()
                if marks.get(_norm(s), 0) < need]
        row = {k: c[k] for k in ("id", "institution", "course", "field", "type", "province", "min_aps", "duration_years")}
        public = c["type"] in ("university", "tvet")
        row["funding"] = ("Potentially NSFAS-funded: check NSFAS rules and your household income." if public and (income is None or income <= NSFAS_INCOME_LIMIT)
                          else "Likely outside NSFAS income limit: look at bursaries and loans." if public else "Check bursaries and loans.")
        row["gaps"] = gaps; row["aps_gap"] = max(0, c["min_aps"] - a)
        if a >= c["min_aps"] and not gaps: out["realistic"].append(row)
        elif row["aps_gap"] <= 3 and len(gaps) <= 1: out["stretch"].append(row)
        else: out["not_yet"].append(row)
    for k in ("realistic", "stretch", "not_yet"): out[k].sort(key=lambda r: (r["aps_gap"], r["course"]))
    out["not_yet"] = out["not_yet"][:5]
    return out

def match_requirements(req, profile):
    """Poster requirements (from the poster) vs the user's profile. Returns qualify / close / not_yet / unknown."""
    req = req or {}; marks = {_norm(k): float(v) for k, v in (profile.get("marks") or {}).items()}
    met, gaps = [], []
    if req.get("min_aps") is not None and marks:
        a = aps(marks)["aps"]
        (met if a >= req["min_aps"] else gaps).append(f"APS {a} vs {req['min_aps']} needed")
    for s, need in (req.get("subjects") or {}).items():
        have = marks.get(_norm(s))
        if have is None: continue
        (met if have >= need else gaps).append(f"{s}: {have:.0f}% vs {need}% needed")
    age = profile.get("age")
    if age is not None:
        if req.get("age_min") is not None: (met if age >= req["age_min"] else gaps).append(f"age {age} vs minimum {req['age_min']}")
        if req.get("age_max") is not None: (met if age <= req["age_max"] else gaps).append(f"age {age} vs maximum {req['age_max']}")
    if req.get("province") and profile.get("province"):
        ok = req["province"].lower() == profile["province"].lower()
        (met if ok else gaps).append(f"province {profile['province']} vs {req['province']}")
    have_docs = {d.lower() for d in profile.get("documents_ready", [])}
    missing = [d for d in req.get("documents", []) if d.lower() not in have_docs]
    status = "unknown" if not (met or gaps) else "qualify" if not gaps else "close" if len(gaps) == 1 else "not_yet"
    return {"status": status, "met": met, "gaps": gaps, "missing_documents": missing}

BASE_DOCS = {
    "bursary": ["Certified copy of your ID", "Latest school results or matric certificate", "Proof of residence", "Parent/guardian ID copy", "Proof of household income", "Motivation letter"],
    "learnership": ["Certified copy of your ID", "Matric certificate or latest results", "CV", "Proof of residence", "Copy of qualifications (if any)"],
    "internship": ["Certified copy of your ID", "Academic transcript", "CV", "Proof of registration or qualification", "Proof of residence"],
    "job": ["Certified copy of your ID", "CV", "Copies of certificates", "Proof of residence", "Reference contacts"],
    "study": ["Certified copy of your ID", "Latest results", "Proof of residence", "Application fee receipt (official site only, if applicable)", "NSFAS application confirmation (if applying for funding)"],
}
def build_checklist(kind, extra=None):
    docs = list(BASE_DOCS.get(kind, BASE_DOCS["job"]))
    for d in extra or []:
        if d.lower() not in {x.lower() for x in docs}: docs.append(d)
    return [{"item": d, "done": False} for d in docs]

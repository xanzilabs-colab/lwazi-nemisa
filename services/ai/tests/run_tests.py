"""Plain tests, no pytest needed:  python -m tests.run_tests   (from services/ai). Uses a throwaway database and the stub embedder."""
import os, sys, tempfile, json
os.environ["VULA_STUB"] = "1"
os.environ["VULA_DB_PATH"] = os.path.join(tempfile.mkdtemp(), "t.db")
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from app import eligibility as E, provenance as P, config
from app.scorer import load_scorer
from app.radar import Radar, StubEmbedder
from app.pipeline import Services, run_check

ok = 0
def check(name, cond):
    global ok
    print(("PASS " if cond else "FAIL ") + name); ok += bool(cond)
    if not cond: sys.exit(1)

# eligibility maths
a = E.aps({"English": 72, "Mathematics": 61, "Physical Sciences": 55, "Life Sciences": 66, "Geography": 58, "Accounting": 49, "Life Orientation": 90})
check("APS excludes Life Orientation and counts the best six", a["aps"] == 6 + 5 + 5 + 4 + 4 + 3 and len(a["counted"]) == 6)
rec = E.recommend({"marks": {"English": 72, "Mathematics": 61, "Physical Sciences": 55, "Life Sciences": 66, "Geography": 58, "Accounting": 49}, "household_income": 200000})
check("recommend returns realistic courses and a no-promise disclaimer", bool(rec["realistic"]) and "never promised" in rec["disclaimer"].lower())
check("NSFAS wording is 'Potentially'", all(r["funding"].startswith(("Potentially", "Likely", "Check")) for r in rec["realistic"]))
m = E.match_requirements({"min_aps": 30, "subjects": {"Mathematics": 60}, "age_min": 18, "age_max": 24}, {"marks": {"Mathematics": 55, "English": 80, "Life Sciences": 70, "Geography": 60, "Accounting": 60, "Physical Sciences": 50}, "age": 20})
check("requirement match finds the maths gap", m["status"] in ("close", "not_yet") and any("Mathematics" in g for g in m["gaps"]))

# provenance
iss = P.register_issuer("Sunrise Youth Fund", "foundation", "sunriseyouth.org.za", "info@sunriseyouth.org.za")
st = P.create_poster(iss["id"], "Sunrise Bursary 2027", "2099-01-31", "https://sunriseyouth.org.za/apply")
v = P.verify(st["stamp_code"])
check("valid stamp verifies", v["valid"] and v["issuer"] == "Sunrise Youth Fund")
check("tampered stamp rejected", not P.verify(st["stamp_code"][:-1] + ("A" if st["stamp_code"][-1] != "A" else "B"))["valid"])
try: P.register_issuer("Sunrise Youth Fund"); dup = False
except ValueError: dup = True
check("duplicate issuer name rejected", dup)

# radar
rad = Radar(StubEmbedder(), 0.78, "salt")
r1 = rad.add("Hostess jobs Dubai free flight pay R350 fee WhatsApp 073 555 0101")
r2 = rad.add("Different words entirely but call 073 555 0101 now")
check("same phone links two different posters", r2["cluster_id"] == r1["cluster_id"] and r2["why"] == "same contact details")
check("raw number never stored", "0735550101" not in json.dumps(rad.feed()) and "073" not in rad.feed()[0]["sample"])
check("admin confirm", rad.confirm(r1["cluster_id"], "tester") and rad.add("x 073 555 0101")["confirmed"])

# full pipeline with trained model if present, else flags only
model = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "models", "vula_scam_model.json")
for label, scorer in (("flags only", None), ("with trained model", load_scorer(model))):
    if label != "flags only" and scorer is None:
        print("SKIP trained-model checks (models/vula_scam_model.json not found)"); continue
    svc = Services(scorer, None, Radar(StubEmbedder(), 0.78, "salt"))
    scam, _ = run_check(svc, {"text": "HOSTESS JOBS DUBAI. Free flight. Pay R350 registration fee and WhatsApp your ID copy to 071 555 0199. Limited spots!!"})
    check(f"[{label}] scam poster -> suspicious", scam["verdict"] == "suspicious")
    check(f"[{label}] trafficking helpline shown", scam["trafficking_risk"] and any("0800 222 777" in s for s in scam["next_steps"]))
    check(f"[{label}] warning card + evidence + no percentage", scam["warning_card"] and scam["evidence"] and "%" not in json.dumps(scam["reasons"]))
    real, _ = run_check(svc, {"text": "Learnership: Retail Operations NQF 3 at Sunrise Retail Holdings. Apply at https://careers.sunriseretail.gov.za/apply . No fee is charged. Closing date 30 November 2026."})
    check(f"[{label}] official-route poster, no flags -> verified (route evidence)", real["verdict"] == "verified" and real["checklist"])
    plain, _ = run_check(svc, {"text": "Shop assistant needed in Mamelodi. Send your CV on WhatsApp to 082 555 0107. Interviews on Friday."})
    check(f"[{label}] unknown small employer -> needs_verification (never auto-verified)", plain["verdict"] == "needs_verification")
    stamped, _ = run_check(svc, {"text": f"Sunrise Youth Fund bursary 2027. Apply at sunriseyouth.org.za/apply. Code {st['stamp_code']}"})
    check(f"[{label}] valid stamp -> verified", stamped["verdict"] == "verified" and stamped["stamp"]["valid"])
    fake, _ = run_check(svc, {"text": "Sunrise Youth Fund bursary 2027! Pay R200 admin fee to secure funding. Send ID on WhatsApp 061 555 0102."})
    check(f"[{label}] impersonation without stamp -> suspicious", fake["verdict"] == "suspicious")
    check(f"[{label}] issuer got an alert", len(P.list_alerts(iss["id"])) >= 1)
    uni, _ = run_check(svc, {"text": "University applications for 2027 open. An application fee applies, payable only on the official portal at https://apply.wits.ac.za . Closing date 30 September."})
    check(f"[{label}] real application fee on official route -> not suspicious", uni["verdict"] != "suspicious")
    el, _ = run_check(svc, {"text": "Bursary at Karoo Foundation Trust. Minimum APS 28, Mathematics 60%. Apply at https://bursary.karoo.org.za", "profile": {"marks": {"Mathematics": 55, "English": 70, "Life Sciences": 60, "Geography": 60, "Accounting": 50, "Physical Sciences": 50}, "age": 19}})
    check(f"[{label}] eligibility attached when poster has requirements", "eligibility" in el and el["eligibility"]["status"] != "unknown")
print(f"\nALL {ok} CHECKS PASSED")

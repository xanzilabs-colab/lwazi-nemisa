"""The whole check, in order:
 1 read (Gemini vision or text)  2 language ID + translate (Hugging Face)  3 scam-signal model (ours)
 4 provenance (issuer stamp)     5 Radar fingerprint (Hugging Face)        6 rules engine (code) decides  7 eligibility maths (code)"""
from . import claims as C, provenance as P, eligibility as E, flags as F, gemini
from .rules import decide
from .language import english_only

class Services:
    def __init__(self, scorer, translator, radar):
        self.scorer, self.translator, self.radar = scorer, translator, radar

def run_check(svc, body):
    notes = []
    text = str(body.get("text") or "")[:6000]
    image_b64, mime = body.get("image_base64"), body.get("mime", "image/jpeg")
    ai, err = (None, None)
    if image_b64 or text.strip():
        ai, err = gemini.extract(text=text or None, image_b64=image_b64, mime=mime)
    if err: notes.append(err)
    if image_b64 and ai and ai.get("text"): text = (text + "\n" + str(ai["text"])).strip()
    if not text.strip():
        return {"error": "Could not read any text. Send text, or set GEMINI_API_KEY to read images."}, 400

    segs = svc.translator.process(text) if svc.translator else english_only(text)
    translated = [s["english"] for s in segs if s["english"]]
    english = " ".join(s["english"] or s["text"] for s in segs) if translated else None
    langs = sorted({s["lang"] for s in segs if s["lang"] != "eng_Latn"})
    full = (text + " " + " ".join(translated)).strip()

    model = svc.scorer.score(full) if svc.scorer else {"signal": None, "flagged": False, "flags": F.flag_tokens(full)}
    cl = C.merge(C.local_claims(full), ai)

    code = P.find_stamp(full)
    stamp = P.verify(code) if code else None
    imp = P.impersonated_issuer(full)

    radar = None
    if body.get("store_radar", True):
        radar = svc.radar.add(text, english=english, lang=(langs or ["eng_Latn"])[0], flags=model["flags"],
                              flagged=model["flagged"], seed=bool(body.get("seed")))
    result = decide(cl, model, stamp, radar, imp, bool(body.get("under18")))
    if imp and radar and result["verdict"] in ("suspicious", "confirmed_scam") and not (stamp and stamp.get("valid")):
        P.add_alert(imp["id"], radar["cluster_id"], svc.radar.scrub(text, 140))

    out = {"verdict": result["verdict"], "reasons": result["reasons"], "evidence": result["evidence"], "next_steps": result["next_steps"],
           "contacts": result["contacts"], "signal_band": result["signal_band"], "trafficking_risk": result["trafficking_risk"],
           "languages_found": langs or ["eng_Latn"], "translated": bool(translated), "english_view": english,
           "claims": {k: cl[k] for k in ("employer", "opportunity_type", "deadline", "domains", "emails", "phones", "contact_channels", "requirements")},
           "stamp": stamp, "radar": radar and {k: radar[k] for k in ("cluster_id", "repeat", "seen", "why")},
           "checklist": E.build_checklist(cl["opportunity_type"], (cl["requirements"] or {}).get("documents")) if result["verdict"] in ("verified", "needs_verification") else None,
           "notes": notes}
    for k in ("trusted_adult_message", "trusted_adult_prompt", "warning_card"):
        if k in result: out[k] = result[k]
    if body.get("profile") and cl["requirements"]:
        out["eligibility"] = E.match_requirements(cl["requirements"], body["profile"])
    if body.get("debug"): out["debug"] = {"model": model}
    return out, 200

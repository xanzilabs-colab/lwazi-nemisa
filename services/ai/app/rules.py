"""The verdict engine. CODE decides, not AI. Four outcomes: verified | needs_verification | suspicious | confirmed_scam.
Policy (change here on purpose, never by accident):
  - Verified only from a valid issuer stamp, or an official-domain route with named employer and zero red flags.
  - Suspicious on any hard red flag (fee, ID/PIN request, personal payment account, guaranteed result), except a lone
    fee on an official-domain route (real universities charge application fees), which becomes needs_verification.
  - Confirmed scam only when a known campaign was CONFIRMED by a person/organisation (Radar confirm) , never by the model alone.
  - No percentage scores are shown to users. The model signal only nudges and is shown as low / medium / high.
  - Never accuses a person. Never promises funding. Submitting always happens on the official page."""
import datetime

HARD = {"flagfee", "flagsendid", "flagpayacct", "flagtoogood"}
SOFT = {"flagwhatsapp", "flagfreemail", "flagurgency", "flagnoexp", "flagabroad", "flagmoneyemoji", "flagagent"}
GOOD = {"flagofficial", "flagdeadline", "flagformal", "flagnofee"}
PLAIN = {
    "flagfee": "It asks you to pay a fee. Real bursaries, learnerships and jobs do not charge you to apply.",
    "flagsendid": "It asks you to send your ID, banking details, PIN or OTP before you have applied officially.",
    "flagpayacct": "It asks you to pay into a personal bank account, e-wallet or through an agent.",
    "flagtoogood": "It guarantees a job, funding or placement, which no real provider can promise.",
    "flagwhatsapp": "The only way to apply is through WhatsApp or a private chat.",
    "flagfreemail": "It uses a free email address (like Gmail) instead of an organisation address.",
    "flagurgency": "It pressures you to act fast.",
    "flagnoexp": "It says no experience or qualification is needed, for a well-paid job.",
    "flagabroad": "It offers work overseas, which is a common route for trafficking scams.",
    "flagmoneyemoji": "It leans on money emojis and big promises.",
    "flagagent": "It tells you to deal with an agent or a person, not the organisation.",
}
RISKY_TRAFFICKING = {"flagabroad"}
HOTLINE = {"name": "National human trafficking helpline", "number": "0800 222 777"}
SAPS = {"name": "SAPS", "number": "10111"}

def _today(): return datetime.date.today().isoformat()

def decide(claims, model, stamp, radar, impersonated, under18=False):
    flags = set((model or {}).get("flags", []))
    if claims.get("fee_requested_ai"): flags.add("flagfee")
    if claims.get("asks_id_or_pin_ai"): flags.add("flagsendid")
    hard, soft, good = flags & HARD, flags & SOFT, flags & GOOD
    domains = claims.get("domains", [])
    from .claims import is_official
    official_route = bool(domains) and all(is_official(d) for d in domains)
    off_hosts = [d for d in domains if is_official(d)]
    flagged = bool((model or {}).get("flagged"))
    sig = (model or {}).get("signal")
    band = None if sig is None else ("high" if flagged else "medium" if sig >= 0.3 else "low")
    ev, today = [], _today()
    def add(check, result, source): ev.append({"check": check, "result": result, "source": source, "date": today})

    verdict, why = "needs_verification", []
    if radar and radar.get("confirmed"):
        verdict = "confirmed_scam"; why.append("This matches a scam campaign that has been confirmed.")
        add("Known campaign", "Matches a confirmed scam campaign", "VULA Radar (confirmed)")
    elif stamp and stamp.get("valid"):
        verdict = "verified"
        add("Issuer stamp", f"Valid stamp from {stamp['issuer']}" + (" (this opportunity is now closed)" if stamp.get("closed") else ""), "VULA issuer registry")
    elif stamp and not stamp.get("valid") and stamp.get("reason") != "malformed":
        verdict = "suspicious"; why.append("It carries a VULA stamp that does not check out. It may be copied or altered.")
        add("Issuer stamp", f"Stamp rejected ({stamp.get('reason')})", "VULA issuer registry")
    elif hard:
        lone_fee_official = hard == {"flagfee"} and official_route and not (flags & {"flagsendid", "flagpayacct"})
        if lone_fee_official:
            why.append("It mentions a fee, but it points only to an official website. Application fees can be real: pay only on that official site.")
        else:
            verdict = "suspicious"; why += [PLAIN[f] for f in sorted(hard)]
    elif impersonated:
        if soft or flagged:
            verdict = "suspicious"; why.append(f"It uses the name '{impersonated['name']}', which issues VULA-stamped posters, but this one has no valid stamp.")
        else:
            why.append(f"'{impersonated['name']}' uses VULA stamps and this poster has none. Check on their official page.")
    elif flagged and soft:
        verdict = "suspicious"
    elif official_route and claims.get("employer") and not (soft or flagged):
        verdict = "verified"
        add("Official route", f"Links only to official sites ({', '.join(off_hosts)}). Confirm the details there.", "VULA official-domain list")
    if verdict == "suspicious" and not why: why += [PLAIN[f] for f in sorted(soft)]
    if verdict == "needs_verification" and not why:
        why.append("VULA cannot confirm this from the poster alone. Check it on the organisation's official website.")

    # evidence receipts (every claim gets a finding, a source and a date)
    for f in sorted(hard | soft):
        add(PLAIN[f].split(".")[0], "Red flag found", "VULA rules")
    for f in sorted(good):
        add({"flagofficial": "Points to an official source", "flagdeadline": "States a closing date",
             "flagformal": "Uses formal application wording", "flagnofee": "States that no fee is charged"}[f], "Positive sign", "VULA rules")
    if domains: add("Web addresses", ("Official: " if official_route else "Not on the official list: ") + ", ".join(domains), "VULA official-domain list")
    if sig is not None: add("Wording pattern", {"high": "Resembles known scam wording", "medium": "Some scam-like wording", "low": "Little scam-like wording"}[band], "VULA scam-signal model")
    if radar and radar.get("repeat"): add("Repeat poster", f"Seen {radar['seen']} times by VULA users", "VULA Radar")
    if impersonated and not (stamp and stamp.get("valid")): add("Name used", f"Uses the name {impersonated['name']} without a valid stamp", "VULA issuer registry")

    trafficking = bool(flags & RISKY_TRAFFICKING) and verdict in ("suspicious", "confirmed_scam")
    steps = {"verified": ["Apply only on the official page.", "Build your document checklist in VULA.", "Set a reminder before the closing date."],
             "needs_verification": ["Find the same opportunity on the official website of the organisation named.", "Never pay to apply.", "Do not send your ID or banking details until you have confirmed it."],
             "suspicious": ["Do not pay anything and do not send your ID, banking details, PIN or OTP.", "Show this to a parent, guardian or someone you trust.", "Share a Warning Card so others in your group see it."],
             "confirmed_scam": ["Do not reply, pay or send anything.", "Share the Warning Card with your group.", "If you already paid or sent documents, tell a trusted adult and report it to SAPS."]}[verdict]
    if verdict in ("suspicious", "confirmed_scam"): steps.append("Report it to SAPS (10111).")
    if trafficking: steps.insert(1, f"If this involves travelling abroad, call the {HOTLINE['name']}: {HOTLINE['number']}.")
    out = {"verdict": verdict, "reasons": why, "evidence": ev, "next_steps": steps, "signal_band": band,
           "official_route": official_route, "trafficking_risk": trafficking,
           "contacts": ([HOTLINE, SAPS] if (trafficking or verdict in ("suspicious", "confirmed_scam")) else [])}
    if verdict in ("suspicious", "confirmed_scam", "needs_verification"):
        out["trusted_adult_message"] = ("Hi, I found this opportunity and I want to check it with you before I reply. "
                                        "Can we look at it together? It might not be safe.")
        out["trusted_adult_prompt"] = under18   # frontend shows the prompt strongly for Grade 10-11 mode
    if verdict in ("suspicious", "confirmed_scam"):
        out["warning_card"] = {"headline": "Be careful with this poster", "red_flags": [PLAIN[f] for f in sorted(hard | soft)][:4] or why[:3],
                               "do": ["Do not pay.", "Do not send your ID or bank details.", "Check on the official website."],
                               "hotline": f"{HOTLINE['number']} (trafficking helpline) · SAPS 10111", "date": today,
                               "disclaimer": "VULA checks wording and sources. It does not judge people."}
    return out

"""Gemini reads the poster (vision) and returns structured claims. It does NOT decide the verdict.
Works without a key: extract() returns None and the local regex pass is used instead."""
import base64, json
from . import config

PROMPT = """You read South African opportunity posters and messages (jobs, learnerships, bursaries, internships, study offers).
Return JSON only, with exactly these keys:
text (the full text exactly as written; for an image, transcribe it), language (e.g. English, isiZulu, Afrikaans),
employer (name or null), opportunity_type (job|learnership|bursary|internship|study|other),
fee_requested (true if it asks the applicant to pay anything), fee_amount (number or null),
asks_id_or_pin (true if it asks the applicant to send ID, banking details, a PIN or OTP before applying),
contact_channels (array of whatsapp|phone|email|link|none), urls (array), emails (array), phones (array), deadline (string or null),
requirements (object: min_aps int|null, subjects {subject: percent}, province string|null, age_min int|null, age_max int|null, documents [strings]).
Do NOT judge whether it is a scam. Extract only what is written. Use null when unknown."""

def extract(text=None, image_b64=None, mime="image/jpeg"):
    """Returns (claims_dict | None, error_string | None)."""
    if not config.GEMINI_API_KEY:
        return None, "no GEMINI_API_KEY set: using local extraction only"
    try:
        from google import genai
        from google.genai import types
        client = genai.Client(api_key=config.GEMINI_API_KEY)
        parts = [PROMPT]
        if image_b64: parts.append(types.Part.from_bytes(data=base64.b64decode(image_b64), mime_type=mime))
        if text: parts.append("Poster text:\n" + text)
        resp = client.models.generate_content(model=config.GEMINI_MODEL, contents=parts,
                                              config=types.GenerateContentConfig(response_mime_type="application/json", temperature=0))
        return json.loads(resp.text), None
    except Exception as e:   # network, quota, bad JSON: never break the check
        return None, f"gemini failed: {type(e).__name__}"

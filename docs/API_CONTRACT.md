# VULA AI service: API contract
Base URL: `NEXT_PUBLIC_API_BASE` (default `http://localhost:8000`). All bodies are JSON. Types: `shared/types.ts`.
Admin routes need the header `x-vula-admin: <VULA_ADMIN_TOKEN>`.

| Method + path | Purpose |
|---|---|
| `GET /api/health` | `{ok, scam_model_loaded, translation, embedder, gemini}`. Use it for a status chip. |
| `POST /api/check` | The main check. Body `CheckRequest` (send `text` and/or `image_base64`+`mime`). Returns `CheckResponse`. |
| `POST /api/eligibility` | Body `{marks:{subject:percent}, province?, household_income?}`. Returns `EligibilityResponse` (APS + courses in realistic / stretch / not_yet). |
| `POST /api/checklist` | Body `{kind:'bursary'|'learnership'|'internship'|'job'|'study', documents?:string[]}` returns `{checklist:[{item,done}]}`. |
| `POST /api/issuers` | Register an issuer `{name, kind, domain, contact_email}` returns `Issuer` (201). 409 if the name exists. |
| `GET /api/issuers` | List issuers. |
| `POST /api/issuers/{id}/posters` | Create a stamped poster `{title, deadline?:'YYYY-MM-DD', url?}` returns `IssuedPoster` (render `verify_url` as a QR and `stamp_code` as text). |
| `GET /api/issuers/{id}/posters` | List the issuer's posters. |
| `POST /api/posters/{poster_id}/revoke` | Revoke a stamp. |
| `GET /api/issuers/{id}/alerts` | Impersonation alerts (posters using the issuer's name without a valid stamp). |
| `GET /api/verify/{code}` | Verify a stamp code. `{valid, reason, issuer, title, deadline, closed, url}`. Reasons: ok, closed, bad_signature, unknown, revoked, malformed. |
| `GET /api/radar/feed` | Campaign clusters, newest first (poll every 2s on the live screen). |
| `GET /api/radar/stats` | Totals. |
| `POST /api/radar/confirm` | ADMIN. `{cluster_id, by}` marks a campaign as a confirmed scam. Later matching posters become `confirmed_scam`. |
| `POST /api/radar/reset` | ADMIN. Clears Radar (use before the demo). |

## Verdict rules (decided by code in `services/ai/app/rules.py`)
- `verified`: valid issuer stamp, or an official-domain route with a named employer and zero red flags.
- `suspicious`: any hard red flag (fee, ID/PIN request, personal payment account, guaranteed result), a rejected stamp, or an issuer's name used without a stamp.
- `confirmed_scam`: only when a person/organisation confirmed the campaign in Radar.
- `needs_verification`: everything else. This is the honest default.

## Non-negotiable product rules (the UI must follow them)
1. Never show a percentage or a "scam score". Use the verdict, the reasons and `signal_band` (low/medium/high) at most.
2. Never say a person is a scammer. Say the poster has warning signs.
3. Never promise funding. Funding text always says "potentially" and "check NSFAS".
4. Submitting an application always happens on the official page. VULA prepares, it does not submit.
5. Every claim in the evidence list shows its source and date.
6. Fictional example people and institutions are labelled illustrative.

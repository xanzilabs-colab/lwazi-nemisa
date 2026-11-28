# Architecture

```
 Phone / desktop browser (Next.js static export, PWA)  ---Capacitor--->  Android APK
        |   offline: IndexedDB + in-browser scam-signal model (shared/vula_scorer.js + model json)
        v  HTTPS JSON
 services/ai  (Python, Starlette)
   1 read        Gemini vision  -> text + structured claims          (app/gemini.py, app/claims.py)
   2 language    Hugging Face: fasttext LID + NLLB translation       (app/language.py)
   3 signal      OUR model trained on Kaggle data + SA examples       (app/scorer.py, notebooks/)
   4 provenance  signed issuer stamps, impersonation alerts           (app/provenance.py, SQLite)
   5 radar       Hugging Face multilingual embeddings, contact hashes (app/radar.py)
   6 decide      rules engine (code): verified / needs_verification / suspicious / confirmed_scam (app/rules.py)
   7 eligibility APS maths, course matching, checklists (code)        (app/eligibility.py, data/courses.json)
```
Design choices to explain to judges:
- AI reads and scores; **code decides**. The LLM never produces the verdict.
- Provenance beats detection: real issuers sign their posters, so "real" can be proven.
- Radar stores meaning fingerprints and salted hashes, never raw posters or phone numbers.
- Payment never changes a verdict. No user data is used for training.

## Folder map
```
vula/
  apps/web            Next.js app (UI only, static export)       <- Copilot builds this from COPILOT_PROMPT.md
  apps/mobile         store assets notes (Capacitor project lives in apps/web/android)
  services/ai         Python service: app/, data/, models/, notebooks/, tests/
  models/kaggle       raw Kaggle downloads + exports (optional working copy)
  models/huggingface  optional local cache for Hugging Face models (set HF_HOME)
  data/kaggle         fake_job_postings.csv (not committed)
  data/sa-posters     real SA posters you collect (screenshots + labels)
  shared              types.ts (API types) and vula_scorer.js (offline scorer)
  docs                API_CONTRACT.md, CAPACITOR.md, reference/vula-demo.html (UI reference)
```

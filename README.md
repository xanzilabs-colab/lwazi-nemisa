# VULA (Team X Talent)  Find it. Understand it. Do it.
Opportunity navigator for young South Africans: check posters, understand them, prepare to apply.

## What is where
| Folder | What |
|---|---|
| `apps/web` | The Next.js app (Copilot builds it from `COPILOT_PROMPT.md`) |
| `services/ai` | Python AI service (finished and tested): rules engine, Gemini reading, language layer, our scam model, Radar, stamps, eligibility |
| `services/ai/notebooks` | Kaggle notebook that trains our own model |
| `models/` | Optional local copies of Kaggle exports and Hugging Face models |
| `data/` | Kaggle CSV (not committed) and real SA posters you collect |
| `shared/` | `types.ts` (API types) and `vula_scorer.js` (offline scorer) |
| `docs/` | Architecture, API contract, Capacitor guide, UI reference demo |

## Where your trained files go
| File | Put it in |
|---|---|
| `vula_scam_model.json` (from Kaggle) | `services/ai/models/` **and** `apps/web/public/models/` |
| `vula_scorer.js` (from Kaggle, if regenerated) | `shared/vula_scorer.js` (overwrite) |
| `fake_job_postings.csv` (Kaggle download) | `data/kaggle/` |
| Real poster screenshots and labels | `data/sa-posters/` |
| Hugging Face models | nothing to place: they download on first run. To keep them in the project, set `HF_HOME=../../models/huggingface` in `services/ai/.env` |

## Run the AI service (Windows PowerShell)
```
cd services\ai
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env          # then put your GEMINI_API_KEY in .env
python tests\run_tests.py       # 30 checks, no downloads needed
# quick start without model downloads:
$env:VULA_STUB="1"; uvicorn app.main:app --port 8000
# real models (first start downloads about 2 GB, then it is fast):
Remove-Item Env:VULA_STUB; uvicorn app.main:app --port 8000 --host 0.0.0.0
```
Check it: open http://localhost:8000/api/health

## Build the web app
Open this folder in VS Code, open Copilot Chat in agent mode, and paste `COPILOT_PROMPT.md` (everything under the line).
Then `cd apps\web; npm run dev`. For the Android APK follow `docs/CAPACITOR.md`.

## Honest status
- Backend logic: tested (30 checks pass with a stand-in embedder and no Gemini key).
- NOT yet run here: Gemini calls, the Hugging Face language and Radar models (they need downloads), the trained Kaggle model on SA posters.
- `data/courses.json` is illustrative (fictional institutions). Replace with verified data before any real use.
- Stamp issuer registration is auto-approved for the demo. A real launch needs vetting.
- Hugging Face language models are believed non-commercial: fine for the hackathon, swap before selling.

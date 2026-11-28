# Put your trained model files here

| File | Where it comes from | Goes here |
|---|---|---|
| `vula_scam_model.json` | Kaggle notebook output (`VULA_scam_signal_model_v2.ipynb`) | `services/ai/models/vula_scam_model.json` |
| same file again | for the offline check inside the app | `apps/web/public/models/vula_scam_model.json` |
| `vula_scorer.js` | same notebook output | overwrite `shared/vula_scorer.js` |

Without `vula_scam_model.json` the service still runs on the red-flag rules alone (health check shows `scam_model_loaded: false`).
Hugging Face models (language ID, translation, Radar embeddings) download automatically on first run. Nothing to place by hand.

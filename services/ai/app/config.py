"""All settings come from environment variables (see .env.example). Nothing secret is hard-coded."""
import os, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[1]          # services/ai
try:                                                        # optional: read services/ai/.env
    from dotenv import load_dotenv
    load_dotenv(ROOT / ".env")
except ImportError:
    pass

def env(name, default=""):
    return os.environ.get(name, default)

MODEL_PATH = env("VULA_MODEL_PATH", str(ROOT / "models" / "vula_scam_model.json"))   # from the Kaggle notebook
DB_PATH = env("VULA_DB_PATH", str(ROOT / "data" / "vula.db"))
STUB = env("VULA_STUB") == "1"                       # 1 = no Hugging Face downloads (logic tests / fast start)
TRANSLATE = env("VULA_TRANSLATE", "1") == "1" and not STUB
GEMINI_API_KEY = env("GEMINI_API_KEY")
GEMINI_MODEL = env("GEMINI_MODEL", "gemini-2.5-flash")   # check the current model name in Google AI Studio
STAMP_SECRET = env("VULA_STAMP_SECRET", "dev-secret-change-me")
ADMIN_TOKEN = env("VULA_ADMIN_TOKEN", "demo-admin")
RADAR_SALT = env("VULA_RADAR_SALT", "dev-salt-change-me")
RADAR_THRESHOLD = float(env("RADAR_THRESHOLD", "0.78"))
ALLOWED_ORIGINS = [o for o in env("VULA_ALLOWED_ORIGINS", "*").split(",") if o]
PUBLIC_BASE = env("VULA_PUBLIC_BASE", "https://vula.example")   # used inside stamp QR links

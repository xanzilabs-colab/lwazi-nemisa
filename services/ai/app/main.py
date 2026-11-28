"""VULA AI service (Starlette). Run:  uvicorn app.main:app --port 8000   (from services/ai)
Docs for every endpoint: ../../docs/API_CONTRACT.md"""
from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
from starlette.responses import JSONResponse
from starlette.routing import Route

from . import config, provenance as P, eligibility as E
from .scorer import load_scorer
from .radar import Radar, Embedder, StubEmbedder
from .pipeline import Services, run_check

SVC = {}
def svc():
    if not SVC:
        translator = None
        if config.TRANSLATE:
            from .language import Translator
            translator = Translator()
        SVC["s"] = Services(load_scorer(config.MODEL_PATH), translator,
                            Radar(StubEmbedder() if config.STUB else Embedder(), config.RADAR_THRESHOLD, config.RADAR_SALT))
    return SVC["s"]

def J(data, status=200): return JSONResponse(data, status_code=status)
async def body(r):
    try: return await r.json()
    except Exception: return {}
def admin(r): return r.headers.get("x-vula-admin") == config.ADMIN_TOKEN

async def health(r):
    s = svc()
    return J({"ok": True, "scam_model_loaded": s.scorer is not None, "translation": s.translator is not None,
              "embedder": "stub" if config.STUB else "huggingface", "gemini": bool(config.GEMINI_API_KEY)})

async def check(r):
    out, status = run_check(svc(), await body(r)); return J(out, status)

async def eligibility(r):
    b = await body(r)
    if not b.get("marks"): return J({"error": "marks required"}, 400)
    return J({"aps": E.aps(b["marks"]), "courses": E.recommend(b)})

async def checklist(r):
    b = await body(r); return J({"checklist": E.build_checklist(b.get("kind", "job"), b.get("documents"))})

async def issuers_post(r):
    b = await body(r)
    if not b.get("name"): return J({"error": "name required"}, 400)
    try: return J(P.register_issuer(b["name"], b.get("kind", "provider"), b.get("domain", ""), b.get("contact_email", "")), 201)
    except ValueError as e: return J({"error": str(e)}, 409)
async def issuers_get(r): return J(P.list_issuers())
async def poster_create(r):
    b = await body(r)
    try: return J(P.create_poster(r.path_params["issuer_id"], b.get("title", ""), b.get("deadline"), b.get("url", "")), 201)
    except ValueError as e: return J({"error": str(e)}, 404)
async def posters_get(r): return J(P.list_posters(r.path_params["issuer_id"]))
async def poster_revoke(r): return J({"ok": P.revoke(r.path_params["poster_id"])})
async def alerts_get(r): return J(P.list_alerts(r.path_params["issuer_id"]))
async def verify(r): return J(P.verify(r.path_params["code"]))

async def radar_feed(r): return J(svc().radar.feed())
async def radar_stats(r): return J(svc().radar.stats())
async def radar_confirm(r):
    if not admin(r): return J({"error": "admin token required"}, 403)
    b = await body(r); return J({"ok": svc().radar.confirm(int(b.get("cluster_id", 0)), b.get("by", "admin"))})
async def radar_reset(r):
    if not admin(r): return J({"error": "admin token required"}, 403)
    svc().radar.reset(); return J({"ok": True})

routes = [Route("/api/health", health), Route("/api/check", check, methods=["POST"]),
    Route("/api/eligibility", eligibility, methods=["POST"]), Route("/api/checklist", checklist, methods=["POST"]),
    Route("/api/issuers", issuers_post, methods=["POST"]), Route("/api/issuers", issuers_get),
    Route("/api/issuers/{issuer_id:int}/posters", poster_create, methods=["POST"]), Route("/api/issuers/{issuer_id:int}/posters", posters_get),
    Route("/api/issuers/{issuer_id:int}/alerts", alerts_get), Route("/api/posters/{poster_id:int}/revoke", poster_revoke, methods=["POST"]),
    Route("/api/verify/{code}", verify), Route("/api/radar/feed", radar_feed), Route("/api/radar/stats", radar_stats),
    Route("/api/radar/confirm", radar_confirm, methods=["POST"]), Route("/api/radar/reset", radar_reset, methods=["POST"])]
app = Starlette(routes=routes, middleware=[Middleware(CORSMiddleware, allow_origins=config.ALLOWED_ORIGINS or ["*"],
                allow_methods=["*"], allow_headers=["*"])])

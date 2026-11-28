"""VULA Verified: provenance instead of guessing.
Real issuers (a bursary fund, a learnership provider, a brand) register, then get a SIGNED stamp code for each genuine
poster, printed as text or a QR. Scanning/pasting the code proves the poster came from that issuer, is live, and has that deadline.
A poster that uses an issuer's name WITHOUT a valid stamp is flagged and the issuer is alerted.
DEMO NOTE: registration is auto-approved here. A real launch needs vetting of issuers (CIPC number, domain/email check)."""
import base64, hashlib, hmac, os, re, sqlite3, time, datetime
from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS issuers(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, kind TEXT, domain TEXT,
  contact_email TEXT, status TEXT DEFAULT 'active', created REAL);
CREATE TABLE IF NOT EXISTS posters(id INTEGER PRIMARY KEY AUTOINCREMENT, issuer_id INTEGER, title TEXT, deadline TEXT,
  url TEXT, created REAL, revoked INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS alerts(id INTEGER PRIMARY KEY AUTOINCREMENT, issuer_id INTEGER, cluster_id INTEGER,
  snippet TEXT, created REAL);
"""
STAMP_RX = re.compile(r"VULA-(\d+)-(\d+)-([A-Z2-7]{10})", re.I)

def db():
    os.makedirs(os.path.dirname(config.DB_PATH) or ".", exist_ok=True)
    c = sqlite3.connect(config.DB_PATH); c.row_factory = sqlite3.Row
    c.executescript(SCHEMA)
    return c

def _sig(issuer_id, poster_id, title, deadline):
    msg = f"{issuer_id}|{poster_id}|{title}|{deadline or ''}".encode()
    return base64.b32encode(hmac.new(config.STAMP_SECRET.encode(), msg, hashlib.sha256).digest()).decode()[:10]

def register_issuer(name, kind="provider", domain="", contact_email=""):
    with db() as c:
        try:
            cur = c.execute("INSERT INTO issuers(name,kind,domain,contact_email,created) VALUES(?,?,?,?,?)",
                            (name.strip(), kind, domain.strip().lower(), contact_email.strip(), time.time()))
        except sqlite3.IntegrityError:
            raise ValueError("issuer name already registered")
        return get_issuer(cur.lastrowid, c)

def get_issuer(issuer_id, conn=None):
    c = conn or db()
    r = c.execute("SELECT * FROM issuers WHERE id=?", (issuer_id,)).fetchone()
    return dict(r) if r else None

def list_issuers():
    with db() as c:
        return [dict(r) for r in c.execute("SELECT * FROM issuers ORDER BY id")]

def create_poster(issuer_id, title, deadline=None, url=""):
    with db() as c:
        if not get_issuer(issuer_id, c): raise ValueError("unknown issuer")
        cur = c.execute("INSERT INTO posters(issuer_id,title,deadline,url,created) VALUES(?,?,?,?,?)",
                        (issuer_id, title.strip(), deadline, url, time.time()))
        pid = cur.lastrowid
    code = f"VULA-{issuer_id}-{pid}-{_sig(issuer_id, pid, title.strip(), deadline)}"
    return {"poster_id": pid, "issuer_id": issuer_id, "title": title.strip(), "deadline": deadline, "url": url,
            "stamp_code": code, "verify_url": f"{config.PUBLIC_BASE}/verify?code={code}"}

def list_posters(issuer_id):
    with db() as c:
        return [dict(r) for r in c.execute("SELECT * FROM posters WHERE issuer_id=? ORDER BY id DESC", (issuer_id,))]

def revoke(poster_id):
    with db() as c:
        return c.execute("UPDATE posters SET revoked=1 WHERE id=?", (poster_id,)).rowcount > 0

def find_stamp(text):
    m = STAMP_RX.search(text or "")
    return m.group(0).upper() if m else None

def verify(code):
    m = STAMP_RX.fullmatch((code or "").strip())
    if not m: return {"valid": False, "reason": "malformed"}
    issuer_id, pid, sig = int(m.group(1)), int(m.group(2)), m.group(3).upper()
    with db() as c:
        p = c.execute("SELECT * FROM posters WHERE id=? AND issuer_id=?", (pid, issuer_id)).fetchone()
        iss = get_issuer(issuer_id, c)
    if not p or not iss: return {"valid": False, "reason": "unknown"}
    if not hmac.compare_digest(sig, _sig(issuer_id, pid, p["title"], p["deadline"])): return {"valid": False, "reason": "bad_signature"}
    if p["revoked"]: return {"valid": False, "reason": "revoked", "issuer": iss["name"]}
    closed = bool(p["deadline"] and p["deadline"] < datetime.date.today().isoformat())
    return {"valid": True, "reason": "closed" if closed else "ok", "closed": closed, "issuer": iss["name"],
            "issuer_id": issuer_id, "title": p["title"], "deadline": p["deadline"], "url": p["url"], "domain": iss["domain"]}

def impersonated_issuer(text):
    """An issuer's name appears in the poster text (word match, 4+ letters)."""
    low = " " + re.sub(r"[^a-z0-9 ]", " ", (text or "").lower()) + " "
    for i in list_issuers():
        n = re.sub(r"[^a-z0-9 ]", " ", i["name"].lower()).strip()
        if len(n) >= 4 and f" {n} " in low: return i
    return None

def add_alert(issuer_id, cluster_id, snippet):
    with db() as c:
        c.execute("INSERT INTO alerts(issuer_id,cluster_id,snippet,created) VALUES(?,?,?,?)", (issuer_id, cluster_id, snippet, time.time()))

def list_alerts(issuer_id):
    with db() as c:
        return [dict(r) for r in c.execute("SELECT * FROM alerts WHERE issuer_id=? ORDER BY id DESC LIMIT 50", (issuer_id,))]

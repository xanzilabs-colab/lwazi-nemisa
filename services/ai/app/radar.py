"""Radar: recognise the same scam when reworded, translated or re-posted from the same contact.
Model: sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2 (Hugging Face).
Privacy: stores vectors, a scrubbed snippet and SALTED HASHES of contacts. Never the raw poster or the numbers."""
import hashlib, re, time
import numpy as np

PHONE = re.compile(r"(?:\+?27|\b0)[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{4}\b")
EMAIL = re.compile(r"[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}", re.I)
LONGNUM = re.compile(r"\b\d{9,13}\b")

class Embedder:
    def __init__(self, name="sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"):
        from sentence_transformers import SentenceTransformer
        self.model = SentenceTransformer(name)
    def __call__(self, text):
        return self.model.encode([text], normalize_embeddings=True)[0].astype(np.float32)

class StubEmbedder:
    """Word-overlap stand-in for tests and for VULA_STUB=1. NOT the real model."""
    def __init__(self, dim=512): self.dim = dim
    def __call__(self, text):
        v = np.zeros(self.dim, dtype=np.float32)
        for w in re.findall(r"[a-z0-9]+", text.lower()):
            if len(w) > 2: v[int(hashlib.md5(w.encode()).hexdigest(), 16) % self.dim] += 1
        n = np.linalg.norm(v)
        return v / n if n else v

class Radar:
    def __init__(self, embed, threshold=0.78, salt="dev-salt"):
        self.embed, self.thr, self.salt = embed, threshold, salt
        self.reset()

    def reset(self):
        self.clusters, self.contact_index, self.total = [], {}, 0

    def _hash(self, s):
        return hashlib.sha256((self.salt + re.sub(r"[\s-]", "", s.lower())).encode()).hexdigest()[:16]

    def contacts(self, text):
        return {self._hash(f) for f in PHONE.findall(text) + EMAIL.findall(text) + LONGNUM.findall(text)}

    @staticmethod
    def scrub(text, n=170):
        t = LONGNUM.sub("[number]", EMAIL.sub("[email]", PHONE.sub("[phone]", text)))
        return re.sub(r"\s+", " ", t).strip()[:n]

    def peek(self, text, english=None):
        """Look up without storing: is this already a known (e.g. confirmed) campaign?"""
        hashes = self.contacts(text)
        for h in hashes:
            if h in self.contact_index: return self.clusters[self.contact_index[h]]
        if self.clusters:
            sims = np.stack([c["centroid"] for c in self.clusters]) @ self.embed(english or text)
            j = int(np.argmax(sims))
            if sims[j] >= self.thr: return self.clusters[j]
        return None

    def add(self, text, english=None, lang="eng_Latn", flags=(), flagged=False, seed=False):
        now = time.time(); self.total += 1
        vec = self.embed(english or text); hashes = self.contacts(text)
        idx = why = None
        for h in hashes:
            if h in self.contact_index: idx, why = self.contact_index[h], "same contact details"; break
        if idx is None and self.clusters:
            sims = np.stack([c["centroid"] for c in self.clusters]) @ vec
            j = int(np.argmax(sims))
            if sims[j] >= self.thr: idx, why = j, f"similar wording ({sims[j]:.2f})"
        if idx is None:
            self.clusters.append({"id": len(self.clusters) + 1, "count": 0, "vsum": np.zeros_like(vec), "centroid": vec,
                "sample": self.scrub(english or text), "langs": {}, "flags": {}, "flagged": 0, "first_seen": now, "last_seen": now,
                "linked_by_contact": 0, "seed": seed, "confirmed": False, "confirmed_by": None})
            idx = len(self.clusters) - 1
        c = self.clusters[idx]
        c["count"] += 1; c["vsum"] = c["vsum"] + vec
        n = np.linalg.norm(c["vsum"]); c["centroid"] = c["vsum"] / n if n else vec
        c["last_seen"] = now; c["langs"][lang] = c["langs"].get(lang, 0) + 1
        for f in flags: c["flags"][f] = c["flags"].get(f, 0) + 1
        c["flagged"] += int(flagged); c["seed"] = c["seed"] and seed
        if why == "same contact details": c["linked_by_contact"] += 1
        for h in hashes: self.contact_index[h] = idx
        return {"cluster_id": c["id"], "repeat": c["count"] > 1, "seen": c["count"], "why": why,
                "first_seen": c["first_seen"], "confirmed": c["confirmed"]}

    def confirm(self, cluster_id, by):
        for c in self.clusters:
            if c["id"] == cluster_id:
                c["confirmed"], c["confirmed_by"] = True, by
                return True
        return False

    def feed(self, limit=30):
        rows = sorted(self.clusters, key=lambda c: -c["last_seen"])[:limit]
        return [{"id": c["id"], "count": c["count"], "sample": c["sample"], "seed": c["seed"], "confirmed": c["confirmed"],
                 "languages": sorted(c["langs"], key=lambda k: -c["langs"][k]),
                 "top_flags": sorted(c["flags"], key=lambda k: -c["flags"][k])[:4],
                 "flagged_share": round(c["flagged"] / c["count"], 2), "linked_by_contact": c["linked_by_contact"],
                 "first_seen": c["first_seen"], "last_seen": c["last_seen"]} for c in rows]

    def stats(self):
        rep = [c for c in self.clusters if c["count"] > 1]
        return {"checks": self.total, "campaigns": len(self.clusters), "repeat_campaigns": len(rep),
                "posters_in_repeats": sum(c["count"] for c in rep),
                "languages": sorted({l for c in self.clusters for l in c["langs"]})}

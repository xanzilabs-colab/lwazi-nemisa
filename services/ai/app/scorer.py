"""Our own scam-signal model (trained in notebooks/VULA_scam_signal_model_v2.ipynb on Kaggle data + SA examples).
Python twin of shared/vula_scorer.js. One signal among several. It never decides the verdict on its own."""
import json, math, os, re

class Scorer:
    def __init__(self, path):
        self.m = json.load(open(path, encoding="utf-8"))
        self.stop = set(self.m["stop_words"])
        self.nofee = re.compile(self.m["nofee"])
        self.flags = [(n, re.compile(p), nf) for n, p, nf in self.m["flags"]]
        self.threshold = self.m["threshold"]

    def flag_tokens(self, raw):
        t = str(raw).lower()
        tnf = self.nofee.sub(" ", t)
        out = ["flagnofee"] if self.nofee.search(t) else []
        return out + [n for n, rx, nf in self.flags if rx.search(tnf if nf else t)]

    def score(self, raw):
        m = self.m
        t = str(raw).lower()
        t = re.sub(r"#url_[a-z0-9]+#", " urltoken ", t)
        t = re.sub(r"#email_[a-z0-9]+#", " emailtoken ", t)
        t = re.sub(r"#phone_[a-z0-9]+#", " phonetoken ", t)
        tnf = self.nofee.sub(" ", t)
        flags = ["flagnofee"] if self.nofee.search(t) else []
        flags += [n for n, rx, nf in self.flags if rx.search(tnf if nf else t)]
        t = re.sub(r"<[^>]+>", " ", t); t = re.sub(r"&[a-z]+;", " ", t); t = re.sub(r"[^a-z0-9\s]", " ", t)
        toks = flags + [w for w in t.split() if len(w) > 1 and w not in self.stop]
        grams = toks + [toks[i] + " " + toks[i + 1] for i in range(len(toks) - 1)]
        counts = {}
        for g in grams:
            if g in m["terms"]:
                counts[g] = counts.get(g, 0) + 1
        w = {g: (1 + math.log(c)) * m["terms"][g][0] for g, c in counts.items()}
        norm = math.sqrt(sum(x * x for x in w.values())) or 1.0
        parts = sorted(((g, x / norm * m["terms"][g][1]) for g, x in w.items()), key=lambda p: -p[1])
        signal = 1 / (1 + math.exp(-(m["intercept"] + sum(c for _, c in parts))))
        return {"signal": signal, "flagged": signal >= self.threshold, "flags": flags,
                "toward_scam": [p for p in parts if p[1] > 0][:8], "toward_normal": [p for p in parts if p[1] < 0][-8:][::-1]}

def load_scorer(path):
    """Returns a Scorer, or None if the trained model file is not there yet (the service still runs on rules alone)."""
    return Scorer(path) if os.path.exists(path) else None

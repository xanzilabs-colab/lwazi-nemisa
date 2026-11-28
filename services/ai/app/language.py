"""Language ID + translation to English, using open-source Hugging Face models.
  facebook/fasttext-language-identification  (language ID, NLLB codes such as zul_Latn)
  facebook/nllb-200-distilled-600M           (translation)
Check both model cards for licences (believed non-commercial: fine for the hackathon)."""
import re

class Translator:
    LID_REPO, LID_FILE = "facebook/fasttext-language-identification", "model.bin"
    MT_REPO = "facebook/nllb-200-distilled-600M"
    MIN_CHARS, MIN_PROB = 20, 0.60

    def __init__(self):
        import fasttext, torch
        from huggingface_hub import hf_hub_download
        from transformers import AutoTokenizer, AutoModelForSeq2SeqLM
        self.torch = torch
        self.lid = fasttext.load_model(hf_hub_download(self.LID_REPO, self.LID_FILE))
        self.tok = AutoTokenizer.from_pretrained(self.MT_REPO)
        self.mt = AutoModelForSeq2SeqLM.from_pretrained(self.MT_REPO).eval()
        self.eng = self.tok.convert_tokens_to_ids("eng_Latn")

    def detect(self, text):
        prob, label = self.lid.f.predict(text.replace("\n", " ") + "\n", 1, 0.0, "strict")[0]   # avoids a numpy-2 bug in fasttext
        return label.replace("__label__", ""), float(prob)

    def supported(self, code):
        return self.tok.convert_tokens_to_ids(code) != self.tok.unk_token_id

    def to_english(self, text, src):
        self.tok.src_lang = src
        enc = self.tok(text, return_tensors="pt", truncation=True, max_length=256)
        with self.torch.no_grad():
            out = self.mt.generate(**enc, forced_bos_token_id=self.eng, max_new_tokens=256, num_beams=2)
        return self.tok.batch_decode(out, skip_special_tokens=True)[0]

    def process(self, text):
        """Sentence by sentence, so a poster mixing English and isiZulu is handled properly."""
        segs = []
        for s in [x.strip() for x in re.split(r"(?<=[.!?])\s+|\n+", text) if x.strip()]:
            lang, prob = self.detect(s)
            go = lang != "eng_Latn" and prob >= self.MIN_PROB and len(s) >= self.MIN_CHARS and self.supported(lang)
            segs.append({"text": s, "lang": lang, "prob": round(prob, 2), "english": self.to_english(s, lang) if go else None})
        return segs

def english_only(text):
    return [{"text": text, "lang": "eng_Latn", "prob": 1.0, "english": None}]

// VULA scam-signal scorer. Usage: const m = await (await fetch('vula_scam_model.json')).json();
//   const r = vulaScore("poster text", m);  // {signal:0..1, flagged:bool, flags:[...], toward_scam:[[term,weight]], toward_normal:[[term,weight]]}
function vulaScore(raw, m) {
  if (!m._stop) {
    m._stop = new Set(m.stop_words);
    m._nofee = new RegExp(m.nofee, 'u'); m._nofeeG = new RegExp(m.nofee, 'gu');
    m._flags = m.flags.map(f => [f[0], new RegExp(f[1], 'u'), f[2]]);
  }
  let t = String(raw).toLowerCase()
    .replace(/#url_[a-z0-9]+#/g, ' urltoken ').replace(/#email_[a-z0-9]+#/g, ' emailtoken ')
    .replace(/#phone_[a-z0-9]+#/g, ' phonetoken ');
  const tnf = t.replace(m._nofeeG, ' ');
  const flags = m._nofee.test(t) ? ['flagnofee'] : [];
  for (const [name, re, nf] of m._flags) if (re.test(nf ? tnf : t)) flags.push(name);
  t = t.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/[^a-z0-9\s]/g, ' ');
  const toks = flags.concat(t.split(/\s+/).filter(w => w.length > 1 && !m._stop.has(w)));
  const grams = toks.slice();
  for (let i = 0; i + 1 < toks.length; i++) grams.push(toks[i] + ' ' + toks[i + 1]);
  const counts = {};
  for (const g of grams) if (m.terms[g]) counts[g] = (counts[g] || 0) + 1;
  let norm = 0; const w = {};
  for (const g in counts) { const x = (1 + Math.log(counts[g])) * m.terms[g][0]; w[g] = x; norm += x * x; }
  norm = Math.sqrt(norm) || 1;
  let score = m.intercept; const parts = [];
  for (const g in w) { const c = (w[g] / norm) * m.terms[g][1]; score += c; parts.push([g, c]); }
  parts.sort((a, b) => b[1] - a[1]);
  const signal = 1 / (1 + Math.exp(-score));
  return { signal, flagged: signal >= m.threshold, flags,
           toward_scam: parts.filter(p => p[1] > 0).slice(0, 8),
           toward_normal: parts.filter(p => p[1] < 0).slice(-8).reverse() };
}
if (typeof module !== 'undefined') module.exports = { vulaScore };

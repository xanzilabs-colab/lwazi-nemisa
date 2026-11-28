const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

export async function gemini<T>(prompt: string, shape: string): Promise<T> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is missing');
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: `${prompt}\n\nReturn ONLY valid JSON in this shape: ${shape}` }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}`);
  const j = await r.json();
  const t: string = j.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
  return JSON.parse(t.replace(/```json|```/g, '').trim());
}

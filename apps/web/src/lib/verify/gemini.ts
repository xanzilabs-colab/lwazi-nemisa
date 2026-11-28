const DEFAULT_MODEL = 'gemini-3.1-flash-lite';
const FALLBACK_MODELS = ['gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-flash-lite-latest'];

export function getGeminiModel(): string {
  const configuredModel = process.env.GEMINI_MODEL?.trim();
  return !configuredModel || configuredModel === 'gemini-2.5-flash'
    ? DEFAULT_MODEL
    : configuredModel;
}

async function generate<T>(model: string, key: string, prompt: string, shape: string): Promise<T> {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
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

function isTransientFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const status = /^Gemini (\d{3})$/.exec(error.message)?.[1];
  return status
    ? [408, 429, 500, 502, 503, 504].includes(Number(status))
    : error.name === 'TimeoutError' || error.name === 'AbortError' || error instanceof TypeError;
}

export async function gemini<T>(prompt: string, shape: string): Promise<T> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is missing');
  const models = [...new Set([getGeminiModel(), ...FALLBACK_MODELS])];
  let lastError: unknown;
  for (const model of models) {
    try {
      return await generate<T>(model, key, prompt, shape);
    } catch (error) {
      if (!isTransientFailure(error)) throw error;
      lastError = error;
    }
  }
  throw lastError;
}

import { verify } from '@/lib/verify/pipeline';
import { getGeminiModel } from '@/lib/verify/gemini';

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 10;
const rateState = globalThis as typeof globalThis & {
  __lwaziVerifyBuckets?: Map<string, { startedAt: number; count: number }>;
};
rateState.__lwaziVerifyBuckets ??= new Map();
const rateBuckets = rateState.__lwaziVerifyBuckets;

function isRateLimited(req: Request): boolean {
  const forwarded = req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
  const now = Date.now();
  for (const [key, bucket] of rateBuckets) if (now - bucket.startedAt >= RATE_WINDOW_MS) rateBuckets.delete(key);
  if (rateBuckets.size > 1000) rateBuckets.clear();
  const bucket = rateBuckets.get(forwarded);
  if (!bucket || now - bucket.startedAt >= RATE_WINDOW_MS) {
    rateBuckets.set(forwarded, { startedAt: now, count: 1 });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT;
}

function geminiVisionKey() {
  return process.env.GEMINI_API_KEY?.trim() || '';
}

async function readImageText(base64: string, mime: string): Promise<string> {
  const key = geminiVisionKey();
  if (!key) return '';
  const model = getGeminiModel();
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        contents: [{ parts: [
          { text: 'Extract all readable text from this opportunity poster. Preserve names, dates, fees, links, email addresses and requirements. Return only the extracted text; do not invent missing text.' },
          { inline_data: { mime_type: mime, data: base64 } },
        ] }],
        generationConfig: { temperature: 0, responseMimeType: 'text/plain' },
      }),
    });
    if (!response.ok) return '';
    const json = await response.json();
    return (json.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text || '').join('\n') || '').trim();
  } catch {
    return '';
  }
}

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  if (isRateLimited(req)) return Response.json({ error: 'Too many verification requests. Please wait a minute and try again.' }, { status: 429 });
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return Response.json({ error: 'Invalid verification request.' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: 'Invalid verification request.' }, { status: 400 });
  }
  let text = typeof body.text === 'string' ? body.text : '';
  const imageValue = typeof body.image_base64 === 'string' ? body.image_base64 : '';
  const imageBase64 = imageValue;

  if (imageBase64) {
    const match = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=\r\n]+)$/i.exec(imageBase64);
    if (!match) {
      return Response.json({ error: 'The uploaded image must be JPG, PNG, or WebP.' }, { status: 400 });
    }
    const base64 = match[2].replace(/\s/g, '');
    if (base64.length > 16_000_000) return Response.json({ error: 'The poster image is too large.' }, { status: 413 });
    const decoded = Buffer.from(base64, 'base64');
    if (decoded.length === 0 || decoded.toString('base64').replace(/=+$/, '') !== base64.replace(/=+$/, '')) {
      return Response.json({ error: 'The uploaded image data is invalid.' }, { status: 400 });
    }
    const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const ocrText = await readImageText(base64, mime);
    if (ocrText) text = [text, `OCR POSTER TEXT:\n${ocrText}`].filter(Boolean).join('\n\n');
    if (!ocrText && !text.trim()) {
      return Response.json({
        error: 'Lwazi could not read text from that image. Paste the post text or try a clearer screenshot.',
      }, { status: 422 });
    }
  }

  if (!text.trim() || text.length > 12000)
    return Response.json({ error: 'Paste a link, post text, or upload a readable poster image.' }, { status: 400 });
  const submittedText = text.trim();
  const submissionType = imageBase64 ? 'image' : /^https?:\/\/\S+$/i.test(submittedText) ? 'url' : 'text';

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(c) {
      const send = (o: object) => c.enqueue(enc.encode(JSON.stringify(o) + '\n'));
      try {
        send({
          result: await verify(submittedText, (step) => send({ step })),
          submittedText,
          submissionType,
        });
      }
      catch (e: unknown) { send({ error: e instanceof Error ? e.message : 'Verification failed' }); }
      c.close();
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' } });
}

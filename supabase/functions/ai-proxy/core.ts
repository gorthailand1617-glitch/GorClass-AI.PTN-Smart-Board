/**
 * Pure TypeScript core for the Supabase `ai-proxy` Edge Function.
 * Zero Deno or esm.sh globals so it can be unit-tested directly under Vitest.
 * Dev By Kru.gorthailand
 */

export type AiProxyAction = 'summarize_one_minute_paper' | 'generate_prompt_variants';

export interface CorsResolution {
  allowed: boolean;
  headers: Record<string, string>;
}

export interface RateLimiterOptions {
  maxRequests?: number;
  windowMs?: number;
  maxTrackedUsers?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSec: number;
}

export interface UserRateLimiter {
  check: (userId: string, nowMs?: number) => RateLimitResult;
}

export interface OwnershipCheckResult {
  ok: boolean;
  userId?: string;
  status?: 401 | 403;
  error?: string;
}

export interface AiProxyDeps {
  allowedOrigins: string[];
  geminiKey?: string;
  geminiModel?: string;
  fetchImpl?: typeof fetch;
  rateLimiter?: UserRateLimiter;
  verifyTeacherOwnership: (
    authHeader: string,
    pin?: string,
  ) => Promise<OwnershipCheckResult>;
}

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
}

const ALLOWED_ACTIONS = new Set<AiProxyAction>([
  'summarize_one_minute_paper',
  'generate_prompt_variants',
]);

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const GEMINI_TIMEOUT_MS = 15_000;
const MAX_ENTRIES = 100;
const MAX_ENTRY_LENGTH = 400;
const MAX_TOPIC_LENGTH = 500;
const MAX_VARIANTS = 5;

export function parseAllowedOrigins(raw?: string): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const cleaned = part.trim().replace(/\/+$/, '');
    if (!cleaned || cleaned === '*') continue;
    seen.add(cleaned);
  }
  return Array.from(seen);
}

export function resolveCorsHeaders(
  requestOrigin: string | null,
  allowedOrigins: string[],
): CorsResolution {
  const headers: Record<string, string> = {
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  const normalizedOrigin = requestOrigin ? requestOrigin.trim().replace(/\/+$/, '') : '';
  const allowed = Boolean(normalizedOrigin && allowedOrigins.includes(normalizedOrigin));
  if (allowed) {
    headers['Access-Control-Allow-Origin'] = normalizedOrigin;
  }

  return { allowed, headers };
}

export function createUserRateLimiter(options: RateLimiterOptions = {}): UserRateLimiter {
  const maxRequests = Math.max(1, options.maxRequests ?? 12);
  const windowMs = Math.max(1, options.windowMs ?? 60_000);
  const maxTrackedUsers = Math.max(1, options.maxTrackedUsers ?? 2000);
  const hitsByUser = new Map<string, number[]>();

  return {
    check(userId: string, nowMs = Date.now()): RateLimitResult {
      const cutoff = nowMs - windowMs;
      const existing = hitsByUser.get(userId) ?? [];
      const recent = existing.filter((ts) => ts > cutoff);

      if (recent.length >= maxRequests) {
        const retryAfterMs = Math.max(1, recent[0] + windowMs - nowMs);
        hitsByUser.delete(userId);
        hitsByUser.set(userId, recent);
        return {
          allowed: false,
          retryAfterSec: Math.max(1, Math.ceil(retryAfterMs / 1000)),
        };
      }

      if (!hitsByUser.has(userId) && hitsByUser.size >= maxTrackedUsers) {
        for (const [key, timestamps] of hitsByUser) {
          const active = timestamps.filter((ts) => ts > cutoff);
          if (active.length === 0) {
            hitsByUser.delete(key);
          }
        }
        while (hitsByUser.size >= maxTrackedUsers) {
          const oldestKey = hitsByUser.keys().next().value;
          if (oldestKey === undefined) break;
          hitsByUser.delete(oldestKey);
        }
      }

      recent.push(nowMs);
      hitsByUser.delete(userId);
      hitsByUser.set(userId, recent);
      return { allowed: true, retryAfterSec: 0 };
    },
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...extraHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function buildPrompt(action: AiProxyAction, topic: string, entries: string[]): string {
  const cleanTopic = topic.trim();
  const cleanEntries = entries.map((item) => item.trim()).filter(Boolean);

  if (action === 'generate_prompt_variants') {
    const contextBlock =
      cleanEntries.length > 0
        ? `\nบริบท/คำตอบนักเรียนเพิ่มเติม:\n${cleanEntries.map((item, idx) => `${idx + 1}. ${item}`).join('\n')}`
        : '';
    return [
      `คุณคือผู้ช่วยออกแบบคำถามกระตุ้นการคิดในห้องเรียนสำหรับครู`,
      `หัวข้อบทเรียน: ${cleanTopic}${contextBlock}`,
      `สร้างคำถามปลายเปิดที่หลากหลายสำหรับกระตุ้นการอภิปรายในชั้นเรียน จำนวน 5 ข้อ`,
      `ตอบเป็นภาษาไทย ข้อละ 1 บรรทัด สั้น กระชับ ชัดเจน และไม่ต้องใส่คำนำหรือคำสรุป`,
    ].join('\n');
  }

  const entriesBlock =
    cleanEntries.length > 0
      ? cleanEntries.map((item, idx) => `${idx + 1}. ${item}`).join('\n')
      : '(ยังไม่มีคำตอบจากนักเรียน)';

  return [
    `คุณคือผู้ช่วยครูวิเคราะห์ผล One-Minute Paper หลังจบคาบเรียน`,
    `หัวข้อบทเรียน: ${cleanTopic}`,
    `คำตอบของนักเรียน:\n${entriesBlock}`,
    `กรุณาสรุปประเด็นสำคัญเป็นภาษาไทยอย่างกระชับ 3 ส่วน: 1) จุดที่นักเรียนเข้าใจแล้ว 2) จุดที่ยังสับสนหรือเข้าใจคลาดเคลื่อน 3) ข้อเสนอแนะการทบทวนในคาบถัดไป`,
  ].join('\n');
}

function extractPromptVariants(summary: string): string[] {
  return summary
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^(?:[-*•]+|\d+[.)])\s*/, '').trim())
    .filter((line) => line.length > 0)
    .slice(0, MAX_VARIANTS);
}

export async function handleAiProxyRequest(
  req: Request,
  deps: AiProxyDeps,
): Promise<Response> {
  if (!deps.allowedOrigins || deps.allowedOrigins.length === 0) {
    return jsonResponse({ error: 'ALLOWED_ORIGIN is not configured.' }, 503);
  }

  const requestOrigin = req.headers.get('Origin');
  const cors = resolveCorsHeaders(requestOrigin, deps.allowedOrigins);
  if (requestOrigin !== null && requestOrigin.trim().length > 0 && !cors.allowed) {
    return jsonResponse({ error: 'Origin not allowed' }, 403, cors.headers);
  }

  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: cors.headers });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method Not Allowed' }, 405, cors.headers);
  }

  const geminiKey = deps.geminiKey?.trim();
  if (!geminiKey) {
    return jsonResponse({ error: 'AI service is not configured.' }, 503, cors.headers);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ') || authHeader.slice(7).trim().length === 0) {
    return jsonResponse({ error: 'Unauthorized' }, 401, cors.headers);
  }

  const rawBody = await req.json().catch(() => null);
  const candidatePin =
    isPlainObject(rawBody) &&
    typeof rawBody.pin === 'string' &&
    /^\d{4}$/.test(rawBody.pin)
      ? rawBody.pin
      : undefined;

  const ownership = await deps.verifyTeacherOwnership(authHeader, candidatePin);
  if (!ownership.ok) {
    const status = ownership.status === 401 ? 401 : 403;
    return jsonResponse(
      { error: ownership.error || (status === 401 ? 'Invalid session token' : 'Forbidden') },
      status,
      cors.headers,
    );
  }

  if (deps.rateLimiter) {
    const rate = deps.rateLimiter.check(ownership.userId || authHeader);
    if (!rate.allowed) {
      return jsonResponse(
        {
          error: 'Too many AI requests. Please try again shortly.',
          retryAfterSec: rate.retryAfterSec,
        },
        429,
        {
          ...cors.headers,
          'Retry-After': String(rate.retryAfterSec),
        },
      );
    }
  }

  if (!isPlainObject(rawBody)) {
    return jsonResponse({ error: 'Invalid JSON request body' }, 400, cors.headers);
  }

  if (
    rawBody.action !== undefined &&
    (typeof rawBody.action !== 'string' || !ALLOWED_ACTIONS.has(rawBody.action as AiProxyAction))
  ) {
    return jsonResponse({ error: 'Unsupported action' }, 400, cors.headers);
  }
  const action: AiProxyAction =
    typeof rawBody.action === 'string'
      ? (rawBody.action as AiProxyAction)
      : 'summarize_one_minute_paper';

  if (
    typeof rawBody.topic !== 'string' ||
    rawBody.topic.trim().length === 0 ||
    rawBody.topic.length > MAX_TOPIC_LENGTH
  ) {
    return jsonResponse(
      { error: 'Topic is required (1-500 chars)' },
      400,
      cors.headers,
    );
  }

  if (
    rawBody.pin !== undefined &&
    (typeof rawBody.pin !== 'string' || !/^\d{4}$/.test(rawBody.pin))
  ) {
    return jsonResponse({ error: 'PIN must be a 4-digit string' }, 400, cors.headers);
  }

  let entries: string[] = [];
  if (rawBody.entries !== undefined) {
    if (!Array.isArray(rawBody.entries)) {
      return jsonResponse({ error: 'entries must be an array of strings' }, 400, cors.headers);
    }
    if (rawBody.entries.length > MAX_ENTRIES) {
      return jsonResponse(
        { error: `entries exceeds maximum of ${MAX_ENTRIES} items` },
        400,
        cors.headers,
      );
    }
    for (const entry of rawBody.entries) {
      if (typeof entry !== 'string' || entry.length > MAX_ENTRY_LENGTH) {
        return jsonResponse(
          { error: `Each entry must be a string up to ${MAX_ENTRY_LENGTH} chars` },
          400,
          cors.headers,
        );
      }
    }
    entries = rawBody.entries;
  }

  const model = deps.geminiModel?.trim() || DEFAULT_GEMINI_MODEL;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const prompt = buildPrompt(action, rawBody.topic, entries);
  const fetchFn = deps.fetchImpl ?? fetch;

  let geminiRes: Response;
  try {
    geminiRes = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: prompt }],
          },
        ],
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 1024,
        },
      }),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return jsonResponse(
      { error: isTimeout ? 'AI request timed out' : 'AI upstream request failed' },
      isTimeout ? 504 : 502,
      cors.headers,
    );
  }

  if (!geminiRes.ok) {
    return jsonResponse(
      { error: `AI upstream error (${geminiRes.status})` },
      502,
      cors.headers,
    );
  }

  const geminiJson = (await geminiRes.json().catch(() => null)) as GeminiGenerateContentResponse | null;
  const summary =
    geminiJson?.candidates?.[0]?.content?.parts
      ?.map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('\n')
      .trim() ?? '';

  if (!summary) {
    return jsonResponse({ error: 'AI returned an empty response' }, 502, cors.headers);
  }

  if (action === 'generate_prompt_variants') {
    return jsonResponse(
      {
        ok: true,
        action,
        summary,
        variants: extractPromptVariants(summary),
      },
      200,
      cors.headers,
    );
  }

  return jsonResponse(
    {
      ok: true,
      action,
      summary,
    },
    200,
    cors.headers,
  );
}

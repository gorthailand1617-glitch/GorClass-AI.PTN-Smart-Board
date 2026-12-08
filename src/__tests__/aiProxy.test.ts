import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  callAiProxy,
  parseAiProxyHttpResult,
  type AiProxyAction,
} from '../services/aiProxy';

const supabaseMocks = vi.hoisted(() => ({
  isSupabaseConfigured: vi.fn<() => boolean>(() => false),
  getSupabaseClient: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  isSupabaseConfigured: supabaseMocks.isSupabaseConfigured,
  getSupabaseClient: supabaseMocks.getSupabaseClient,
}));

interface CoreModule {
  parseAllowedOrigins: (raw?: string) => string[];
  resolveCorsHeaders: (
    requestOrigin: string | null,
    allowedOrigins: string[],
  ) => { allowed: boolean; headers: Record<string, string> };
  createUserRateLimiter: (options?: {
    maxRequests?: number;
    windowMs?: number;
    maxTrackedUsers?: number;
  }) => {
    check: (userId: string, nowMs?: number) => { allowed: boolean; retryAfterSec: number };
  };
  handleAiProxyRequest: (
    req: Request,
    deps: {
      allowedOrigins: string[];
      geminiKey?: string;
      geminiModel?: string;
      fetchImpl?: typeof fetch;
      rateLimiter?: {
        check: (userId: string, nowMs?: number) => { allowed: boolean; retryAfterSec: number };
      };
      verifyTeacherOwnership: (
        authHeader: string,
        pin?: string,
      ) => Promise<{
        ok: boolean;
        userId?: string;
        status?: 401 | 403;
        error?: string;
      }>;
    },
  ) => Promise<Response>;
}

const coreUrl = new URL('../../supabase/functions/ai-proxy/core.ts', import.meta.url).href;

async function loadCore(): Promise<CoreModule> {
  return (await import(/* @vite-ignore */ coreUrl)) as CoreModule;
}

describe('ai-proxy core (CORS, Auth, Validation, Rate Limit, Gemini REST)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    supabaseMocks.isSupabaseConfigured.mockReset();
    supabaseMocks.getSupabaseClient.mockReset();
  });

  it('parseAllowedOrigins splits, trims, strips trailing slashes, and rejects empty or wildcard', async () => {
    const { parseAllowedOrigins } = await loadCore();

    expect(parseAllowedOrigins(undefined)).toEqual([]);
    expect(parseAllowedOrigins('  , * , / ')).toEqual([]);
    expect(
      parseAllowedOrigins(' https://app.example.com/ , *, https://stage.example.com///, '),
    ).toEqual(['https://app.example.com', 'https://stage.example.com']);
  });

  it('resolveCorsHeaders sets Vary/Allow headers and only includes Access-Control-Allow-Origin when allowed', async () => {
    const { resolveCorsHeaders } = await loadCore();
    const allowedList = ['https://app.example.com'];

    const allowedRes = resolveCorsHeaders('https://app.example.com', allowedList);
    expect(allowedRes.allowed).toBe(true);
    expect(allowedRes.headers).toEqual({
      Vary: 'Origin',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Origin': 'https://app.example.com',
    });

    const deniedRes = resolveCorsHeaders('https://evil.example.com', allowedList);
    expect(deniedRes.allowed).toBe(false);
    expect(deniedRes.headers.Vary).toBe('Origin');
    expect(deniedRes.headers['Access-Control-Allow-Origin']).toBeUndefined();

    const nullOriginRes = resolveCorsHeaders(null, allowedList);
    expect(nullOriginRes.allowed).toBe(false);
    expect(nullOriginRes.headers['Access-Control-Allow-Origin']).toBeUndefined();
  });

  it('enforces CORS and OPTIONS preflight in handleAiProxyRequest', async () => {
    const { handleAiProxyRequest } = await loadCore();

    const noConfigRes = await handleAiProxyRequest(
      new Request('https://edge.local/ai-proxy', { method: 'POST' }),
      {
        allowedOrigins: [],
        geminiKey: 'secret-key',
        verifyTeacherOwnership: async () => ({ ok: true, userId: 't1' }),
      },
    );
    expect(noConfigRes.status).toBe(503);

    const blockedRes = await handleAiProxyRequest(
      new Request('https://edge.local/ai-proxy', {
        method: 'POST',
        headers: { Origin: 'https://evil.example.com' },
      }),
      {
        allowedOrigins: ['https://app.example.com'],
        geminiKey: 'secret-key',
        verifyTeacherOwnership: async () => ({ ok: true, userId: 't1' }),
      },
    );
    expect(blockedRes.status).toBe(403);
    expect(blockedRes.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const preflightRes = await handleAiProxyRequest(
      new Request('https://edge.local/ai-proxy', {
        method: 'OPTIONS',
        headers: { Origin: 'https://app.example.com' },
      }),
      {
        allowedOrigins: ['https://app.example.com'],
        geminiKey: 'secret-key',
        verifyTeacherOwnership: async () => ({ ok: true, userId: 't1' }),
      },
    );
    expect(preflightRes.status).toBe(200);
    expect(preflightRes.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example.com');
    expect(preflightRes.headers.get('Vary')).toBe('Origin');
  });

  it('returns 401 for missing/invalid JWT and 403 for non-owner teacher or mismatched PIN', async () => {
    const { handleAiProxyRequest } = await loadCore();

    const missingAuth = await handleAiProxyRequest(
      new Request('https://edge.local/ai-proxy', {
        method: 'POST',
        headers: { Origin: 'https://app.example.com', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'summarize_one_minute_paper', topic: 'Fractions' }),
      }),
      {
        allowedOrigins: ['https://app.example.com'],
        geminiKey: 'secret-key',
        verifyTeacherOwnership: async () => ({ ok: true, userId: 't1' }),
      },
    );
    expect(missingAuth.status).toBe(401);

    const invalidJwt = await handleAiProxyRequest(
      new Request('https://edge.local/ai-proxy', {
        method: 'POST',
        headers: {
          Origin: 'https://app.example.com',
          Authorization: 'Bearer expired-token',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'summarize_one_minute_paper', topic: 'Fractions' }),
      }),
      {
        allowedOrigins: ['https://app.example.com'],
        geminiKey: 'secret-key',
        verifyTeacherOwnership: async () => ({
          ok: false,
          status: 401,
          error: 'Invalid session token',
        }),
      },
    );
    expect(invalidJwt.status).toBe(401);

    const verifySpy = vi.fn(async (_auth: string, pin?: string) =>
      pin === '1234'
        ? { ok: true, userId: 'teacher-1' }
        : { ok: false, status: 403 as const, error: 'Active teacher session ownership required' },
    );

    const nonOwner = await handleAiProxyRequest(
      new Request('https://edge.local/ai-proxy', {
        method: 'POST',
        headers: {
          Origin: 'https://app.example.com',
          Authorization: 'Bearer valid-student-jwt',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'summarize_one_minute_paper',
          topic: 'Fractions',
          pin: '9999',
        }),
      }),
      {
        allowedOrigins: ['https://app.example.com'],
        geminiKey: 'secret-key',
        verifyTeacherOwnership: verifySpy,
      },
    );
    expect(nonOwner.status).toBe(403);
    expect(verifySpy).toHaveBeenCalledWith('Bearer valid-student-jwt', '9999');
  });

  it('validates action, topic, pin, and entries limits with 400 responses', async () => {
    const { handleAiProxyRequest } = await loadCore();

    const makePost = (payload: unknown) =>
      handleAiProxyRequest(
        new Request('https://edge.local/ai-proxy', {
          method: 'POST',
          headers: {
            Origin: 'https://app.example.com',
            Authorization: 'Bearer teacher-jwt',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        }),
        {
          allowedOrigins: ['https://app.example.com'],
          geminiKey: 'secret-key',
          verifyTeacherOwnership: async () => ({ ok: true, userId: 'teacher-1' }),
        },
      );

    expect((await makePost({ action: 'unknown_action', topic: 'Math' })).status).toBe(400);
    expect((await makePost({ action: 'summarize_one_minute_paper', topic: '   ' })).status).toBe(400);
    expect(
      (await makePost({ action: 'summarize_one_minute_paper', topic: 'x'.repeat(501) })).status,
    ).toBe(400);
    expect(
      (await makePost({ action: 'summarize_one_minute_paper', topic: 'Math', pin: '12ab' })).status,
    ).toBe(400);
    expect(
      (
        await makePost({
          action: 'summarize_one_minute_paper',
          topic: 'Math',
          entries: Array.from({ length: 101 }, () => 'ok'),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await makePost({
          action: 'summarize_one_minute_paper',
          topic: 'Math',
          entries: ['a'.repeat(401)],
        })
      ).status,
    ).toBe(400);
  });

  it('enforces per-user sliding-window rate limiting with 429 and Retry-After', async () => {
    const { createUserRateLimiter, handleAiProxyRequest } = await loadCore();

    const limiter = createUserRateLimiter({ maxRequests: 2, windowMs: 60_000 });
    expect(limiter.check('u1', 1_000)).toEqual({ allowed: true, retryAfterSec: 0 });
    expect(limiter.check('u1', 2_000)).toEqual({ allowed: true, retryAfterSec: 0 });
    const blocked = limiter.check('u1', 3_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(58);
    expect(limiter.check('u2', 3_000).allowed).toBe(true);
    expect(limiter.check('u1', 61_001).allowed).toBe(true);

    const requestLimiter = createUserRateLimiter({ maxRequests: 1, windowMs: 60_000 });
    const mockFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: 'สรุปบทเรียนเรียบร้อย' }] } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );

    const callOnce = () =>
      handleAiProxyRequest(
        new Request('https://edge.local/ai-proxy', {
          method: 'POST',
          headers: {
            Origin: 'https://app.example.com',
            Authorization: 'Bearer teacher-jwt',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            action: 'summarize_one_minute_paper',
            topic: 'Photosynthesis',
          }),
        }),
        {
          allowedOrigins: ['https://app.example.com'],
          geminiKey: 'secret-key',
          fetchImpl: mockFetch as unknown as typeof fetch,
          rateLimiter: requestLimiter,
          verifyTeacherOwnership: async () => ({ ok: true, userId: 'teacher-1' }),
        },
      );

    expect((await callOnce()).status).toBe(200);
    const rateLimitedRes = await callOnce();
    expect(rateLimitedRes.status).toBe(429);
    expect(Number(rateLimitedRes.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
  });

  it('calls Gemini REST with x-goog-api-key header (never in URL) and returns summary + variants', async () => {
    const { handleAiProxyRequest } = await loadCore();

    const capturedCalls: Array<{ url: string; init: RequestInit }> = [];
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      capturedCalls.push({ url, init: init ?? {} });
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: [
                      '1. ทำไมพืชจึงต้องการแสงแดดในการสร้างอาหาร?',
                      '2. หากไม่มีคลอโรฟิลล์จะเกิดอะไรขึ้น?',
                      '- แก๊สใดที่ถูกปล่อยออกมาจากกระบวนการนี้?',
                      '4. ปัจจัยใดส่งผลต่ออัตราการสังเคราะห์แสงมากที่สุด?',
                      '5. พืชในที่ร่มปรับตัวอย่างไร?',
                      '6. ข้อเกินที่ไม่ควรถูกส่งกลับใน variants',
                    ].join('\n'),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const res = await handleAiProxyRequest(
      new Request('https://edge.local/ai-proxy', {
        method: 'POST',
        headers: {
          Origin: 'https://app.example.com',
          Authorization: 'Bearer teacher-jwt',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'generate_prompt_variants',
          topic: 'การสังเคราะห์ด้วยแสง',
          entries: ['เข้าใจเรื่องคลอโรฟิลล์', 'ยังงงสมการเคมี'],
          pin: '4321',
        }),
      }),
      {
        allowedOrigins: ['https://app.example.com'],
        geminiKey: 'AIza-test-secret',
        geminiModel: 'gemini-2.5-flash',
        fetchImpl: mockFetch as unknown as typeof fetch,
        verifyTeacherOwnership: async () => ({ ok: true, userId: 'teacher-1' }),
      },
    );

    expect(res.status).toBe(200);
    expect(capturedCalls).toHaveLength(1);
    const call = capturedCalls[0];
    expect(call.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(call.url).not.toContain('key=');
    expect(call.url).not.toContain('AIza-test-secret');

    const headers = call.init.headers as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe('AIza-test-secret');
    expect(call.init.signal).toBeInstanceOf(AbortSignal);

    const sentBody = JSON.parse(String(call.init.body)) as {
      generationConfig: { temperature: number; maxOutputTokens: number };
    };
    expect(sentBody.generationConfig).toEqual({
      temperature: 0.4,
      maxOutputTokens: 1024,
    });

    const payload = (await res.json()) as {
      ok: boolean;
      action: AiProxyAction;
      summary: string;
      variants: string[];
    };
    expect(payload.ok).toBe(true);
    expect(payload.action).toBe('generate_prompt_variants');
    expect(payload.summary.length).toBeGreaterThan(0);
    expect(payload.variants).toHaveLength(5);
    expect(payload.variants[0]).toBe('ทำไมพืชจึงต้องการแสงแดดในการสร้างอาหาร?');
    expect(payload.variants[2]).toBe('แก๊สใดที่ถูกปล่อยออกมาจากกระบวนการนี้?');
  });
});

describe('src/services/aiProxy client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    supabaseMocks.isSupabaseConfigured.mockReset();
    supabaseMocks.getSupabaseClient.mockReset();
  });

  it('parseAiProxyHttpResult normalizes success and error HTTP responses', async () => {
    const okRes = new Response(
      JSON.stringify({
        ok: true,
        action: 'generate_prompt_variants',
        summary: 'A\nB',
        variants: ['A', 'B'],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
    expect(await parseAiProxyHttpResult(okRes)).toEqual({
      ok: true,
      action: 'generate_prompt_variants',
      summary: 'A\nB',
      variants: ['A', 'B'],
    });

    const forbiddenRes = new Response(
      JSON.stringify({ error: 'Active teacher session ownership required' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    );
    expect(await parseAiProxyHttpResult(forbiddenRes)).toEqual({
      ok: false,
      error: 'Active teacher session ownership required',
    });

    const rawErrorRes = new Response('Bad Gateway', { status: 502 });
    expect(await parseAiProxyHttpResult(rawErrorRes)).toEqual({
      ok: false,
      error: 'AI Proxy ตอบกลับผิดพลาด (502)',
    });
  });

  it('callAiProxy attaches Supabase access_token when idToken is omitted and forwards request', async () => {
    vi.stubEnv('VITE_AI_PROXY_URL', 'https://project.supabase.co/functions/v1/ai-proxy');
    supabaseMocks.isSupabaseConfigured.mockReturnValue(true);
    supabaseMocks.getSupabaseClient.mockReturnValue({
      auth: {
        getSession: vi.fn(async () => ({
          data: { session: { access_token: 'supa-access-jwt' } },
        })),
      },
    });

    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            ok: true,
            action: 'summarize_one_minute_paper',
            summary: 'สรุปผลจากนักเรียน',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await callAiProxy({
      action: 'summarize_one_minute_paper',
      topic: 'Linear Equations',
      entries: ['เข้าใจการย้ายข้าง'],
      pin: '1234',
    });

    expect(result).toEqual({
      ok: true,
      action: 'summarize_one_minute_paper',
      summary: 'สรุปผลจากนักเรียน',
    });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://project.supabase.co/functions/v1/ai-proxy',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer supa-access-jwt',
        },
        body: JSON.stringify({
          action: 'summarize_one_minute_paper',
          topic: 'Linear Equations',
          entries: ['เข้าใจการย้ายข้าง'],
          pin: '1234',
        }),
      }),
    );
  });

  it('callAiProxy uses explicit idToken without querying Supabase and throws server error on failure', async () => {
    vi.stubEnv('VITE_AI_PROXY_URL', 'https://project.supabase.co/functions/v1/ai-proxy');
    supabaseMocks.isSupabaseConfigured.mockReturnValue(true);

    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: 'Too many AI requests. Please try again shortly.' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      callAiProxy(
        { action: 'summarize_one_minute_paper', topic: 'Gravity' },
        'explicit-id-token',
      ),
    ).rejects.toThrow('Too many AI requests. Please try again shortly.');

    expect(supabaseMocks.getSupabaseClient).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledWith(
      'https://project.supabase.co/functions/v1/ai-proxy',
      expect.objectContaining({
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer explicit-id-token',
        },
      }),
    );
  });
});

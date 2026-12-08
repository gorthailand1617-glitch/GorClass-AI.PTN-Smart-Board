/**
 * Frontend AI Proxy Client — Zero API Keys in Browser
 * All Gemini AI requests route exclusively through VITE_AI_PROXY_URL (Cloud Function / Proxy).
 * Dev By Kru.gorthailand
 */

import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

export type AiProxyAction = 'summarize_one_minute_paper' | 'generate_prompt_variants';

export interface AiProxyRequest {
  action: AiProxyAction;
  topic: string;
  entries?: string[];
  pin?: string;
}

export interface AiProxyResponse {
  ok: boolean;
  action?: AiProxyAction;
  summary?: string;
  variants?: string[];
  error?: string;
}

function isAiProxyAction(value: unknown): value is AiProxyAction {
  return value === 'summarize_one_minute_paper' || value === 'generate_prompt_variants';
}

export function isAiProxyConfigured(): boolean {
  const url = import.meta.env.VITE_AI_PROXY_URL;
  return typeof url === 'string' && url.trim().length > 0;
}

export async function parseAiProxyHttpResult(response: Response): Promise<AiProxyResponse> {
  const raw = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  const serverError =
    raw && typeof raw.error === 'string' && raw.error.trim().length > 0
      ? raw.error.trim()
      : undefined;

  if (!response.ok) {
    return {
      ok: false,
      error: serverError || `AI Proxy ตอบกลับผิดพลาด (${response.status})`,
    };
  }

  if (!raw || raw.ok !== true) {
    return {
      ok: false,
      error: serverError || `AI Proxy ตอบกลับไม่ถูกต้อง (${response.status})`,
    };
  }

  const variants = Array.isArray(raw.variants)
    ? raw.variants.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : undefined;

  return {
    ok: true,
    ...(isAiProxyAction(raw.action) ? { action: raw.action } : {}),
    ...(typeof raw.summary === 'string' ? { summary: raw.summary } : {}),
    ...(variants ? { variants } : {}),
  };
}

export async function callAiProxy(
  payload: AiProxyRequest,
  idToken?: string,
): Promise<AiProxyResponse> {
  const proxyUrl = import.meta.env.VITE_AI_PROXY_URL?.trim();
  if (!proxyUrl) {
    throw new Error('ยังไม่ได้ตั้งค่า VITE_AI_PROXY_URL (ฟีเจอร์ AI ฝั่ง Proxy ยังไม่เปิดใช้งานในโหมด MVP)');
  }

  let token = idToken?.trim() || undefined;
  if (!token && isSupabaseConfigured()) {
    try {
      const client = getSupabaseClient();
      if (client) {
        const { data } = await client.auth.getSession();
        token = data.session?.access_token?.trim() || undefined;
      }
    } catch {
      // Ignore auth lookup failures; proxy endpoint will enforce authorization.
    }
  }

  const response = await fetch(proxyUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  const parsed = await parseAiProxyHttpResult(response);
  if (!parsed.ok) {
    throw new Error(parsed.error || `AI Proxy ตอบกลับผิดพลาด (${response.status})`);
  }

  return parsed;
}

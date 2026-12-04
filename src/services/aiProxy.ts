/**
 * Frontend AI Proxy Client — Zero API Keys in Browser
 * All Gemini AI requests route exclusively through VITE_AI_PROXY_URL (Cloud Function / Proxy).
 * Dev By Kru.gorthailand
 */

export interface AiProxyRequest {
  action: 'summarize_one_minute_paper' | 'generate_prompt_variants';
  topic: string;
  entries?: string[];
}

export interface AiProxyResponse {
  ok: boolean;
  summary?: string;
  error?: string;
}

export function isAiProxyConfigured(): boolean {
  const url = import.meta.env.VITE_AI_PROXY_URL;
  return typeof url === 'string' && url.trim().length > 0;
}

export async function callAiProxy(
  payload: AiProxyRequest,
  idToken?: string,
): Promise<AiProxyResponse> {
  const proxyUrl = import.meta.env.VITE_AI_PROXY_URL?.trim();
  if (!proxyUrl) {
    throw new Error('ยังไม่ได้ตั้งค่า VITE_AI_PROXY_URL (ฟีเจอร์ AI ฝั่ง Proxy ยังไม่เปิดใช้งานในโหมด MVP)');
  }

  const response = await fetch(proxyUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(`AI Proxy ตอบกลับผิดพลาด (${response.status})`);
  }

  return (await response.json()) as AiProxyResponse;
}

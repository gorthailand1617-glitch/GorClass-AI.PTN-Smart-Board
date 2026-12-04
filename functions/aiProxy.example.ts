/**
 * Reference Cloud Function / Server-Side AI Proxy Skeleton (Blueprint v2.1)
 * IMPORTANT: Never place GEMINI_API_KEY in React/Vite frontend code.
 * Deploy this handler to Firebase Cloud Functions v2, Cloud Run, or Google Apps Script
 * and expose its URL via VITE_AI_PROXY_URL.
 *
 * Dev By Kru.gorthailand
 */

export interface AiProxyPayload {
  action: 'summarize_one_minute_paper' | 'generate_prompt_variants';
  topic: string;
  entries?: string[];
}

export async function handleAiProxyRequest(
  req: { method: string; headers: Record<string, string | undefined>; body: AiProxyPayload },
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (req.method !== 'POST') {
    return { status: 405, body: { error: 'Method Not Allowed' } };
  }

  // Server-side secret only (configured in Cloud Secret Manager / Functions env)
  const geminiApiKey = process.env.GEMINI_API_KEY;
  if (!geminiApiKey) {
    return { status: 503, body: { error: 'AI service is not configured on server.' } };
  }

  // Validate caller token (Firebase ID Token) before invoking Gemini API
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return { status: 401, body: { error: 'Missing Authorization token.' } };
  }

  const { action, topic } = req.body;
  if (!topic || typeof topic !== 'string' || topic.trim().length === 0) {
    return { status: 400, body: { error: 'Topic is required.' } };
  }

  // Placeholder response illustrating server-side call boundary
  return {
    status: 200,
    body: {
      ok: true,
      action,
      note: 'Connect this handler to Gemini REST/SDK using process.env.GEMINI_API_KEY on server.',
    },
  };
}

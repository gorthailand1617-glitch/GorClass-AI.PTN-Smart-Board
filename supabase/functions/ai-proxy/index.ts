// Supabase Edge Function AI Proxy (Free Tier — Server-Side GEMINI_API_KEY Only)
// Deploy with: supabase functions deploy ai-proxy
// Set secrets: supabase secrets set GEMINI_API_KEY=... ALLOWED_ORIGIN=https://your-app.vercel.app
// Dev By Kru.gorthailand

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req: Request) => {
  const allowedOrigin = Deno.env.get('ALLOWED_ORIGIN')?.trim();
  if (!allowedOrigin) {
    return new Response(JSON.stringify({ error: 'ALLOWED_ORIGIN is not configured.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const requestOrigin = req.headers.get('Origin');
  if (requestOrigin && requestOrigin !== allowedOrigin) {
    return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const corsHeaders = {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const geminiKey = Deno.env.get('GEMINI_API_KEY');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!geminiKey || !supabaseUrl || !supabaseAnonKey) {
    return new Response(JSON.stringify({ error: 'AI service is not configured.' }), {
      status: 503,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: authErr } = await supabase.auth.getUser();
  if (authErr || !userData.user) {
    return new Response(JSON.stringify({ error: 'Invalid session token' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const body = (await req.json().catch(() => null)) as {
    action?: string;
    topic?: string;
  } | null;

  const allowedActions = new Set(['summarize_one_minute_paper', 'generate_prompt_variants']);
  if (
    body?.action !== undefined &&
    (typeof body.action !== 'string' || !allowedActions.has(body.action))
  ) {
    return new Response(JSON.stringify({ error: 'Unsupported action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
  const action =
    typeof body?.action === 'string' ? body.action : 'summarize_one_minute_paper';

  if (
    !body?.topic ||
    typeof body.topic !== 'string' ||
    body.topic.trim().length === 0 ||
    body.topic.length > 500
  ) {
    return new Response(JSON.stringify({ error: 'Topic is required (1-500 chars)' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  return new Response(
    JSON.stringify({
      ok: true,
      action,
      note: 'Edge Function verified user JWT; wire Gemini REST call with GEMINI_API_KEY here.',
    }),
    {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    },
  );
});

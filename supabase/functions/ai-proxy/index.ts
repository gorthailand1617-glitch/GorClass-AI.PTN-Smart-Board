// Supabase Edge Function AI Proxy (Free Tier — Server-Side GEMINI_API_KEY Only)
// Deploy with: supabase functions deploy ai-proxy
// Set secrets: supabase secrets set GEMINI_API_KEY=... ALLOWED_ORIGIN=https://your-app.vercel.app
// Dev By Kru.gorthailand

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  createUserRateLimiter,
  handleAiProxyRequest,
  parseAllowedOrigins,
} from './core.ts';

const rateLimiter = createUserRateLimiter();

Deno.serve(async (req: Request) => {
  const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGIN'));
  const geminiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
  const geminiModel = Deno.env.get('GEMINI_MODEL')?.trim() || undefined;
  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')?.trim();

  return handleAiProxyRequest(req, {
    allowedOrigins,
    geminiKey: supabaseUrl && supabaseAnonKey ? geminiKey : undefined,
    geminiModel,
    rateLimiter,
    verifyTeacherOwnership: async (authHeader, pin) => {
      const supabase = createClient(supabaseUrl!, supabaseAnonKey!, {
        global: { headers: { Authorization: authHeader } },
      });

      const { data: userData, error: authErr } = await supabase.auth.getUser();
      if (authErr || !userData.user) {
        return {
          ok: false,
          status: 401,
          error: 'Invalid session token',
        };
      }

      let query = supabase
        .from('sessions')
        .select('pin')
        .eq('tid', userData.user.id)
        .eq('status', 'active')
        .gt('expires_at', new Date().toISOString())
        .limit(1);

      if (pin) {
        query = query.eq('pin', pin);
      }

      const { data: sessions, error: sessionErr } = await query;
      if (sessionErr || !sessions || sessions.length === 0) {
        return {
          ok: false,
          status: 403,
          error: 'Active teacher session ownership required',
        };
      }

      return {
        ok: true,
        userId: userData.user.id,
      };
    },
  });
});

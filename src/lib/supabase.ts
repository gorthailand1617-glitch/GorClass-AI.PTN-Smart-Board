import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function readSupabaseConfig(): { url: string; anonKey: string } {
  return {
    url: import.meta.env.VITE_SUPABASE_URL?.trim() ?? '',
    anonKey:
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
      import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ||
      '',
  };
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = readSupabaseConfig();
  return Boolean(url && anonKey);
}

let cachedClient: SupabaseClient | null = null;
let cachedUserId: string | null = null;
let authPromise: Promise<string> | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    const { url, anonKey } = readSupabaseConfig();
    cachedClient = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
      realtime: {
        params: {
          eventsPerSecond: 30,
        },
      },
    });
    cachedClient.auth.onAuthStateChange((_event, session) => {
      cachedUserId = session?.user?.id ?? null;
    });
  }
  return cachedClient;
}

export async function ensureSupabaseAnonymousAuth(): Promise<string> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase ยังไม่ได้ตั้งค่าใน .env');
  }

  if (cachedUserId) {
    return cachedUserId;
  }

  if (!authPromise) {
    authPromise = (async () => {
      try {
        const { data: sessionData } = await client.auth.getSession();
        if (sessionData.session?.user) {
          cachedUserId = sessionData.session.user.id;
          return cachedUserId;
        }

        const { data, error } = await client.auth.signInAnonymously();
        if (error || !data.user) {
          throw new Error('ไม่สามารถยืนยันตัวตนแบบ Anonymous กับ Supabase ได้');
        }
        cachedUserId = data.user.id;
        return cachedUserId;
      } finally {
        authPromise = null;
      }
    })();
  }

  return authPromise;
}

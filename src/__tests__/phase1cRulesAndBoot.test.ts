import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/pdfSlides', () => ({
  renderPdfToSlides: vi.fn(async () => []),
}));

import { generatePin, isNonCollisionBootError } from '../pages/ControllerPage';

const ROOT_DIR = resolve(__dirname, '../..');
const FIRESTORE_RULES_PATH = resolve(ROOT_DIR, 'firestore.rules');
const SUPABASE_SCHEMA_PATH = resolve(ROOT_DIR, 'supabase/schema.sql');
const CONTROLLER_PAGE_PATH = resolve(ROOT_DIR, 'src/pages/ControllerPage.tsx');

const firestoreRules = readFileSync(FIRESTORE_RULES_PATH, 'utf8');
const supabaseSchema = readFileSync(SUPABASE_SCHEMA_PATH, 'utf8');
const controllerSource = readFileSync(CONTROLLER_PAGE_PATH, 'utf8');

describe('Phase 1C: firestore.rules hardening', () => {
  it('enforces 4-digit PIN format, active status, isLocked bool, createdAt, and 24h TTL on sessions', () => {
    expect(firestoreRules).toContain("allow get: if isSignedIn() && pin.matches('^[0-9]{4}$');");
    expect(firestoreRules).toContain("&& pin.matches('^[0-9]{4}$')");
    expect(firestoreRules).toContain("&& request.resource.data.status == 'active'");
    expect(firestoreRules).toContain('&& request.resource.data.isLocked is bool');
    expect(firestoreRules).toContain('&& request.resource.data.createdAt is timestamp');
    expect(firestoreRules).toContain("&& request.resource.data.expiresAt <= request.time + duration.value(24, 'h');");

    expect(firestoreRules).toContain('&& request.resource.data.pin == resource.data.pin');
    expect(firestoreRules).toContain('&& request.resource.data.createdAt == resource.data.createdAt');
    expect(firestoreRules).toContain("&& request.resource.data.status in ['active', 'ended']");
    expect(firestoreRules).toContain("&& request.resource.data.expiresAt <= resource.data.createdAt + duration.value(24, 'h');");
  });

  it('adds sessions/{pin}/public/{docId} read-for-signed-in and write-for-teacher rule', () => {
    expect(firestoreRules).toMatch(
      /match \/public\/\{docId\}\s*\{\s*allow get:\s*if isSignedIn\(\);\s*allow write:\s*if isSessionTeacher\(pin\);\s*\}/,
    );
  });

  it('prevents non-teacher devices from spoofing teacher presence role', () => {
    expect(firestoreRules).toContain(
      "(request.resource.data.role in ['stage', 'student'] || (request.resource.data.role == 'teacher' && isSessionTeacher(pin)))",
    );
    expect(firestoreRules).not.toContain("request.resource.data.role in ['teacher', 'stage', 'student']");
  });

  it('allows hand_raise while locked and enforces mini_board image regex + 45KB cap vs 500-char cap', () => {
    expect(firestoreRules).toContain("(sessionDoc(pin).data.isLocked == false || actId == 'hand_raise')");
    expect(firestoreRules).toContain('&& actId.size() >= 1');
    expect(firestoreRules).toContain('&& actId.size() <= 64');
    expect(firestoreRules).toContain('&& request.resource.data.actId == actId');
    expect(firestoreRules).toContain('&& request.resource.data.isApproved == true');
    expect(firestoreRules).toContain('&& request.resource.data.resetNonce is int');
    expect(firestoreRules).toContain("actId == 'mini_board'");
    expect(firestoreRules).toContain('request.resource.data.answer.size() <= 45000');
    expect(firestoreRules).toContain(
      "request.resource.data.answer.matches('^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$')",
    );
    expect(firestoreRules).toContain("actId != 'mini_board' && request.resource.data.answer.size() <= 500");

    const miniBoardRe = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
    expect(miniBoardRe.test('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(miniBoardRe.test('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(miniBoardRe.test('data:image/webp;base64,UklGRg==')).toBe(true);
    expect(miniBoardRe.test('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(miniBoardRe.test('javascript:alert(1)')).toBe(false);
  });
});

describe('Phase 1C: supabase/schema.sql hardening', () => {
  it('defines session_responses_answer_check and idempotent migration block', () => {
    expect(supabaseSchema).toContain('constraint session_responses_answer_check check');
    expect(supabaseSchema).toContain("act_id = 'mini_board'");
    expect(supabaseSchema).toContain('char_length(answer) <= 45000');
    expect(supabaseSchema).toContain("answer ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$'");
    expect(supabaseSchema).toContain("act_id <> 'mini_board'");
    expect(supabaseSchema).toContain('char_length(answer) <= 500');
    expect(supabaseSchema).toContain("where conrelid = 'public.session_responses'::regclass");
    expect(supabaseSchema).toContain('drop constraint session_responses_answer_check');
    expect(supabaseSchema).toContain('add constraint session_responses_answer_check check');
  });

  it('adds private pin_lookup_rate_limits table with RLS enabled and no public policies', () => {
    expect(supabaseSchema).toMatch(
      /create table if not exists public\.pin_lookup_rate_limits\s*\(\s*uid uuid primary key,\s*window_start timestamptz not null default now\(\),\s*failed_attempts integer not null default 0\s*\)/,
    );
    expect(supabaseSchema).toContain('alter table public.pin_lookup_rate_limits enable row level security;');
    expect(supabaseSchema).not.toMatch(/create policy .* on public\.pin_lookup_rate_limits/i);
  });

  it('updates lookup_session_by_pin with 60s rolling rate limiting while preserving signature', () => {
    expect(supabaseSchema).toMatch(
      /create or replace function public\.lookup_session_by_pin\(p_pin text\)\s*returns table\s*\(\s*pin text,\s*cid text,\s*tid uuid,\s*title text,\s*status text,\s*is_locked boolean,\s*stage jsonb,\s*created_at timestamptz,\s*expires_at timestamptz\s*\)/,
    );
    expect(supabaseSchema).toContain("interval '60 seconds'");
    expect(supabaseSchema).toContain('v_failed >= 15');
    expect(supabaseSchema).toContain("raise exception 'RATE_LIMITED: กรุณารอสักครู่'");
    expect(supabaseSchema).toContain('failed_attempts = 0');
  });

  it('adds PDPA-safe get_attendance_summary RPC without exposing sids', () => {
    expect(supabaseSchema).toContain('create or replace function public.get_attendance_summary(p_pin text)');
    expect(supabaseSchema).toContain('returns jsonb');
    expect(supabaseSchema).toContain('security definer');
    expect(supabaseSchema).toContain('grant execute on function public.get_attendance_summary(text) to authenticated;');
    expect(supabaseSchema).toContain("'count', v_count");
    expect(supabaseSchema).toContain("'recentNicknames', v_recent");
    expect(supabaseSchema).toContain("'no', sub.no");
    expect(supabaseSchema).toContain("'nickname', sub.nickname");
    expect(supabaseSchema).toContain("'joinedAt'");
    expect(supabaseSchema).toContain('limit 8');
    expect(supabaseSchema).not.toMatch(/'sid'\s*,/);
  });

  it('allows hand_raise responses while session is locked if session is active and open', () => {
    const matches = supabaseSchema.match(
      /\(public\.is_session_unlocked\(pin\) or \(act_id = 'hand_raise' and public\.is_session_active_and_open\(pin\)\)\)/g,
    );
    // INSERT check, UPDATE using, UPDATE check, DELETE using => 4 occurrences
    expect(matches?.length).toBe(4);
  });
});

describe('Phase 1C: ControllerPage PIN generation & boot error hardening', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('generatePin uses crypto.getRandomValues with rejection sampling for uniform 4-digit PINs', () => {
    const range = 9000;
    const limit = Math.floor(0x1_0000_0000 / range) * range;
    let callCount = 0;

    vi.stubGlobal('crypto', {
      getRandomValues: (arr: Uint32Array) => {
        callCount += 1;
        // First draw falls in biased tail [limit, 0xffffffff]; second draw is accepted
        arr[0] = callCount === 1 ? limit : 42;
        return arr;
      },
    });

    const pin = generatePin();
    expect(callCount).toBe(2);
    expect(pin).toBe('1042');
    expect(pin).toMatch(/^\d{4}$/);
  });

  it('generatePin falls back cleanly to Math.random when crypto.getRandomValues is unavailable', () => {
    vi.stubGlobal('crypto', undefined);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const pin = generatePin();
    expect(pin).toBe('5500');
    expect(pin).toMatch(/^\d{4}$/);
  });

  it('distinguishes fatal boot errors from PIN collision errors', () => {
    // Collisions should retry
    expect(isNonCollisionBootError(new Error('PIN is already active for another teacher'))).toBe(false);
    expect(isNonCollisionBootError({ code: 'PIN_IN_USE', message: 'PIN_IN_USE' })).toBe(false);
    expect(
      isNonCollisionBootError({
        code: '23505',
        message: 'duplicate key value violates unique constraint "sessions_pkey"',
      }),
    ).toBe(false);
    expect(isNonCollisionBootError({ code: 'already-exists', message: 'Document already exists' })).toBe(false);

    // Fatal config/auth/network errors should break immediately
    expect(isNonCollisionBootError(new Error('Firebase ยังไม่ได้ตั้งค่าใน .env'))).toBe(true);
    expect(isNonCollisionBootError(new Error('LAN WebSocket not connected'))).toBe(true);
    expect(isNonCollisionBootError(new Error('Failed to fetch'))).toBe(true);
    expect(isNonCollisionBootError(new Error('Anonymous auth failed'))).toBe(true);
    expect(isNonCollisionBootError(new Error('Network offline'))).toBe(true);
  });

  it('wires bootError banner, retry state, skipNextBootForPinRef, and localStorage/endSession guards in ControllerPage', () => {
    expect(controllerSource).toContain('const [bootError, setBootError] = useState<string | null>(null);');
    expect(controllerSource).toContain('const [bootRetryTick, setBootRetryTick] = useState(0);');
    expect(controllerSource).toContain('const skipNextBootForPinRef = useRef<string | null>(null);');
    expect(controllerSource).toContain('if (skipNextBootForPinRef.current === pin)');
    expect(controllerSource).toContain('}, [sync, pin, bootRetryTick]);');
    expect(controllerSource).toContain('ลองเชื่อมต่อใหม่');
    expect(controllerSource).toContain('ตั้งค่า Sync / โหมดออฟไลน์');
    expect(controllerSource).toMatch(/try\s*\{\s*await sync\.endSession\(session\.pin\);/);
  });
});

import { sanitizeStageForPublic } from '../../lib/canvasHelpers';
import { ensureSupabaseAnonymousAuth, getSupabaseClient } from '../../lib/supabase';
import type {
  AttendanceDoc,
  PresenceDoc,
  PrivateTeacherDoc,
  PublicAttendanceSummary,
  ResponseDoc,
  SessionDoc,
  StageState,
  TrafficLightStats,
  TrafficLightVote,
  TrafficLightVoter,
} from '../../types';
import type {
  ControllerSyncClient,
  CreateSessionInput,
  StageSyncClient,
  StudentSyncClient,
  UnsubscribeFn,
} from './types';

interface SupabaseSessionRow {
  pin: string;
  cid: string;
  tid: string;
  title: string;
  status: 'active' | 'ended';
  is_locked: boolean;
  stage: StageState;
  created_at: string;
  expires_at: string;
}

interface SupabasePrivateRow {
  pin: string;
  tid: string;
  notes: string;
  answer_key: string;
  ai_summary: string;
  traffic_light_stats: TrafficLightStats;
  hand_queue: PrivateTeacherDoc['handQueue'];
  updated_at: string;
}

interface SupabaseAttendanceRow {
  pin: string;
  sid: string;
  no: string;
  nickname: string;
  status: 'present' | 'late';
  joined_at: string;
}

interface SupabasePresenceRow {
  pin: string;
  device_id: string;
  role: PresenceDoc['role'];
  last_seen: string;
}

interface SupabaseResponseRow {
  pin: string;
  act_id: string;
  sid: string;
  answer: string;
  reset_nonce: number;
  ts: string;
}

function toMs(iso: string | number | undefined): number {
  if (typeof iso === 'number') return iso;
  if (!iso) return Date.now();
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

function mapSessionRow(row: SupabaseSessionRow): SessionDoc {
  return {
    pin: row.pin,
    cid: row.cid ?? 'default-class',
    tid: row.tid,
    title: row.title,
    status: row.status === 'ended' ? 'ended' : 'active',
    isLocked: Boolean(row.is_locked),
    createdAt: toMs(row.created_at),
    expiresAt: toMs(row.expires_at),
    stage: row.stage,
  };
}

function mapPrivateRow(row: SupabasePrivateRow): PrivateTeacherDoc {
  const rawStats = row.traffic_light_stats as
    | (TrafficLightStats & { scores?: Record<string, number> })
    | undefined;
  return {
    tid: row.tid,
    notes: row.notes ?? '',
    answerKey: row.answer_key ?? '',
    aiSummary: row.ai_summary ?? '',
    trafficLightStats: rawStats ?? {
      green: 0,
      yellow: 0,
      red: 0,
      total: 0,
      resetNonce: 0,
    },
    handQueue: row.hand_queue ?? [],
    scores: rawStats?.scores ?? {},
    updatedAt: toMs(row.updated_at),
  };
}

function defaultStageState(nowMs = Date.now()): StageState {
  return {
    widget: 'welcome',
    payload: {
      kind: 'welcome',
      data: {
        title: 'ยินดีต้อนรับสู่ห้องเรียน',
        subtitle: 'สแกน QR Code หรือกรอกรหัส PIN 4 หลักเพื่อเช็กชื่อและร่วมกิจกรรม',
      },
    },
    isBlackout: false,
    blackoutMessage: 'วางปากกา มองครู',
    isRevealed: false,
    trafficResetNonce: 0,
    updatedAt: nowMs,
  };
}

function requireClient() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase ยังไม่ได้ตั้งค่าใน .env');
  }
  return client;
}

export function createSupabaseControllerSync(): ControllerSyncClient {
  return {
    mode: 'supabase',

    async getTeacherId(): Promise<string> {
      return ensureSupabaseAnonymousAuth();
    },

    async createOrResumeSession(input: CreateSessionInput): Promise<SessionDoc> {
      const tid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();

      const { data: existingData, error: existingErr } = await sb
        .from('sessions')
        .select('*')
        .eq('pin', input.pin)
        .maybeSingle<SupabaseSessionRow>();

      if (existingErr) {
        throw new Error('ไม่สามารถตรวจสอบข้อมูลห้องเรียนได้');
      }

      if (
        existingData &&
        existingData.tid === tid &&
        existingData.status === 'active' &&
        toMs(existingData.expires_at) > Date.now()
      ) {
        return mapSessionRow(existingData);
      }

      const now = Date.now();
      const expiresAtMs = now + (input.durationHours ?? 4) * 60 * 60 * 1000;
      const stage = defaultStageState(now);

      const { data: inserted, error } = await sb
        .from('sessions')
        .insert({
          pin: input.pin,
          cid: input.cid ?? 'default-class',
          tid,
          title: input.title,
          status: 'active',
          is_locked: false,
          stage,
          created_at: new Date(now).toISOString(),
          expires_at: new Date(expiresAtMs).toISOString(),
        })
        .select('*')
        .single<SupabaseSessionRow>();

      if (error || !inserted) {
        throw new Error(error?.message ?? 'ไม่สามารถสร้างห้องเรียนบน Supabase ได้');
      }

      const { error: privErr } = await sb.from('session_private').upsert(
        {
          pin: input.pin,
          tid,
          notes: '',
          answer_key: '',
          ai_summary: '',
          traffic_light_stats: { green: 0, yellow: 0, red: 0, total: 0, resetNonce: 0 },
          hand_queue: [],
          updated_at: new Date(now).toISOString(),
        },
        { onConflict: 'pin,tid' },
      );

      if (privErr) {
        throw new Error('ไม่สามารถสร้างพื้นที่ส่วนตัวของครูได้');
      }

      return mapSessionRow(inserted);
    },

    async getSession(pin: string): Promise<SessionDoc | null> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { data, error } = await sb
        .from('sessions')
        .select('*')
        .eq('pin', pin)
        .maybeSingle<SupabaseSessionRow>();
      if (error) return null;
      return data ? mapSessionRow(data) : null;
    },

    async updateStage(pin: string, stage: StageState): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb
        .from('sessions')
        .update({ stage: sanitizeStageForPublic(stage) })
        .eq('pin', pin);
      if (error) throw new Error('ไม่สามารถอัปเดตหน้าจอ Stage ได้');
    },

    async setBlackout(pin: string, isBlackout: boolean, blackoutMessage?: string): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { data, error: readErr } = await sb
        .from('sessions')
        .select('stage')
        .eq('pin', pin)
        .maybeSingle<{ stage: StageState }>();
      if (readErr || !data) throw new Error('ไม่พบข้อมูลห้องเรียน');
      const nextStage: StageState = {
        ...data.stage,
        isBlackout,
        blackoutMessage: blackoutMessage ?? data.stage.blackoutMessage ?? 'วางปากกา มองครู',
        updatedAt: Date.now(),
      };
      const { error } = await sb.from('sessions').update({ stage: nextStage }).eq('pin', pin);
      if (error) throw new Error('ไม่สามารถสลับสถานะ Blackout ได้');
    },

    async setReveal(pin: string, isRevealed: boolean, revealedAnswerPreview?: string): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { data, error: readErr } = await sb
        .from('sessions')
        .select('stage')
        .eq('pin', pin)
        .maybeSingle<{ stage: StageState }>();
      if (readErr || !data) throw new Error('ไม่พบข้อมูลห้องเรียน');
      let nextPayload = data.stage.payload;
      if (nextPayload.kind === 'prompt') {
        nextPayload = {
          kind: 'prompt',
          data: {
            title: nextPayload.data.title,
            question: nextPayload.data.question,
            ...(isRevealed && revealedAnswerPreview ? { answerPreview: revealedAnswerPreview } : {}),
          },
        };
      }
      const nextStage: StageState = {
        ...data.stage,
        isRevealed,
        payload: nextPayload,
        updatedAt: Date.now(),
      };
      const { error } = await sb.from('sessions').update({ stage: nextStage }).eq('pin', pin);
      if (error) throw new Error('ไม่สามารถสลับสถานะเฉลยได้');
    },

    async setLocked(pin: string, isLocked: boolean): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb.from('sessions').update({ is_locked: isLocked }).eq('pin', pin);
      if (error) throw new Error('ไม่สามารถล็อก/ปลดล็อกคำตอบได้');
    },

    async endSession(pin: string): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb.from('sessions').update({ status: 'ended' }).eq('pin', pin);
      if (error) throw new Error('ไม่สามารถปิดห้องเรียนได้');
    },

    async savePrivateData(pin, tid, patch): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const updates: Record<string, unknown> = {
        pin,
        tid,
        updated_at: new Date().toISOString(),
      };
      if (patch.notes !== undefined) updates.notes = patch.notes;
      if (patch.answerKey !== undefined) updates.answer_key = patch.answerKey;
      if (patch.aiSummary !== undefined) updates.ai_summary = patch.aiSummary;
      if (patch.scores !== undefined) {
        updates.traffic_light_stats = {
          green: 0,
          yellow: 0,
          red: 0,
          total: 0,
          resetNonce: 0,
          scores: patch.scores,
        };
      }

      const { error } = await sb.from('session_private').upsert(updates, { onConflict: 'pin,tid' });
      if (error) throw new Error('ไม่สามารถบันทึกข้อมูลส่วนตัวได้');
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const channelName = `ctrl-session-${pin}-${Math.random().toString(36).slice(2, 8)}`;

      const refresh = async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb
            .from('sessions')
            .select('*')
            .eq('pin', pin)
            .maybeSingle<SupabaseSessionRow>();
          if (error || !active) return;
          onChange(data ? mapSessionRow(data) : null);
        } catch {
          // Ignore transient auth/network errors on initial subscription
        }
      };

      void refresh();
      const channel = sb
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'sessions', filter: `pin=eq.${pin}` },
          (payload) => {
            if (!active) return;
            if (payload.eventType === 'DELETE') {
              onChange(null);
            } else if (payload.new) {
              onChange(mapSessionRow(payload.new as SupabaseSessionRow));
            }
          },
        )
        .subscribe();

      return () => {
        active = false;
        void sb.removeChannel(channel);
      };
    },

    subscribePrivateData(pin, tid, onChange): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      void (async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb
            .from('session_private')
            .select('*')
            .eq('pin', pin)
            .eq('tid', tid)
            .maybeSingle<SupabasePrivateRow>();
          if (error || !active) return;
          onChange(data ? mapPrivateRow(data) : null);
        } catch {
          // Ignore transient auth/network errors on initial subscription
        }
      })();
      return () => {
        active = false;
      };
    },

    subscribeAttendance(pin: string, onChange: (rows: AttendanceDoc[]) => void): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const channelName = `ctrl-att-${pin}-${Math.random().toString(36).slice(2, 8)}`;

      const refresh = async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb
            .from('session_attendance')
            .select('*')
            .eq('pin', pin)
            .order('joined_at', { ascending: true });
          if (error || !active || !data) return;
          onChange(
            (data as SupabaseAttendanceRow[]).map((r) => ({
              sid: r.sid,
              no: r.no,
              nickname: r.nickname,
              status: r.status,
              joinedAt: toMs(r.joined_at),
            })),
          );
        } catch {
          // Ignore transient auth/network errors
        }
      };

      void refresh();
      const channel = sb
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'session_attendance', filter: `pin=eq.${pin}` },
          () => {
            void refresh();
          },
        )
        .subscribe();

      return () => {
        active = false;
        void sb.removeChannel(channel);
      };
    },

    subscribePresence(pin: string, onChange: (rows: PresenceDoc[]) => void): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const channelName = `ctrl-pres-${pin}-${Math.random().toString(36).slice(2, 8)}`;

      const refresh = async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb.from('session_presence').select('*').eq('pin', pin);
          if (error || !active || !data) return;
          onChange(
            (data as SupabasePresenceRow[]).map((r) => ({
              deviceId: r.device_id,
              role: r.role,
              lastSeen: toMs(r.last_seen),
            })),
          );
        } catch {
          // Ignore transient auth/network errors
        }
      };

      void refresh();
      const channel = sb
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'session_presence', filter: `pin=eq.${pin}` },
          () => {
            void refresh();
          },
        )
        .subscribe();

      return () => {
        active = false;
        void sb.removeChannel(channel);
      };
    },

    subscribeTrafficLight(pin, resetNonce, onChange): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const channelName = `ctrl-traffic-${pin}-${Math.random().toString(36).slice(2, 8)}`;

      const refresh = async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb
            .from('session_responses')
            .select('*')
            .eq('pin', pin)
            .eq('act_id', 'traffic_light');
          if (error || !active || !data) return;
          let green = 0;
          let yellow = 0;
          let red = 0;
          const voters: TrafficLightVoter[] = [];
          (data as SupabaseResponseRow[]).forEach((row) => {
            if ((row.reset_nonce ?? 0) !== resetNonce) return;
            if (row.answer === 'green' || row.answer === 'yellow' || row.answer === 'red') {
              if (row.answer === 'green') green += 1;
              else if (row.answer === 'yellow') yellow += 1;
              else red += 1;
              voters.push({ sid: row.sid, vote: row.answer, ts: toMs(row.ts) });
            }
          });
          voters.sort((a, b) => b.ts - a.ts);
          onChange({ green, yellow, red, total: green + yellow + red, resetNonce, voters });
        } catch {
          // Ignore transient auth/network errors
        }
      };

      void refresh();
      const channel = sb
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'session_responses', filter: `pin=eq.${pin}` },
          () => {
            void refresh();
          },
        )
        .subscribe();

      return () => {
        active = false;
        void sb.removeChannel(channel);
      };
    },

    subscribeActivityResponses(pin: string, onChange: (rows: ResponseDoc[]) => void): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const channelName = `ctrl-acts-${pin}-${Math.random().toString(36).slice(2, 8)}`;

      const refresh = async () => {
        try {
          await ensureSupabaseAnonymousAuth();
          const { data, error } = await sb
            .from('session_responses')
            .select('*')
            .eq('pin', pin)
            .neq('act_id', 'traffic_light')
            .order('ts', { ascending: true });
          if (error || !active || !data) return;
          onChange(
            (data as SupabaseResponseRow[]).map((row) => ({
              sid: row.sid,
              actId: row.act_id,
              answer: row.answer,
              isApproved: true,
              resetNonce: row.reset_nonce ?? 0,
              ts: toMs(row.ts),
            })),
          );
        } catch {
          // Ignore transient network errors
        }
      };

      void refresh();
      const channel = sb
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'session_responses', filter: `pin=eq.${pin}` },
          () => {
            void refresh();
          },
        )
        .subscribe();

      return () => {
        active = false;
        void sb.removeChannel(channel);
      };
    },

    async clearActivityResponses(pin: string, actId: string, sid?: string): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      let q = sb.from('session_responses').delete().eq('pin', pin).eq('act_id', actId);
      if (sid) {
        q = q.eq('sid', sid);
      }
      const { error } = await q;
      if (error) throw new Error('ไม่สามารถล้างข้อมูลกิจกรรมได้');
    },

    async resetTrafficLight(pin: string, nextNonce: number): Promise<void> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { data, error: readErr } = await sb
        .from('sessions')
        .select('stage')
        .eq('pin', pin)
        .maybeSingle<{ stage: StageState }>();
      if (readErr) throw new Error('ไม่สามารถอ่านสถานะห้องเรียนได้');
      if (data) {
        const { error: updErr } = await sb
          .from('sessions')
          .update({
            stage: { ...data.stage, trafficResetNonce: nextNonce, updatedAt: Date.now() },
          })
          .eq('pin', pin);
        if (updErr) throw new Error('ไม่สามารถรีเซ็ต Traffic Light ได้');
      }
      const { error: delErr } = await sb
        .from('session_responses')
        .delete()
        .eq('pin', pin)
        .eq('act_id', 'traffic_light');
      if (delErr) throw new Error('ไม่สามารถล้างคำตอบเก่าได้');
    },

    async sendHeartbeat(pin: string, _deviceId: string): Promise<void> {
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb.from('session_presence').upsert(
        {
          pin,
          device_id: uid,
          role: 'teacher',
          last_seen: new Date().toISOString(),
        },
        { onConflict: 'pin,device_id' },
      );
      if (error) throw new Error('Heartbeat failed');
    },
  };
}

/**
 * Stage Display Client — STRICTLY READ-ONLY.
 * Uses `lookup_session_by_pin` RPC + Realtime `sessions` subscription.
 * Never queries `session_private` or `session_responses`.
 */
export function createSupabaseStageSync(): StageSyncClient {
  return {
    mode: 'supabase',

    async getSession(pin: string): Promise<SessionDoc | null> {
      await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { data } = await sb.rpc('lookup_session_by_pin', { p_pin: pin });
      const row = Array.isArray(data) ? (data[0] as SupabaseSessionRow | undefined) : undefined;
      return row ? mapSessionRow(row) : null;
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const channelName = `stage-session-${pin}-${Math.random().toString(36).slice(2, 8)}`;

      const boot = async () => {
        try {
          const uid = await ensureSupabaseAnonymousAuth();
          // Register Stage presence first so RLS allows realtime & direct select for this PIN
          const { error: presErr } = await sb.from('session_presence').upsert(
            {
              pin,
              device_id: uid,
              role: 'stage',
              last_seen: new Date().toISOString(),
            },
            { onConflict: 'pin,device_id' },
          );
          if (presErr) {
            if (active) onChange(null);
            return;
          }
          const { data, error: rpcErr } = await sb.rpc('lookup_session_by_pin', { p_pin: pin });
          if (rpcErr) {
            if (active) onChange(null);
            return;
          }
          const row = Array.isArray(data) ? (data[0] as SupabaseSessionRow | undefined) : undefined;
          if (active) onChange(row ? mapSessionRow(row) : null);
        } catch {
          if (active) onChange(null);
        }
      };

      void boot();
      const channel = sb
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'sessions', filter: `pin=eq.${pin}` },
          (payload) => {
            if (!active) return;
            if (payload.eventType === 'DELETE') {
              onChange(null);
            } else if (payload.new) {
              onChange(mapSessionRow(payload.new as SupabaseSessionRow));
            }
          },
        )
        .subscribe();

      return () => {
        active = false;
        void sb.removeChannel(channel);
      };
    },

    subscribeAttendanceSummary(
      _pin: string,
      onChange: (summary: PublicAttendanceSummary) => void,
    ): UnsubscribeFn {
      onChange({ count: 0, recentNicknames: [] });
      return () => {};
    },

    async sendStageHeartbeat(pin: string, _deviceId: string): Promise<void> {
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb.from('session_presence').upsert(
        {
          pin,
          device_id: uid,
          role: 'stage',
          last_seen: new Date().toISOString(),
        },
        { onConflict: 'pin,device_id' },
      );
      if (error) throw new Error('Stage heartbeat failed');
    },
  };
}

export function createSupabaseStudentSync(): StudentSyncClient {
  return {
    mode: 'supabase',

    async joinSession(
      pin: string,
      profile: { sid: string; no: string; nickname: string },
    ): Promise<{ session: SessionDoc; attendance: AttendanceDoc }> {
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();

      const { data: lookupData, error: lookupError } = await sb.rpc('lookup_session_by_pin', {
        p_pin: pin,
      });
      if (lookupError) {
        throw new Error('ไม่สามารถค้นหาห้องเรียนได้');
      }
      const row = Array.isArray(lookupData)
        ? (lookupData[0] as SupabaseSessionRow | undefined)
        : undefined;
      if (!row || row.status !== 'active' || toMs(row.expires_at) <= Date.now()) {
        throw new Error('ไม่พบรหัสห้องเรียนนี้ หรือครูจบคาบเรียนแล้ว');
      }

      const cleanNo = profile.no.trim().slice(0, 10);
      const cleanNick = profile.nickname.trim().slice(0, 40);
      if (!cleanNo || !cleanNick) {
        throw new Error('กรุณากรอกเลขที่และชื่อเล่นให้ครบถ้วน');
      }

      const nowIso = new Date().toISOString();
      const { error: attErr } = await sb.from('session_attendance').upsert(
        {
          pin,
          sid: uid,
          no: cleanNo,
          nickname: cleanNick,
          status: 'present',
          joined_at: nowIso,
        },
        { onConflict: 'pin,sid' },
      );

      if (attErr) {
        throw new Error('ไม่สามารถบันทึกการเช็กชื่อได้');
      }

      return {
        session: mapSessionRow(row),
        attendance: {
          sid: uid,
          no: cleanNo,
          nickname: cleanNick,
          status: 'present',
          joinedAt: Date.now(),
        },
      };
    },

    subscribeSession(pin: string, onChange: (session: SessionDoc | null) => void): UnsubscribeFn {
      const sb = requireClient();
      let active = true;
      const channelName = `student-session-${pin}-${Math.random().toString(36).slice(2, 8)}`;

      const refresh = async () => {
        try {
          const uid = await ensureSupabaseAnonymousAuth();
          const { error: presErr } = await sb.from('session_presence').upsert(
            {
              pin,
              device_id: uid,
              role: 'student',
              last_seen: new Date().toISOString(),
            },
            { onConflict: 'pin,device_id' },
          );
          if (presErr) return;
          const { data, error: rpcErr } = await sb.rpc('lookup_session_by_pin', { p_pin: pin });
          if (rpcErr) return;
          const row = Array.isArray(data) ? (data[0] as SupabaseSessionRow | undefined) : undefined;
          if (active) onChange(row ? mapSessionRow(row) : null);
        } catch {
          // Handled safely via reconnect heartbeat
        }
      };

      void refresh();
      const channel = sb
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'sessions', filter: `pin=eq.${pin}` },
          (payload) => {
            if (!active) return;
            if (payload.eventType === 'DELETE') {
              onChange(null);
            } else if (payload.new) {
              onChange(mapSessionRow(payload.new as SupabaseSessionRow));
            }
          },
        )
        .subscribe();

      return () => {
        active = false;
        void sb.removeChannel(channel);
      };
    },

    async submitTrafficLight(
      pin: string,
      _sid: string,
      vote: TrafficLightVote,
      resetNonce: number,
    ): Promise<void> {
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb.from('session_responses').upsert(
        {
          pin,
          act_id: 'traffic_light',
          sid: uid,
          answer: vote,
          is_approved: true,
          reset_nonce: resetNonce,
          ts: new Date().toISOString(),
        },
        { onConflict: 'pin,act_id,sid' },
      );

      if (error) {
        throw new Error('ไม่สามารถส่งสัญญาณได้ (ครูล็อกคำตอบหรือหมดเวลาแล้ว)');
      }
    },

    async submitActivityResponse(
      pin: string,
      actId: string,
      _sid: string,
      answer: string,
      resetNonce = 0,
    ): Promise<void> {
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb.from('session_responses').upsert(
        {
          pin,
          act_id: actId.slice(0, 64),
          sid: uid,
          answer: answer.slice(0, 500),
          is_approved: true,
          reset_nonce: resetNonce,
          ts: new Date().toISOString(),
        },
        { onConflict: 'pin,act_id,sid' },
      );
      if (error) {
        throw new Error('ไม่สามารถส่งคำตอบได้ (ครูล็อกคำตอบหรือหมดเวลาแล้ว)');
      }
    },

    async clearActivityResponse(pin: string, actId: string, _sid: string): Promise<void> {
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb
        .from('session_responses')
        .delete()
        .eq('pin', pin)
        .eq('act_id', actId)
        .eq('sid', uid);
      if (error) {
        throw new Error('ไม่สามารถยกเลิกสถานะได้');
      }
    },

    async sendStudentHeartbeat(pin: string, _sid: string): Promise<void> {
      const uid = await ensureSupabaseAnonymousAuth();
      const sb = requireClient();
      const { error } = await sb.from('session_presence').upsert(
        {
          pin,
          device_id: uid,
          role: 'student',
          last_seen: new Date().toISOString(),
        },
        { onConflict: 'pin,device_id' },
      );
      if (error) throw new Error('Student heartbeat failed');
    },
  };
}

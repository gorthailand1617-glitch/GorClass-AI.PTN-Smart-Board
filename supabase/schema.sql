-- GorClass AI / PTN Smart Board — Supabase Postgres + RLS + Realtime Schema (Blueprint v2.1)
-- Free Tier Compatible (Requires Supabase Anonymous Sign-Ins enabled in Authentication -> Providers)
-- Dev By Kru.gorthailand

create extension if not exists pgcrypto;

-- 1. Core Tables
create table if not exists public.teachers (
  tid uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  school text not null default '',
  settings jsonb not null default '{"defaultDurationHours": 4, "ttsEnabled": true}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.classes (
  cid uuid primary key default gen_random_uuid(),
  tid uuid not null references auth.users(id) on delete cascade,
  name text not null,
  roster jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.sessions (
  pin text primary key check (pin ~ '^\d{4}$'),
  cid text not null default 'default-class',
  tid uuid not null references auth.users(id) on delete cascade,
  title text not null,
  status text not null default 'active' check (status in ('active', 'ended')),
  is_locked boolean not null default false,
  stage jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- Strictly Private Teacher Layer (Speaker Notes, Answer Key, AI Summary, Traffic Stats, Hand Queue)
create table if not exists public.session_private (
  pin text not null references public.sessions(pin) on delete cascade,
  tid uuid not null references auth.users(id) on delete cascade,
  notes text not null default '',
  answer_key text not null default '',
  ai_summary text not null default '',
  traffic_light_stats jsonb not null default '{"green":0,"yellow":0,"red":0,"total":0,"resetNonce":0}'::jsonb,
  hand_queue jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (pin, tid)
);

-- Auto-Attendance (PDPA-safe: nickname & no. only; cascades on session delete)
create table if not exists public.session_attendance (
  pin text not null references public.sessions(pin) on delete cascade,
  sid uuid not null references auth.users(id) on delete cascade,
  no text not null check (char_length(no) between 1 and 10),
  nickname text not null check (char_length(nickname) between 1 and 40),
  status text not null default 'present' check (status in ('present', 'late')),
  joined_at timestamptz not null default now(),
  primary key (pin, sid)
);

-- Device Presence / Heartbeat
create table if not exists public.session_presence (
  pin text not null references public.sessions(pin) on delete cascade,
  device_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('teacher', 'stage', 'student')),
  last_seen timestamptz not null default now(),
  primary key (pin, device_id)
);

-- Student Responses (Traffic Light, Hand Raise, Mini Board & future activities)
create table if not exists public.session_responses (
  pin text not null references public.sessions(pin) on delete cascade,
  act_id text not null check (char_length(act_id) between 1 and 64),
  sid uuid not null references auth.users(id) on delete cascade,
  answer text not null,
  image_url text,
  is_approved boolean not null default true,
  reset_nonce integer not null default 0,
  ts timestamptz not null default now(),
  primary key (pin, act_id, sid),
  constraint session_responses_answer_check check (
    (
      act_id = 'mini_board'
      and char_length(answer) <= 45000
      and answer ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$'
    )
    or (
      act_id <> 'mini_board'
      and char_length(answer) <= 500
    )
  )
);

-- Idempotent constraint upgrade on existing deployments without dropping data
do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conrelid = 'public.session_responses'::regclass
      and conname = 'session_responses_answer_check'
  ) then
    alter table public.session_responses drop constraint session_responses_answer_check;
  end if;
  alter table public.session_responses
    add constraint session_responses_answer_check check (
      (
        act_id = 'mini_board'
        and char_length(answer) <= 45000
        and answer ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$'
      )
      or (
        act_id <> 'mini_board'
        and char_length(answer) <= 500
      )
    );
end $$;

-- Private PIN lookup rate-limit state (SECURITY DEFINER RPC only; no public RLS policies)
create table if not exists public.pin_lookup_rate_limits (
  uid uuid primary key,
  window_start timestamptz not null default now(),
  failed_attempts integer not null default 0
);

-- Classroom Events, Lessons, Activities (Blueprint v2.1)
create table if not exists public.session_events (
  eid uuid primary key default gen_random_uuid(),
  pin text not null references public.sessions(pin) on delete cascade,
  tid uuid not null references auth.users(id) on delete cascade,
  type text not null,
  sid text not null,
  points integer not null default 0,
  ts timestamptz not null default now()
);

create table if not exists public.lessons (
  lid uuid primary key default gen_random_uuid(),
  tid uuid not null references auth.users(id) on delete cascade,
  title text not null,
  blocks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.activities (
  aid uuid primary key default gen_random_uuid(),
  tid uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('poll','quiz','wordcloud','matching','ordering','sorting','gallery','oneminute')),
  is_locked boolean not null default false,
  is_diff_push boolean not null default false,
  questions jsonb not null default '[]'::jsonb,
  ai_generated boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_sessions_expires_at on public.sessions(expires_at);
create index if not exists idx_sessions_tid on public.sessions(tid);

-- 2. Enable Strict Row-Level Security (RLS) on ALL tables
alter table public.teachers enable row level security;
alter table public.classes enable row level security;
alter table public.sessions enable row level security;
alter table public.session_private enable row level security;
alter table public.session_attendance enable row level security;
alter table public.session_presence enable row level security;
alter table public.session_responses enable row level security;
alter table public.pin_lookup_rate_limits enable row level security;
alter table public.session_events enable row level security;
alter table public.lessons enable row level security;
alter table public.activities enable row level security;

-- Helper predicates (SECURITY DEFINER avoids recursive RLS reads)
create or replace function public.is_session_teacher(p_pin text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.sessions s
    where s.pin = p_pin and s.tid = auth.uid()
  );
$$;

create or replace function public.is_session_active_and_open(p_pin text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.sessions s
    where s.pin = p_pin and s.status = 'active' and s.expires_at > now()
  );
$$;

create or replace function public.is_session_unlocked(p_pin text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.sessions s
    where s.pin = p_pin and s.status = 'active' and s.expires_at > now() and s.is_locked = false
  );
$$;

-- Safe PIN lookup RPC (prevents listing/scraping all active classroom PINs + rate-limits brute force)
create or replace function public.lookup_session_by_pin(p_pin text)
returns table (
  pin text,
  cid text,
  tid uuid,
  title text,
  status text,
  is_locked boolean,
  stage jsonb,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_window_start timestamptz;
  v_failed integer;
  v_session record;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  insert into public.pin_lookup_rate_limits (uid, window_start, failed_attempts)
  values (v_uid, v_now, 0)
  on conflict (uid) do nothing;

  select r.window_start, r.failed_attempts
  into v_window_start, v_failed
  from public.pin_lookup_rate_limits r
  where r.uid = v_uid
  for update;

  if v_window_start + interval '60 seconds' <= v_now then
    v_window_start := v_now;
    v_failed := 0;
  end if;

  if v_failed >= 15 then
    raise exception 'RATE_LIMITED: กรุณารอสักครู่';
  end if;

  if p_pin is null or p_pin !~ '^\d{4}$' then
    update public.pin_lookup_rate_limits
    set window_start = v_window_start,
        failed_attempts = v_failed + 1
    where uid = v_uid;
    return;
  end if;

  select s.pin, s.cid, s.tid, s.title, s.status, s.is_locked, s.stage, s.created_at, s.expires_at
  into v_session
  from public.sessions s
  where s.pin = p_pin and s.status = 'active' and s.expires_at > v_now
  limit 1;

  if found then
    update public.pin_lookup_rate_limits
    set window_start = v_now,
        failed_attempts = 0
    where uid = v_uid;

    pin := v_session.pin;
    cid := v_session.cid;
    tid := v_session.tid;
    title := v_session.title;
    status := v_session.status;
    is_locked := v_session.is_locked;
    stage := v_session.stage;
    created_at := v_session.created_at;
    expires_at := v_session.expires_at;
    return next;
    return;
  end if;

  update public.pin_lookup_rate_limits
  set window_start = v_window_start,
      failed_attempts = v_failed + 1
  where uid = v_uid;
end;
$$;

revoke all on function public.lookup_session_by_pin(text) from public;
grant execute on function public.lookup_session_by_pin(text) to authenticated;

-- PDPA-safe Attendance Summary RPC for Stage / Participants (count + last 8 nicknames only, ZERO sids)
create or replace function public.get_attendance_summary(p_pin text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer := 0;
  v_recent jsonb := '[]'::jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_pin is null or p_pin !~ '^\d{4}$' then
    raise exception 'Invalid session PIN';
  end if;

  if not public.is_session_active_and_open(p_pin) then
    raise exception 'Session is inactive or expired';
  end if;

  if not (
    public.is_session_teacher(p_pin)
    or exists (
      select 1 from public.session_presence p
      where p.pin = p_pin and p.device_id = v_uid
    )
    or exists (
      select 1 from public.session_attendance a
      where a.pin = p_pin and a.sid = v_uid
    )
  ) then
    raise exception 'Access denied';
  end if;

  select count(*)::integer
  into v_count
  from public.session_attendance a
  where a.pin = p_pin;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'no', sub.no,
        'nickname', sub.nickname,
        'joinedAt', floor(extract(epoch from sub.joined_at) * 1000)::bigint
      )
      order by sub.joined_at desc
    ),
    '[]'::jsonb
  )
  into v_recent
  from (
    select a.no, a.nickname, a.joined_at
    from public.session_attendance a
    where a.pin = p_pin
    order by a.joined_at desc
    limit 8
  ) sub;

  return jsonb_build_object(
    'count', v_count,
    'recentNicknames', v_recent
  );
end;
$$;

revoke all on function public.get_attendance_summary(text) from public;
grant execute on function public.get_attendance_summary(text) to authenticated;

-- 3. RLS Policies
-- Teachers
drop policy if exists teachers_owner_all on public.teachers;
create policy teachers_owner_all on public.teachers
  for all to authenticated
  using (auth.uid() = tid)
  with check (auth.uid() = tid);

-- Classes, Lessons, Activities (Owner only + immutable tid)
drop policy if exists classes_owner_all on public.classes;
create policy classes_owner_all on public.classes
  for all to authenticated
  using (auth.uid() = tid)
  with check (auth.uid() = tid);

drop policy if exists lessons_owner_all on public.lessons;
create policy lessons_owner_all on public.lessons
  for all to authenticated
  using (auth.uid() = tid)
  with check (auth.uid() = tid);

drop policy if exists activities_owner_all on public.activities;
create policy activities_owner_all on public.activities
  for all to authenticated
  using (auth.uid() = tid)
  with check (auth.uid() = tid);

-- Sessions:
-- Select permitted only to Teacher owner OR paired Stage/Student already registered on that PIN
drop policy if exists sessions_select_scoped on public.sessions;
create policy sessions_select_scoped on public.sessions
  for select to authenticated
  using (
    auth.uid() = tid
    or exists (
      select 1 from public.session_attendance a
      where a.pin = sessions.pin and a.sid = auth.uid()
    )
    or exists (
      select 1 from public.session_presence p
      where p.pin = sessions.pin and p.device_id = auth.uid()
    )
  );

drop policy if exists sessions_insert_teacher on public.sessions;
create policy sessions_insert_teacher on public.sessions
  for insert to authenticated
  with check (
    auth.uid() = tid
    and expires_at > now()
    and expires_at <= now() + interval '24 hours'
  );

drop policy if exists sessions_update_teacher on public.sessions;
create policy sessions_update_teacher on public.sessions
  for update to authenticated
  using (auth.uid() = tid)
  with check (
    auth.uid() = tid
    and expires_at <= created_at + interval '24 hours'
  );

drop policy if exists sessions_delete_teacher on public.sessions;
create policy sessions_delete_teacher on public.sessions
  for delete to authenticated
  using (auth.uid() = tid);

-- Session Private (Strictly Teacher owner ONLY — Stage & Student 100% denied)
drop policy if exists session_private_teacher_only on public.session_private;
create policy session_private_teacher_only on public.session_private
  for all to authenticated
  using (auth.uid() = tid and public.is_session_teacher(pin))
  with check (auth.uid() = tid and public.is_session_teacher(pin));

-- Session Attendance
drop policy if exists attendance_select_scoped on public.session_attendance;
create policy attendance_select_scoped on public.session_attendance
  for select to authenticated
  using (public.is_session_teacher(pin) or auth.uid() = sid);

drop policy if exists attendance_insert_student on public.session_attendance;
create policy attendance_insert_student on public.session_attendance
  for insert to authenticated
  with check (auth.uid() = sid and public.is_session_active_and_open(pin));

drop policy if exists attendance_update_student on public.session_attendance;
create policy attendance_update_student on public.session_attendance
  for update to authenticated
  using (auth.uid() = sid and public.is_session_active_and_open(pin))
  with check (auth.uid() = sid and public.is_session_active_and_open(pin));

drop policy if exists attendance_delete_teacher on public.session_attendance;
create policy attendance_delete_teacher on public.session_attendance
  for delete to authenticated
  using (public.is_session_teacher(pin));

-- Session Presence
drop policy if exists presence_select_scoped on public.session_presence;
create policy presence_select_scoped on public.session_presence
  for select to authenticated
  using (public.is_session_teacher(pin) or auth.uid() = device_id);

drop policy if exists presence_insert_self on public.session_presence;
create policy presence_insert_self on public.session_presence
  for insert to authenticated
  with check (
    auth.uid() = device_id
    and public.is_session_active_and_open(pin)
    and (role <> 'teacher' or public.is_session_teacher(pin))
  );

drop policy if exists presence_update_self on public.session_presence;
create policy presence_update_self on public.session_presence
  for update to authenticated
  using (auth.uid() = device_id and public.is_session_active_and_open(pin))
  with check (
    auth.uid() = device_id
    and public.is_session_active_and_open(pin)
    and (role <> 'teacher' or public.is_session_teacher(pin))
  );

-- Session Responses (Enforces is_locked = false on INSERT, UPDATE, and Student DELETE, except hand_raise)
drop policy if exists responses_select_scoped on public.session_responses;
create policy responses_select_scoped on public.session_responses
  for select to authenticated
  using (public.is_session_teacher(pin) or auth.uid() = sid);

drop policy if exists responses_insert_student on public.session_responses;
create policy responses_insert_student on public.session_responses
  for insert to authenticated
  with check (
    auth.uid() = sid
    and (public.is_session_unlocked(pin) or (act_id = 'hand_raise' and public.is_session_active_and_open(pin)))
    and is_approved = true
  );

drop policy if exists responses_update_student on public.session_responses;
create policy responses_update_student on public.session_responses
  for update to authenticated
  using (
    auth.uid() = sid
    and (public.is_session_unlocked(pin) or (act_id = 'hand_raise' and public.is_session_active_and_open(pin)))
  )
  with check (
    auth.uid() = sid
    and (public.is_session_unlocked(pin) or (act_id = 'hand_raise' and public.is_session_active_and_open(pin)))
    and is_approved = true
  );

drop policy if exists responses_delete_scoped on public.session_responses;
create policy responses_delete_scoped on public.session_responses
  for delete to authenticated
  using (
    public.is_session_teacher(pin)
    or (
      auth.uid() = sid
      and (public.is_session_unlocked(pin) or (act_id = 'hand_raise' and public.is_session_active_and_open(pin)))
    )
  );

-- Session Events (Teacher owner only)
drop policy if exists events_teacher_only on public.session_events;
create policy events_teacher_only on public.session_events
  for all to authenticated
  using (auth.uid() = tid and public.is_session_teacher(pin))
  with check (auth.uid() = tid and public.is_session_teacher(pin));

-- 4. PDPA Auto-Cleanup Function (schedule via pg_cron or Edge Function)
create or replace function public.cleanup_expired_sessions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  delete from public.sessions where expires_at <= now();
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.cleanup_expired_sessions() from public;
grant execute on function public.cleanup_expired_sessions() to service_role;

-- Optional: Enable pg_cron in Supabase Dashboard and run every 30 mins:
-- select cron.schedule('gorclass-pdpa-cleanup', '*/30 * * * *', $$select public.cleanup_expired_sessions();$$);

-- 5. Enable Supabase Realtime on live classroom tables (NEVER include session_private)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sessions'
  ) then
    alter publication supabase_realtime add table public.sessions;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'session_attendance'
  ) then
    alter publication supabase_realtime add table public.session_attendance;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'session_presence'
  ) then
    alter publication supabase_realtime add table public.session_presence;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'session_responses'
  ) then
    alter publication supabase_realtime add table public.session_responses;
  end if;
end $$;

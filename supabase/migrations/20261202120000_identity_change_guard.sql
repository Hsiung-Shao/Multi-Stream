-- 綁定／解除登入方式要先過 2FA，以及 Supabase advisor lint 三項：
-- 1) 4 支權限函式搬到 private schema：不再能從 /rest/v1/rpc 直接呼叫。policy 以函式 OID 參照，會自動跟著搬。
-- 2) 一次性許可＋auth.identities 觸發器：GoTrue 的綁定與解除不檢查 AAL，
--    帳號有已驗證因子時，只放行本站在 aal2 下發的許可（5 分鐘內有效，用一次就作廢）。
-- 3) my_submissions：開了 2FA 但這次登入還沒通過時回 0 筆。
-- 4) 合併多重 permissive policy：寫法是把同表同動作的條件用 OR 合成一條，行為等價。
--    supabase/tests/policy_access_matrix.sql 會鎖住合併前後的存取結果。
-- 回滾：
--   drop trigger guard_identity_change on auth.identities;
--   drop function private.guard_identity_change();
--   drop function public.issue_identity_ticket(uuid, text, text);
--   drop table private.identity_change_tickets;
--   把 4 支函式 set schema public（auth_trust_level 的內文同時改回呼叫 is_admin()）；
--   policy 依 20261110070128_advisor_lint_fixes.sql 等原檔重建。

-- ───────── 1. 權限函式搬到 private ─────────
grant usage on schema private to anon, authenticated, service_role;

alter function public.is_admin() set schema private;
alter function public.has_verified_mfa() set schema private;
alter function public.auth_is_aal2() set schema private;
alter function public.auth_trust_level(uuid) set schema private;

-- 原本 search_path=public、呼叫沒寫 schema 的 is_admin()，搬家後會找不到，所以全部寫明 schema
create or replace function private.auth_trust_level(uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select trust_level from public.user_profiles
       where supabase_auth_id = uid
         and (uid = auth.uid() or private.is_admin())
       limit 1),
    'new'
  );
$$;

-- ───────── 2. 一次性許可＋觸發器 ─────────
create table private.identity_change_tickets (
    user_id    uuid not null references auth.users(id) on delete cascade,
    action     text not null check (action in ('link', 'unlink', 'delete_account')),
    provider   text not null,
    expires_at timestamptz not null,
    primary key (user_id, action, provider)
);
alter table private.identity_change_tickets enable row level security;
revoke all on private.identity_change_tickets from anon, authenticated;

-- 只給 service_role（Pages Function 確認過 2FA 後才呼叫）
create function public.issue_identity_ticket(p_user uuid, p_action text, p_provider text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into private.identity_change_tickets (user_id, action, provider, expires_at)
  values (p_user, p_action, p_provider, now() + interval '5 minutes')
  on conflict (user_id, action, provider) do update set expires_at = excluded.expires_at;
$$;
revoke all on function public.issue_identity_ticket(uuid, text, text) from public, anon, authenticated;
grant execute on function public.issue_identity_ticket(uuid, text, text) to service_role;

create function private.guard_identity_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_uid uuid;
    v_provider text;
    v_action text;
begin
    if tg_op = 'INSERT' then
        v_uid := new.user_id; v_provider := new.provider; v_action := 'link';
    else
        v_uid := old.user_id; v_provider := old.provider; v_action := 'unlink';
    end if;

    -- 沒開 2FA（含新註冊）：照舊
    if not exists (select 1 from auth.mfa_factors where user_id = v_uid and status = 'verified') then
        return case when tg_op = 'INSERT' then new else old end;
    end if;

    -- 刪帳號：cascade 時 users 那列已不在；或 Pages Function 已發刪帳號許可
    if tg_op = 'DELETE' and (
        not exists (select 1 from auth.users where id = v_uid)
        or exists (select 1 from private.identity_change_tickets
                    where user_id = v_uid and action = 'delete_account' and provider = '*' and expires_at > now())
    ) then
        return old;
    end if;

    delete from private.identity_change_tickets
     where user_id = v_uid and action = v_action and provider = v_provider and expires_at > now();
    if found then
        return case when tg_op = 'INSERT' then new else old end;
    end if;

    raise exception 'identity_change_requires_mfa' using errcode = '42501';
end;
$$;

create trigger guard_identity_change
    before insert or delete on auth.identities
    for each row execute function private.guard_identity_change();

-- ───────── 3. my_submissions：開了 2FA 要 aal2 ─────────
create or replace function public.my_submissions()
returns table (kind text, id uuid, created_at timestamptz, status text, title text)
language sql
stable
security definer
set search_path = ''
as $$
    select * from (
        select c.action, c.id, c.created_at, c.status,
               left(coalesce(c.payload->>'vtuber_name', c.payload->>'name', c.youtube_channel_id, ''), 80)
          from public.vtuber_contributions c where c.user_id = auth.uid()
        union all
        select 'report', r.id, r.created_at, r.status, left(coalesce(r.description, ''), 80)
          from public.vtuber_reports r where r.user_id = auth.uid()
        union all
        select 'song', s.id, s.created_at, s.status, left(coalesce(s.title, s.video_id, ''), 80)
          from public.song_submissions s where s.user_id = auth.uid()
        union all
        select 'feedback', f.id, f.created_at, f.status, left(coalesce(f.content, ''), 80)
          from public.feedbacks f where f.user_id = auth.uid()
    ) t (kind, id, created_at, status, title)
    where auth.uid() is not null
      and (not private.has_verified_mfa() or private.auth_is_aal2())
    order by created_at desc
    limit 50;
$$;

-- ───────── 4. 合併多重 permissive policy（同表同動作 OR 成一條） ─────────
-- 4a. 「管理員 ALL」＋「公開 SELECT」：管理員拆成寫入三條，SELECT 合成一條
drop policy if exists announcements_admin_write on public.announcements;
drop policy if exists announcements_public_select_active on public.announcements;
create policy announcements_select on public.announcements for select to anon, authenticated
  using (((status = 'published') and (starts_at <= now()) and ((ends_at is null) or (ends_at > now())))
         or ((select private.is_admin()) and (select private.auth_is_aal2())));
create policy announcements_admin_insert on public.announcements for insert to authenticated
  with check ((select private.is_admin()) and (select private.auth_is_aal2()));
create policy announcements_admin_update on public.announcements for update to authenticated
  using ((select private.is_admin()) and (select private.auth_is_aal2()))
  with check ((select private.is_admin()) and (select private.auth_is_aal2()));
create policy announcements_admin_delete on public.announcements for delete to authenticated
  using ((select private.is_admin()) and (select private.auth_is_aal2()));

drop policy if exists song_segments_admin_write on public.song_segments;
drop policy if exists song_segments_public_select_published on public.song_segments;
create policy song_segments_select on public.song_segments for select to anon, authenticated
  using ((exists (select 1 from public.song_videos v where v.id = song_segments.video_ref and v.status = 'published'))
         or ((select private.is_admin()) and (select private.auth_is_aal2())));
create policy song_segments_admin_insert on public.song_segments for insert to authenticated
  with check ((select private.is_admin()) and (select private.auth_is_aal2()));
create policy song_segments_admin_update on public.song_segments for update to authenticated
  using ((select private.is_admin()) and (select private.auth_is_aal2()))
  with check ((select private.is_admin()) and (select private.auth_is_aal2()));
create policy song_segments_admin_delete on public.song_segments for delete to authenticated
  using ((select private.is_admin()) and (select private.auth_is_aal2()));

drop policy if exists song_videos_admin_write on public.song_videos;
drop policy if exists song_videos_public_select_published on public.song_videos;
create policy song_videos_select on public.song_videos for select to anon, authenticated
  using ((status = 'published') or ((select private.is_admin()) and (select private.auth_is_aal2())));
create policy song_videos_admin_insert on public.song_videos for insert to authenticated
  with check ((select private.is_admin()) and (select private.auth_is_aal2()));
create policy song_videos_admin_update on public.song_videos for update to authenticated
  using ((select private.is_admin()) and (select private.auth_is_aal2()))
  with check ((select private.is_admin()) and (select private.auth_is_aal2()));
create policy song_videos_admin_delete on public.song_videos for delete to authenticated
  using ((select private.is_admin()) and (select private.auth_is_aal2()));

drop policy if exists vtuber_categories_admin_full on public.vtuber_categories;
drop policy if exists vtuber_categories_public_select_approved on public.vtuber_categories;
create policy vtuber_categories_select on public.vtuber_categories for select to anon, authenticated
  using ((status = 'approved') or ((select private.is_admin()) and (select private.auth_is_aal2())));
create policy vtuber_categories_admin_insert on public.vtuber_categories for insert to authenticated
  with check ((select private.is_admin()) and (select private.auth_is_aal2()));
create policy vtuber_categories_admin_update on public.vtuber_categories for update to authenticated
  using ((select private.is_admin()) and (select private.auth_is_aal2()))
  with check ((select private.is_admin()) and (select private.auth_is_aal2()));
create policy vtuber_categories_admin_delete on public.vtuber_categories for delete to authenticated
  using ((select private.is_admin()) and (select private.auth_is_aal2()));

-- 4b. vtuber_contributions UPDATE：兩條管理員 policy 合一（前一條 with check 為空＝沿用 using）
drop policy if exists "Admins can update contributions" on public.vtuber_contributions;
drop policy if exists vtuber_contributions_admin_update on public.vtuber_contributions;
create policy vtuber_contributions_admin_update on public.vtuber_contributions for update to authenticated
  using ((private.auth_trust_level((select auth.uid())) = any (array['admin', 'moderator'])) or (select private.is_admin()))
  with check ((private.auth_trust_level((select auth.uid())) = any (array['admin', 'moderator'])) or (select private.is_admin()));

-- 4c. vtuber_events：管理員 ALL 拆開；SELECT、UPDATE 各合成一條（restrictive 的 *_admin_requires_aal2 不動）
drop policy if exists "Admins can mutate events" on public.vtuber_events;
drop policy if exists "Anyone can read approved events" on public.vtuber_events;
drop policy if exists "Owners can update own events" on public.vtuber_events;
create policy vtuber_events_select on public.vtuber_events for select to public
  using ((status = 'approved') or (private.auth_trust_level((select auth.uid())) = any (array['admin', 'moderator'])));
create policy vtuber_events_admin_insert on public.vtuber_events for insert to authenticated
  with check (private.auth_trust_level((select auth.uid())) = any (array['admin', 'moderator']));
create policy vtuber_events_update on public.vtuber_events for update to authenticated
  using ((private.auth_trust_level((select auth.uid())) = any (array['admin', 'moderator'])) or ((select auth.uid()) = organizer_id))
  with check ((private.auth_trust_level((select auth.uid())) = any (array['admin', 'moderator'])) or ((select auth.uid()) = organizer_id));
create policy vtuber_events_admin_delete on public.vtuber_events for delete to authenticated
  using (private.auth_trust_level((select auth.uid())) = any (array['admin', 'moderator']));

-- 4d. vtuber_livestreams：SELECT 已是 true；寫入三動作把兩組管理員條件 OR 起來
drop policy if exists "Admins can mutate livestreams" on public.vtuber_livestreams;
drop policy if exists vtuber_livestreams_admin_insert on public.vtuber_livestreams;
drop policy if exists vtuber_livestreams_admin_update on public.vtuber_livestreams;
drop policy if exists vtuber_livestreams_admin_delete on public.vtuber_livestreams;
create policy vtuber_livestreams_admin_insert on public.vtuber_livestreams for insert to authenticated
  with check ((private.auth_trust_level((select auth.uid())) = any (array['admin', 'moderator'])) or (select private.is_admin()));
create policy vtuber_livestreams_admin_update on public.vtuber_livestreams for update to authenticated
  using ((private.auth_trust_level((select auth.uid())) = any (array['admin', 'moderator'])) or (select private.is_admin()))
  with check ((private.auth_trust_level((select auth.uid())) = any (array['admin', 'moderator'])) or (select private.is_admin()));
create policy vtuber_livestreams_admin_delete on public.vtuber_livestreams for delete to authenticated
  using ((private.auth_trust_level((select auth.uid())) = any (array['admin', 'moderator'])) or (select private.is_admin()));

-- 每日排程的週表免人工審核（openspec/changes/autopublish-schedule-posts）：
--   1. streams.platform_tbd：圖上看不出平台。platform 留佔位值（有 YouTube 頻道放 youtube，否則 twitch），不能拿來顯示。
--      不用 null（唯一鍵 (platform, external_id) 會失去防重複作用），也不加第三個平台值（所有「不是 twitch 就是 youtube」的地方都會顯示錯）。
--   2. schedule_post_batches：每一輪排程一列；schedule_community_posts 記屬於哪一輪、撤掉了哪些舊場次。
--   3. schedule_post_publish：一篇貼文的撤舊、寫新、記錄在同一個交易。
--   4. schedule_batch_revert：整輪復原（預設只預覽）。
--   5. schedule_merge_apply／schedule_merge_fp：同一台北日期剛好一場有時間的預告與一場真實場次、相差 3 小時內時併成一場。
--      真實場次要晚於發文；在預告時間之前就結束的不算（多半是臨時加開，原本那場還會開）。真實場次結束後預告直接過期，
--      否則它移出讀取窗後預告會重新出現。
--   6. schedule_snapshot_source／schedule_snapshot_check／schedule_group_embed 帶出 platform_tbd。
--   7. schedule_posts_health：排程停擺、來源停擺、抽查不一致、貼文量驟降。
-- 函式本體複製自（只改上面列的部分）：schedule_merge_apply ← 20261110064418、schedule_merge_fp ← 20261014001114、
--   schedule_snapshot_source ← 20261104151921、schedule_snapshot_check ← 20261104153709、schedule_group_embed ← 20261104071811。
--
-- 部署順序：本 migration → schedule-light／heavy／live 三支 Edge Function → 前端 → 排程腳本。
--   前端的個人週表頁 select 帶 platform_tbd，欄位不存在時 PostgREST 回 400，所以 migration 一定要先套。
--   舊版 Edge Function、前端與腳本在新 schema 上照常運作（欄位有預設值，欄式快照多一欄會被忽略）。
--
-- 回滾：排程腳本、前端、Edge Function 依序退回後：
--   重套上述五個檔案裡的舊函式本體（正式庫也存了一份在 backup.schedule_functions_autopublish_20261222；套用前的資料在同結構的 *_autopublish_20261222）；
--   drop function public.schedule_posts_health(); drop function public.schedule_batch_revert(uuid, boolean);
--   drop function public.schedule_post_publish(uuid, jsonb, jsonb, text[]);
--   update public.schedule_community_posts set status = 'not_schedule' where status = 'skipped';
--   alter table public.schedule_community_posts drop constraint schedule_community_posts_status_check,
--     add constraint schedule_community_posts_status_check check (status in ('skipped_keyword','parsed','not_schedule','pending_review','error')),
--     drop column batch_id, drop column canceled_ids, drop column rest_dates;
--   drop table public.schedule_post_batches;
--   alter table public.streams drop constraint streams_platform_tbd_source_check, drop column platform_tbd;
--   update public.cron_shard_state set last_run_stats = last_run_stats - 'fingerprint' where job_name in ('snapshot', 'merge');

set local lock_timeout = '5s';

-- ===== 1. streams.platform_tbd =====
alter table public.streams add column if not exists platform_tbd boolean not null default false;
alter table public.streams drop constraint if exists streams_platform_tbd_source_check;
alter table public.streams add constraint streams_platform_tbd_source_check
    check (not platform_tbd or source in ('community_post', 'user_submission'));
comment on column public.streams.platform_tbd is
  '平台未定（只有 community_post／user_submission）：週表圖看不出平台；platform 是佔位值，不能拿來顯示。';

-- ===== 2. 批次 =====
create table if not exists public.schedule_post_batches (
    id          uuid primary key default gen_random_uuid(),
    started_at  timestamptz not null default now(),
    finished_at timestamptz,
    reverted_at timestamptz,
    sources     jsonb not null default '{}'::jsonb,
    stats       jsonb not null default '{}'::jsonb
);
comment on table public.schedule_post_batches is
  '每日排程讀週表圖的每一輪。sources：{youtube|x: {total, ok, finished_at}}（ok＝48 小時內掃過的數量）；stats：apply 統計，audit_days／audit_mismatch 是抽查重讀的開台日數與不一致數。僅 service_role。';
create index if not exists schedule_post_batches_finished_idx on public.schedule_post_batches (finished_at desc);
alter table public.schedule_post_batches enable row level security;
revoke all on table public.schedule_post_batches from anon, authenticated;
grant select, insert, update, delete on table public.schedule_post_batches to service_role;

alter table public.schedule_community_posts
    add column if not exists batch_id uuid references public.schedule_post_batches(id) on delete set null,
    add column if not exists canceled_ids uuid[] not null default '{}',
    add column if not exists rest_dates date[] not null default '{}';
comment on column public.schedule_community_posts.rest_dates is '這篇週表標成休息的台北日期。休息不會在 streams 留下列，較舊的週表與整輪復原靠它知道那天已經改成不開台';
create index if not exists schedule_community_posts_batch_idx on public.schedule_community_posts (batch_id) where batch_id is not null;
alter table public.schedule_community_posts drop constraint if exists schedule_community_posts_status_check;
alter table public.schedule_community_posts add constraint schedule_community_posts_status_check
    check (status in ('skipped_keyword', 'parsed', 'not_schedule', 'pending_review', 'error', 'skipped'));

-- ===== 3. 一篇貼文一個交易 =====
-- p_post：schedule_community_posts 的欄位；p_rows：要寫的場次；p_cancel：要撤掉的舊場次 external_id（由腳本的 supersede 決定）。
create or replace function public.schedule_post_publish(p_vtuber_id uuid, p_post jsonb, p_rows jsonb, p_cancel text[])
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_canceled uuid[];
    v_written int;
begin
    if exists (
        select 1 from jsonb_to_recordset(p_rows) r(channel_id uuid)
        left join public.vtuber_channels c on c.id = r.channel_id
        where c.vtuber_id is distinct from p_vtuber_id
    ) then
        raise exception 'channel_mismatch' using errcode = '22023';
    end if;

    with done as (
        update public.streams
           set status = 'canceled', fetched_at = now()
         where vtuber_id = p_vtuber_id
           and source = 'community_post'
           and status = 'scheduled'
           and external_id = any (p_cancel)
        returning id
    )
    select coalesce(array_agg(id), '{}') into v_canceled from done;

    insert into public.streams as s (
        vtuber_id, channel_id, platform, external_id, source, status, scheduled_start,
        title, time_tbd, platform_tbd, announced_at, is_schedule_frame, fetched_at)
    select p_vtuber_id, r.channel_id, r.platform, r.external_id, 'community_post', 'scheduled', r.scheduled_start,
           r.title, r.time_tbd, r.platform_tbd, r.announced_at, false, now()
      from jsonb_to_recordset(p_rows) r(channel_id uuid, platform text, external_id text, scheduled_start timestamptz,
                                        title text, time_tbd boolean, platform_tbd boolean, announced_at timestamptz)
    on conflict (platform, external_id) do update
       set status = 'scheduled', scheduled_start = excluded.scheduled_start, title = excluded.title,
           time_tbd = excluded.time_tbd, platform_tbd = excluded.platform_tbd, announced_at = excluded.announced_at,
           merged_with = null, fetched_at = now()
     where s.source = 'community_post' and s.status in ('scheduled', 'canceled');
    get diagnostics v_written = row_count;

    insert into public.schedule_community_posts as p (
        post_id, channel_id, published_at, text_excerpt, image_url, status, confidence, parsed, entries_written, model, error, batch_id, canceled_ids, rest_dates)
    select n.post_id, n.channel_id, n.published_at, n.text_excerpt, n.image_url, n.status, n.confidence, n.parsed, v_written, n.model, n.error, n.batch_id, v_canceled, coalesce(n.rest_dates, '{}')
      from jsonb_populate_record(null::public.schedule_community_posts, p_post) n
    on conflict (post_id) do update
       set status = excluded.status, confidence = excluded.confidence, parsed = excluded.parsed, entries_written = excluded.entries_written,
           model = excluded.model, error = excluded.error, batch_id = excluded.batch_id, canceled_ids = excluded.canceled_ids,
           rest_dates = excluded.rest_dates;

    return json_build_object('written', v_written, 'canceled', cardinality(v_canceled));
end;
$$;
revoke all on function public.schedule_post_publish(uuid, jsonb, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.schedule_post_publish(uuid, jsonb, jsonb, text[]) to service_role;

-- ===== 4. 整輪復原 =====
-- 只動還沒開台的：這一輪寫入的改 hidden；它撤掉的還原成 scheduled，但已過期、那天已有別的社群場次、或較新的一輪動過那天就不還原。
create or replace function public.schedule_batch_revert(p_batch uuid, p_dry_run boolean default true)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_hide uuid[];
    v_restore uuid[];
begin
    if not exists (select 1 from public.schedule_post_batches b where b.id = p_batch) then
        raise exception 'batch_not_found' using errcode = 'P0002';
    end if;

    select coalesce(array_agg(s.id), '{}') into v_hide
      from public.schedule_community_posts p
      join public.vtuber_channels c on c.id = p.channel_id
      join public.streams s on s.vtuber_id = c.vtuber_id
     where p.batch_id = p_batch
       and s.source = 'community_post'
       and s.status = 'scheduled'
       and substring(s.external_id from '^post:(.+):\d+$') = p.post_id;

    -- 還原對象：這一輪撤掉的；其中有本輪或已復原的輪次自己寫的，就改看那一篇又撤掉了誰，一路往前找
    with recursive undone as (
        select b.id from public.schedule_post_batches b where b.id = p_batch or b.reverted_at is not null
    ), chain(id) as (
        select unnest(p.canceled_ids) from public.schedule_community_posts p where p.batch_id = p_batch
        union
        select unnest(q.canceled_ids)
          from chain c
          join public.streams s on s.id = c.id
          join public.schedule_community_posts q on q.post_id = substring(s.external_id from '^post:(.+):\d+$')
         where q.batch_id in (select u.id from undone u)
    ), ranked as (
        select s.id, s.vtuber_id, s.day,
               -- 同一天有好幾篇舊週表的場次時，只還原最新的那一篇
               dense_rank() over (partition by s.vtuber_id, s.day order by q.published_at desc nulls last, s.key) as nth
          from (select x.*, (x.scheduled_start at time zone 'Asia/Taipei')::date as day,
                       substring(x.external_id from '^post:(.+):\d+$') as key
                  from public.streams x where x.id in (select c.id from chain c)) s
          left join public.schedule_community_posts q on q.post_id = s.key
         where s.status = 'canceled'
           and (q.batch_id is null or q.batch_id not in (select u.id from undone u))
           and case when s.time_tbd then s.scheduled_start + interval '24 hours' > now()
                    else s.scheduled_start >= now() - interval '3 hours' end
    )
    select coalesce(array_agg(r.id), '{}') into v_restore
      from ranked r
     where r.nth = 1
       and not exists (
           select 1 from public.streams o
            where o.vtuber_id = r.vtuber_id
              and o.source = 'community_post'
              and o.status = 'scheduled'
              and not (o.id = any (v_hide))
              and (o.scheduled_start at time zone 'Asia/Taipei')::date = r.day)
       -- 較新的一輪動過那一天（標成休息，或撤掉那天的場次）就維持它的結果
       and not exists (
           select 1
             from public.schedule_post_batches b
             join public.schedule_community_posts q on q.batch_id = b.id
             join public.vtuber_channels c on c.id = q.channel_id
            where c.vtuber_id = r.vtuber_id
              and b.reverted_at is null
              and b.started_at > (select t.started_at from public.schedule_post_batches t where t.id = p_batch)
              and (r.day = any (q.rest_dates)
                   or exists (select 1 from public.streams o
                               where o.id = any (q.canceled_ids)
                                 and (o.scheduled_start at time zone 'Asia/Taipei')::date = r.day)));

    if not p_dry_run then
        update public.streams set status = 'hidden', fetched_at = now() where id = any (v_hide);
        update public.streams set status = 'scheduled', merged_with = null, fetched_at = now() where id = any (v_restore);
        update public.schedule_post_batches set reverted_at = now() where id = p_batch;
    end if;

    return json_build_object(
        'dry_run', p_dry_run,
        'hidden', (select coalesce(json_agg(json_build_object('external_id', s.external_id, 'start', s.scheduled_start, 'title', s.title) order by s.scheduled_start), '[]'::json)
                     from public.streams s where s.id = any (v_hide)),
        'restored', (select coalesce(json_agg(json_build_object('external_id', s.external_id, 'start', s.scheduled_start, 'title', s.title) order by s.scheduled_start), '[]'::json)
                       from public.streams s where s.id = any (v_restore)));
end;
$$;
revoke all on function public.schedule_batch_revert(uuid, boolean) from public, anon, authenticated;
grant execute on function public.schedule_batch_revert(uuid, boolean) to service_role;

-- ===== 5. 合併：一對一、3 小時內的改時間預告 =====
create or replace function public.schedule_merge_apply(p_ended_since timestamptz, p_since timestamptz, p_dry_run boolean default false)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
    s record;
    v_vtuber uuid := null;
    -- 目前這位實況主的主場次（平行陣列）
    p_id uuid[]; p_rnk int[]; p_st timestamptz[]; p_platform text[]; p_source text[]; p_day date[]; p_end timestamptz[];
    v_best uuid; v_best_gap double precision; v_gap double precision; v_since timestamptz; v_wide uuid; v_wide_n int;
    i int;
    v_changed int := 0;
    v_expired int := 0;
    v_changes json;
    v_expire json;
begin
    drop table if exists pg_temp._merge_in;
    drop table if exists pg_temp._merge_out;

    create temp table _merge_in on commit drop as
    with raw as (
        select x.id, x.vtuber_id, x.platform, x.source, x.status, x.is_schedule_frame, x.merged_with,
               coalesce(x.time_tbd, false) as time_tbd, x.announced_at, x.created_at, x.external_id,
               coalesce(x.actual_start, x.scheduled_start) as st, x.actual_end
        from public.streams x
        where (x.status in ('scheduled', 'live') and not x.is_schedule_frame)
           or (x.status = 'ended' and x.actual_end >= p_ended_since)
           or (x.status = 'expired' and x.source in ('community_post', 'user_submission')
               and not coalesce(x.time_tbd, false) and x.scheduled_start >= p_since)
    )
    select r.*,
           (r.st at time zone 'Asia/Taipei')::date as day,
           substring(r.external_id from '^((?:post|sub):.+):\d+$') as srckey,
           (r.time_tbd and r.source in ('community_post', 'user_submission')) as tbd,
           case r.status when 'live' then 0 when 'ended' then 1 when 'scheduled' then 2 else 9 end * 10
             + case when r.source in ('community_post', 'user_submission') then 4
                    when r.platform = 'youtube' then 0
                    when r.source = 'twitch_live' then 1
                    when r.source = 'twitch_schedule' then 2
                    else 3 end as rnk
    from raw r;

    create temp table _merge_out (id uuid primary key, want uuid) on commit drop;

    for s in
        select m.*,
               (m.tbd and m.srckey is not null and exists (
                   select 1 from pg_temp._merge_in t
                   where t.srckey = m.srckey and not t.time_tbd and t.st is not null and t.day = m.day)) as blocked
        from pg_temp._merge_in m
        where m.status in ('live', 'ended', 'scheduled') and not m.is_schedule_frame and m.st is not null
        order by m.vtuber_id, m.rnk, m.st, m.id
    loop
        if v_vtuber is distinct from s.vtuber_id then
            v_vtuber := s.vtuber_id;
            p_id := '{}'; p_rnk := '{}'; p_st := '{}'; p_platform := '{}'; p_source := '{}'; p_day := '{}'; p_end := '{}';
        end if;

        if s.status = 'ended' then
            p_id := p_id || s.id; p_rnk := p_rnk || s.rnk; p_st := p_st || s.st;
            p_platform := p_platform || s.platform; p_source := p_source || s.source; p_day := p_day || s.day; p_end := p_end || s.actual_end;
            continue;
        end if;

        if s.blocked then
            insert into pg_temp._merge_out values (s.id, null);
            continue;
        end if;

        v_best := null;
        v_best_gap := 'Infinity';
        v_wide := null;
        v_wide_n := 0;
        v_since := coalesce(s.announced_at, s.created_at);
        for i in 1 .. coalesce(array_length(p_id, 1), 0) loop
            if p_rnk[i] >= s.rnk then continue; end if;
            -- canMerge
            if s.source in ('community_post', 'user_submission') then
                if p_source[i] in ('community_post', 'user_submission') then continue; end if;
            elsif p_source[i] in ('community_post', 'user_submission') then
                continue;
            elsif p_platform[i] = s.platform
                  and not (p_source[i] = 'twitch_live' and s.source = 'twitch_schedule') then
                continue;
            end if;
            -- 時間未定列只由發文後才開始的場次兌現
            if s.tbd and v_since is not null and p_st[i] < v_since then continue; end if;
            v_gap := abs(extract(epoch from p_st[i] - s.st));
            if s.tbd then
                if p_day[i] <> s.day then continue; end if;
            elsif v_gap > 1800 then
                -- 改過時間的預告（一對一、3 小時內，見檔頭）：先記候選，沒有 30 分鐘內的主場次才用
                -- Twitch 固定排程只是每週重複的時段，不算真實場次
                if s.source in ('community_post', 'user_submission') and p_source[i] <> 'twitch_schedule' and v_gap <= 10800 and p_day[i] = s.day
                   and p_st[i] >= v_since and coalesce(p_end[i] > s.st, true) then
                    v_wide := p_id[i];
                    v_wide_n := v_wide_n + 1;
                end if;
                continue;
            end if;
            if v_gap < v_best_gap then
                v_best := p_id[i];
                v_best_gap := v_gap;
            end if;
        end loop;

        -- 當天的場次數直接查 streams：讀取窗外（結束超過 3 小時）的真實場次也要算，否則傍晚過後一對多會突然變成一對一
        if v_best is null and v_wide_n = 1 and (
            select count(*) filter (where d.source not in ('community_post', 'user_submission', 'twitch_schedule') and d.merged_with is null) = 1
               and count(*) filter (where d.source in ('community_post', 'user_submission')) = 1
              from public.streams d
             where d.vtuber_id = s.vtuber_id
               and not d.is_schedule_frame
               and not d.time_tbd
               and (d.status in ('scheduled', 'live', 'ended')
                    or (d.status = 'expired' and d.source in ('community_post', 'user_submission')))
               and (coalesce(d.actual_start, d.scheduled_start) at time zone 'Asia/Taipei')::date = s.day
        ) then
            v_best := v_wide;
        end if;

        insert into pg_temp._merge_out values (s.id, v_best);
        if v_best is null then
            p_id := p_id || s.id; p_rnk := p_rnk || s.rnk; p_st := p_st || s.st;
            p_platform := p_platform || s.platform; p_source := p_source || s.source; p_day := p_day || s.day; p_end := p_end || s.actual_end;
        end if;
    end loop;

    select coalesce(json_agg(json_build_object('id', o.id, 'merged_with', o.want) order by o.id), '[]'::json)
      into v_changes
      from pg_temp._merge_out o join pg_temp._merge_in m on m.id = o.id
     where m.merged_with is distinct from o.want;

    select coalesce(json_agg(o.id order by o.id), '[]'::json)
      into v_expire
      from pg_temp._merge_out o
      join pg_temp._merge_in m on m.id = o.id
      join pg_temp._merge_in p on p.id = o.want
     where m.status = 'scheduled' and p.status = 'ended'
       and (m.tbd or (m.source in ('community_post', 'user_submission') and abs(extract(epoch from p.st - m.st)) > 1800));

    if not p_dry_run then
        update public.streams st
           set merged_with = o.want
          from pg_temp._merge_out o join pg_temp._merge_in m on m.id = o.id
         where st.id = o.id and m.merged_with is distinct from o.want;
        get diagnostics v_changed = row_count;

        update public.streams st
           set status = 'expired', fetched_at = now()
         where st.status = 'scheduled'
           and st.id in (select (x #>> '{}')::uuid from json_array_elements(v_expire) x);
        get diagnostics v_expired = row_count;
    else
        v_changed := json_array_length(v_changes);
        v_expired := json_array_length(v_expire);
    end if;

    -- 列清單只在 dry-run 回傳（上線前對照用）；正式執行只回筆數，省出口流量
    if p_dry_run then
        return json_build_object('changed', v_changed, 'expired', v_expired, 'changes', v_changes, 'expire', v_expire);
    end if;
    return json_build_object('changed', v_changed, 'expired', v_expired);
end;
$$;

revoke all on function public.schedule_merge_apply(timestamptz, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.schedule_merge_apply(timestamptz, timestamptz, boolean) to service_role;

create or replace function public.schedule_merge_fp(p_ended_since timestamptz)
returns text
language sql
stable
security definer
set search_path = ''
as $$
    with act as (
        select s.id, s.vtuber_id, s.platform, s.source, s.status, s.scheduled_start, s.actual_start, s.merged_with, s.time_tbd, s.announced_at, s.created_at, s.external_id
        from public.streams s
        where s.status in ('scheduled', 'live')
          and not s.is_schedule_frame
          and coalesce(s.actual_start, s.scheduled_start) is not null
    ), ended as (
        select s.id, s.vtuber_id, s.platform, s.source, s.status, s.scheduled_start, s.actual_start, null::uuid as merged_with, s.time_tbd, s.announced_at, s.created_at, s.external_id
        from public.streams s
        where s.status = 'ended'
          and s.actual_end >= p_ended_since
          and not s.is_schedule_frame
          and exists (
              -- 只有和同一實況主的 scheduled／live 開始時間相差在合併窗（30 分鐘，多留 1 秒避免毫秒捨入）內，ended 才可能被選為主場次；
              -- 社群週表／投稿：同一台北日期、時間未定或相差 3 小時內就可能被選
              select 1 from act a
              where a.vtuber_id = s.vtuber_id
                and (
                    abs(extract(epoch from coalesce(a.actual_start, a.scheduled_start) - coalesce(s.actual_start, s.scheduled_start))) <= 1801
                    or (a.source in ('community_post', 'user_submission')
                        and (a.time_tbd or abs(extract(epoch from coalesce(a.actual_start, a.scheduled_start) - coalesce(s.actual_start, s.scheduled_start))) <= 10801)
                        and (coalesce(a.actual_start, a.scheduled_start) at time zone 'Asia/Taipei')::date
                            = (coalesce(s.actual_start, s.scheduled_start) at time zone 'Asia/Taipei')::date)
                )
          )
    ), allr as (
        select * from act union all select * from ended
    )
    select md5(coalesce(json_agg(json_build_array(
               a.id, a.vtuber_id, a.platform, a.source, a.status, a.scheduled_start, a.actual_start, a.merged_with, a.time_tbd,
               a.announced_at, a.created_at, a.external_id)
               order by a.id)::text, ''))
    from allr a;
$$;

-- ===== 6. 快照與團體嵌入帶出 platform_tbd =====
create or replace function public.schedule_snapshot_source(p_since timestamptz)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_scols constant text := '["id","vtuber_id","platform","external_id","source","status","scheduled_start","actual_start","actual_end","title","category","is_schedule_frame","fetched_at","merged_with","time_tbd","vod_id","vod_status","platform_tbd"]';
    v_active text;
    v_ended text;
    v_vtubers text;
    v_groups text;
    v_links text;
begin
    with src as (
        select case when s.status = 'ended' then 2 else 1 end as k, s.*
        from public.streams s
        where (s.status in ('scheduled', 'live') and s.is_schedule_frame = false)
           or (s.status = 'ended' and s.actual_end >= p_since)
    ), cells as (
        select r.k, r.id, r.vtuber_id,
               '[' || public.schedule_jcell(r.id) || ',' || public.schedule_jcell(r.vtuber_id) || ',' ||
               public.schedule_jcell(r.platform) || ',' || public.schedule_jcell(r.external_id) || ',' ||
               public.schedule_jcell(r.source) || ',' || public.schedule_jcell(r.status) || ',' ||
               public.schedule_jcell(r.scheduled_start) || ',' || public.schedule_jcell(r.actual_start) || ',' ||
               public.schedule_jcell(r.actual_end) || ',' || public.schedule_jcell(r.title) || ',' ||
               public.schedule_jcell(r.category) || ',' || public.schedule_jcell(r.is_schedule_frame) || ',' ||
               public.schedule_jcell(case when r.status = 'live' then r.fetched_at end) || ',' ||
               public.schedule_jcell(r.merged_with) || ',' ||
               public.schedule_jcell(case when r.time_tbd then true end) || ',' ||
               public.schedule_jcell(case when r.status = 'ended' and r.vod_status = 'ok' then r.vod_id end) || ',' ||
               public.schedule_jcell(case when r.status = 'ended' and r.vod_status <> 'unknown' then r.vod_status end) || ',' ||
               public.schedule_jcell(case when r.platform_tbd then true end) || ']' as cell
        from src r
    ), used as (
        select distinct vtuber_id from src
    )
    select (select string_agg(c.cell, ',' order by c.id) from cells c where c.k = 1),
           (select string_agg(c.cell, ',' order by c.id) from cells c where c.k = 2),
           (select string_agg('[' || public.schedule_jcell(v.id) || ',' || public.schedule_jcell(v.name) || ',' ||
                              public.schedule_jcell(v.img_url) || ',' || public.schedule_jcell(v.nationality) || ',' ||
                              public.schedule_jcell(v.group_id) || ',' || public.schedule_jcell(v.youtube_channel_id) || ',' ||
                              public.schedule_jcell(v.twitch_channel_id) || ',' || public.schedule_jcell(v.slug) || ']', ',' order by v.id)
              from public.vtubers v where v.id in (select u.vtuber_id from used u)),
           (select string_agg('[' || public.schedule_jcell(l.vtuber_id) || ',' || public.schedule_jcell(l.group_id) || ',' ||
                              public.schedule_jcell(l.since) || ',' || public.schedule_jcell(l.until) || ']', ',' order by l.vtuber_id, l.group_id)
              from public.vtuber_group_links l
              where l.role = 'collaborator' and l.vtuber_id in (select u.vtuber_id from used u))
    into v_active, v_ended, v_vtubers, v_links;

    select string_agg('[' || public.schedule_jcell(g.id) || ',' || public.schedule_jcell(g.name) || ',' ||
                      public.schedule_jcell(g.kind) || ',' || public.schedule_jcell(g.parent_id) || ']', ',' order by g.id)
    into v_groups
    from public.vtuber_groups g;

    return ('{"active":{"cols":' || v_scols || ',"rows":[' || coalesce(v_active, '') || ']}' ||
            ',"ended":{"cols":' || v_scols || ',"rows":[' || coalesce(v_ended, '') || ']}' ||
            ',"vtubers":{"cols":["id","name","img_url","nationality","group_id","youtube_channel_id","twitch_channel_id","slug"],"rows":[' || coalesce(v_vtubers, '') || ']}' ||
            ',"groups":{"cols":["id","name","kind","parent_id"],"rows":[' || coalesce(v_groups, '') || ']}' ||
            ',"links":{"cols":["vtuber_id","group_id","since","until"],"rows":[' || coalesce(v_links, '') || ']}}')::json;
end;
$$;

create or replace function public.schedule_snapshot_check(p_now timestamptz, p_since timestamptz, p_force_minutes integer)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_q timestamptz := to_timestamp(floor(extract(epoch from p_now) / 1800) * 1800);
    v_today date := (p_now at time zone 'Asia/Taipei')::date;
    v_fp text;
    v_prev text;
    v_at timestamptz;
    v_changed boolean;
begin
    with st as (
        select s.id, s.vtuber_id, s.platform, s.external_id, s.source, s.status,
               s.scheduled_start, s.actual_start, s.actual_end, s.title, s.category,
               s.is_schedule_frame, s.merged_with, s.time_tbd, s.platform_tbd,
               case when s.status = 'ended' and s.vod_status in ('ok', 'missing') then s.vod_status end as vod_status,
               case when s.status = 'ended' and s.vod_status = 'ok' then s.vod_id end as vod_id,
               case when s.status = 'live' then v_q - s.fetched_at > interval '2 hours' end as live_stale,
               case when s.status = 'scheduled' then
                   s.scheduled_start is not null
                   and s.scheduled_start <= v_q + interval '7 days'
                   and case when s.time_tbd then s.scheduled_start + interval '24 hours' > v_q
                            else s.scheduled_start >= v_q - interval '3 hours' end
               end as upcoming,
               case when s.status = 'ended' then
                   s.actual_end is not null
                   and v_q - s.actual_end <= interval '12 hours'
                   and s.actual_end <= v_q + interval '1 hour'
               end as recent
        from public.streams s
        where (s.status in ('scheduled', 'live') and not s.is_schedule_frame)
           or (s.status = 'ended' and s.actual_end >= v_q - interval '12 hours')
    )
    select md5(
        coalesce((select json_agg(json_build_array(
                     id, vtuber_id, platform, external_id, source, status, scheduled_start, actual_start, actual_end,
                     title, category, is_schedule_frame, merged_with, live_stale, upcoming, recent, time_tbd, vod_status, vod_id, platform_tbd) order by id)::text
                  from st), '') || '|' ||
        coalesce((select json_agg(json_build_array(
                     v.id, v.name, v.img_url, v.nationality, v.group_id, v.youtube_channel_id, v.twitch_channel_id, v.slug)
                     order by v.id)::text
                  from public.vtubers v where v.id in (select vtuber_id from st)), '') || '|' ||
        coalesce((select json_agg(json_build_array(g.id, g.name, g.kind, g.parent_id) order by g.id)::text
                  from public.vtuber_groups g), '') || '|' ||
        coalesce((select json_agg(json_build_array(l.vtuber_id, l.group_id) order by l.vtuber_id, l.group_id)::text
                  from public.vtuber_group_links l
                  where l.role = 'collaborator'
                    and (l.since is null or l.since <= v_today)
                    and (l.until is null or l.until >= v_today)), '') || '|' ||
        coalesce((select c.last_run_at::text from public.cron_shard_state c where c.job_name = 'schedule_heavy_rss'), '')
    )
    into v_fp;

    select c.last_run_stats->>'fingerprint',
           coalesce((c.last_run_stats->>'checked_at')::timestamptz, c.last_run_at)
      into v_prev, v_at
    from public.cron_shard_state c where c.job_name = 'snapshot';

    v_changed := v_prev is null
        or v_prev <> v_fp
        or v_at is null
        or p_now - v_at >= make_interval(mins => p_force_minutes);
    return json_build_object(
        'changed', v_changed,
        'fingerprint', v_fp || '@' || (floor(extract(epoch from p_now) * 1000))::bigint
    );
end;
$$;

create or replace function public.schedule_group_embed(p_group_id uuid)
returns json
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
    v_name text;
    v_parent text;
    v_items json;
    v_total integer;
begin
    select g.name, pg.name into v_name, v_parent
    from public.vtuber_groups g
    left join public.vtuber_groups pg on pg.id = g.parent_id
    where g.id = p_group_id and g.kind is distinct from 'personal';
    if v_name is null then
        return null;
    end if;

    with fam as (
        select g.id from public.vtuber_groups g where g.id = p_group_id or g.parent_id = p_group_id
    ),
    members as (
        select v.id, v.name, v.slug, v.img_url
        from public.vtubers v
        where v.group_id in (select id from fam)
        union
        select v.id, v.name, v.slug, v.img_url
        from public.vtuber_group_links l
        join public.vtubers v on v.id = l.vtuber_id
        where l.group_id in (select id from fam)
          and l.role = 'collaborator'
          and (l.until is null or l.until >= current_date)
    ),
    matched as (
        select s.title, s.platform, s.status, s.scheduled_start, s.actual_start, s.time_tbd, s.platform_tbd,
               m.name as member_name, m.slug as member_slug, m.img_url
        from public.streams s
        join members m on m.id = s.vtuber_id
        where s.is_schedule_frame = false
          and s.merged_with is null
          and (
                s.status = 'live'
             or (s.status = 'scheduled'
                 and s.scheduled_start is not null
                 and s.scheduled_start >= now() - (case when s.time_tbd then interval '1 day' else interval '15 minutes' end)
                 and s.scheduled_start <= now() + interval '7 days')
          )
    ),
    picked as (
        select * from matched
        order by (status = 'live') desc, coalesce(actual_start, scheduled_start) asc nulls last
        limit 100
    )
    select coalesce(json_agg(json_build_object(
        'member_name', p.member_name, 'member_slug', p.member_slug, 'img_url', p.img_url,
        'title', p.title, 'platform', p.platform, 'status', p.status,
        'scheduled_start', p.scheduled_start, 'actual_start', p.actual_start, 'time_tbd', p.time_tbd, 'platform_tbd', p.platform_tbd
    )), '[]'::json), (select count(*) from matched)
    into v_items, v_total
    from picked p;

    return json_build_object(
        'group', json_build_object('id', p_group_id, 'name', v_name, 'parent_name', v_parent),
        'items', v_items,
        'total', v_total
    );
end;
$$;
revoke all on function public.schedule_group_embed(uuid) from public;
grant execute on function public.schedule_group_embed(uuid) to anon, authenticated, service_role;

-- ===== 7. 健康檢查 =====
-- status：unknown（還沒有任何一輪）｜ok｜alert。problems[].detail 是給站方看的說明，公開端點只回 code。
create or replace function public.schedule_posts_health()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
    v_last timestamptz;
    v_sources jsonb := '{}'::jsonb;
    v_source jsonb;
    v_source_at timestamptz;
    v_stats jsonb;
    v_days int;
    v_bad int;
    v_now_n int;
    v_base int;
    v_problems jsonb := '[]'::jsonb;
    k text;
    v_label text;
begin
    -- 只掃單一頻道的手動測試 sources 是空的，不算跑完一輪
    select b.finished_at, b.stats into v_last, v_stats
      from public.schedule_post_batches b
     where b.finished_at is not null and b.sources ? 'youtube'
     order by b.finished_at desc limit 1;
    if v_last is null then
        return json_build_object('status', 'unknown', 'last_finished_at', null, 'problems', '[]'::json, 'sources', '{}'::json);
    end if;

    if v_last < now() - interval '26 hours' then
        v_problems := v_problems || jsonb_build_object('code', 'stalled',
            'detail', format('每日排程上次完成是 %s（台北），已超過 26 小時', to_char(v_last at time zone 'Asia/Taipei', 'MM/DD HH24:MI')));
    end if;

    foreach k in array array['youtube', 'x'] loop
        v_label := case k when 'x' then 'X' else 'YouTube' end;
        -- 各來源取最近一次有資料的：略過某個來源的那一輪不能蓋掉它先前的異常
        select b.sources -> k, b.finished_at into v_source, v_source_at
          from public.schedule_post_batches b
         where b.finished_at is not null and coalesce((b.sources -> k ->> 'total')::int, 0) > 0
         order by b.finished_at desc limit 1;
        if v_source is null then continue; end if;
        v_sources := v_sources || jsonb_build_object(k, v_source);
        if (v_source ->> 'ok')::int * 2 < (v_source ->> 'total')::int then
            v_problems := v_problems || jsonb_build_object('code', 'source_' || k,
                'detail', format('%s 來源 48 小時內只掃到 %s／%s 個帳號', v_label, v_source ->> 'ok', v_source ->> 'total'));
        elsif v_source_at < v_last - interval '48 hours' then
            v_problems := v_problems || jsonb_build_object('code', 'source_' || k,
                'detail', format('%s 來源從 %s（台北）之後就沒有掃過', v_label, to_char(v_source_at at time zone 'Asia/Taipei', 'MM/DD HH24:MI')));
        end if;
    end loop;

    -- 整輪沒有讀圖結果，或一半以上寫入失敗
    if (v_stats ->> 'candidates')::int > 0
       and ((v_stats ->> 'missing')::int >= (v_stats ->> 'candidates')::int
            or (v_stats ->> 'errors')::int * 2 > (v_stats ->> 'candidates')::int - coalesce((v_stats ->> 'missing')::int, 0)) then
        v_problems := v_problems || jsonb_build_object('code', 'processing_failed',
            'detail', format('上一輪 %s 篇週表，%s 篇沒有讀圖結果、%s 篇寫入失敗', v_stats ->> 'candidates', coalesce(v_stats ->> 'missing', '0'), coalesce(v_stats ->> 'errors', '0')));
    end if;

    select coalesce(sum((b.stats ->> 'audit_days')::int), 0), coalesce(sum((b.stats ->> 'audit_mismatch')::int), 0)
      into v_days, v_bad
      from public.schedule_post_batches b
     where b.finished_at >= now() - interval '7 days';
    if v_days >= 30 and v_bad * 10 > v_days then
        v_problems := v_problems || jsonb_build_object('code', 'disagreement',
            'detail', format('近 7 天抽查重讀 %s 個開台日，有 %s 個和第一次不一致', v_days, v_bad));
    end if;

    -- 近 48 小時的貼文數，和前三週同一時段最多的一週比（用平均的話，壞掉的日子會把基準拉低，警報自己熄掉）
    select max(n) filter (where w = 0), max(n) filter (where w > 0) into v_now_n, v_base
      from (select w, (select count(*) from public.schedule_community_posts p
                        where p.created_at >= now() - make_interval(days => 7 * w) - interval '48 hours'
                          and p.created_at < now() - make_interval(days => 7 * w) + case w when 0 then interval '1 minute' else interval '0' end) as n
              from generate_series(0, 3) w) t;
    if v_base >= 20 and v_now_n < v_base * 0.3 then
        v_problems := v_problems || jsonb_build_object('code', 'volume_drop',
            'detail', format('近 48 小時只收到 %s 篇貼文，前三週同時段最多 %s 篇', v_now_n, v_base));
    elsif v_now_n = 0 and exists (select 1 from public.schedule_post_batches b where b.started_at < now() - interval '48 hours') then
        v_problems := v_problems || jsonb_build_object('code', 'volume_drop', 'detail', '近 48 小時一篇貼文都沒收到');
    end if;

    return json_build_object(
        'status', case when jsonb_array_length(v_problems) > 0 then 'alert' else 'ok' end,
        'last_finished_at', v_last,
        'problems', v_problems,
        'sources', v_sources);
end;
$$;
revoke all on function public.schedule_posts_health() from public, anon, authenticated;
grant execute on function public.schedule_posts_health() to service_role;

-- 指紋的組成變了：清掉舊指紋，下一輪合併與快照一定重算
update public.cron_shard_state set last_run_stats = last_run_stats - 'fingerprint' where job_name in ('snapshot', 'merge');

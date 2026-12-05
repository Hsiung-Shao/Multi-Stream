-- 20261206030100_performance_lint_fixes 的手動回滾。
set local lock_timeout = '5s';

-- 外鍵索引
drop index if exists public.announcement_responses_user_id_idx;
drop index if exists public.announcements_created_by_idx;
drop index if exists public.song_submissions_target_video_ref_idx;
drop index if exists public.song_submissions_vtuber_id_idx;
drop index if exists public.song_videos_vtuber_id_idx;
drop index if exists public.streams_merged_with_idx;
drop index if exists public.vtuber_categories_proposed_by_idx;
drop index if exists public.vtuber_category_tags_tagged_by_idx;
drop index if exists public.vtuber_events_vtuber_id_idx;
drop index if exists retired.vtuber_events_vtuber_id_idx;

-- 備份表主鍵（欄位原本沒有 not null，一併還原）
do $$
declare r record; rel regclass; con text;
begin
  for r in
    select * from (values
      ('backup', 'collab_added_groups_20260930', 'name'),
      ('backup', 'collab_meta_20260930', 'applied_at'),
      ('backup', 'collab_moves_20260930', 'id'),
      ('backup', 'official_meta_20260930', 'applied_at'),
      ('backup', 'rosters_meta_20260929', 'applied_at'),
      ('backup', 'rosters_meta_hololive_20260930', 'applied_at'),
      ('backup', 'twitch_dead_logins_before_20261002', 'id'),
      ('backup', 'twitch_ids_before_20261002', 'id'),
      ('backup', 'vtuber_channels_ids_20260929', 'id'),
      ('backup', 'vtuber_channels_ids_collab_20260930', 'id'),
      ('backup', 'vtuber_channels_ids_hololive_20260930', 'id'),
      ('backup', 'vtuber_channels_ids_official_20260930', 'id'),
      ('backup', 'vtuber_groups_20260929', 'id'),
      ('backup', 'vtuber_groups_collab_20260930', 'id'),
      ('backup', 'vtuber_groups_rosters_20260929', 'id'),
      ('backup', 'vtuber_groups_rosters_hololive_20260930', 'id'),
      ('backup', 'vtubers_collab_20260930', 'id'),
      ('backup', 'vtubers_group_20260929', 'id'),
      ('backup', 'vtubers_official_20260930', 'id'),
      ('backup', 'vtubers_rosters_20260929', 'id'),
      ('backup', 'vtubers_rosters_hololive_20260930', 'id'),
      ('public', 'vtubers_backup_20260706', 'id'),
      ('retired', 'vtubers_backup_20260706', 'id')
    ) as t(schema_name, table_name, column_name)
  loop
    rel := to_regclass(format('%I.%I', r.schema_name, r.table_name));
    if rel is null then continue; end if;
    select conname into con from pg_constraint where conrelid = rel and contype = 'p';
    if con is null then continue; end if;
    execute format('alter table %s drop constraint %I', rel, con);
    execute format('alter table %s alter column %I drop not null', rel, r.column_name);
  end loop;
end $$;

-- 刪掉的索引（原定義）。退役表若已在 retired schema，把 public. 換成 retired.
create index if not exists idx_user_favorites_user on public.user_favorites (user_id);
create index if not exists idx_admin_actions_target on public.admin_actions (target_id);
create index if not exists idx_system_logs_user on public.system_logs (user_id, created_at desc) where user_id is not null;
create index if not exists vtuber_reports_stream_idx on public.vtuber_reports (stream_platform, stream_external_id) where stream_external_id is not null;
do $$
declare ev regclass := coalesce(to_regclass('public.vtuber_events'), to_regclass('retired.vtuber_events'));
        ls regclass := coalesce(to_regclass('public.vtuber_livestreams'), to_regclass('retired.vtuber_livestreams'));
begin
  if ev is not null then
    execute format('create index if not exists idx_vtuber_events_type on %s (event_type)', ev);
    execute format('create index if not exists idx_vtuber_events_status on %s (status)', ev);
    execute format('create index if not exists idx_vtuber_events_start on %s (start_time)', ev);
  end if;
  if ls is not null then
    execute format('create index if not exists idx_livestreams_platform on %s (platform)', ls);
  end if;
end $$;

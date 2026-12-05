-- 效能 advisor lint（2026-12-06 匯出）：沒索引的外鍵 9、沒有主鍵的表 22、沒用過的索引 20。
-- 這些是資料庫內部的整理，不會改變任何查詢回傳的內容（對出口流量沒有影響）。
-- 回滾：supabase/archive/20261206030100_performance_lint_fixes_rollback.sql
-- 測試：supabase/tests/performance_lint_fixes.sql
set local lock_timeout = '5s';

-- ── 1. 外鍵索引（lint 0001） ──
-- 只收非 null 的列：這些欄位多半是 null，刪父列時的 `欄位 = $1` 查找用得到部分索引，寫入成本也最低。
-- 剛建好的索引在被查到之前會出現在「沒用過的索引」，屬預期。
create index if not exists announcement_responses_user_id_idx on public.announcement_responses (user_id) where user_id is not null;
create index if not exists announcements_created_by_idx on public.announcements (created_by) where created_by is not null;
create index if not exists song_submissions_target_video_ref_idx on public.song_submissions (target_video_ref) where target_video_ref is not null;
create index if not exists song_submissions_vtuber_id_idx on public.song_submissions (vtuber_id) where vtuber_id is not null;
create index if not exists song_videos_vtuber_id_idx on public.song_videos (vtuber_id) where vtuber_id is not null;
create index if not exists streams_merged_with_idx on public.streams (merged_with) where merged_with is not null;
create index if not exists vtuber_categories_proposed_by_idx on public.vtuber_categories (proposed_by) where proposed_by is not null;
create index if not exists vtuber_category_tags_tagged_by_idx on public.vtuber_category_tags (tagged_by) where tagged_by is not null;

-- vtuber_events 在 20261204120000 之後位於 retired schema；兩種順序都要能套
do $$
declare rel regclass := coalesce(to_regclass('public.vtuber_events'), to_regclass('retired.vtuber_events'));
begin
  if rel is not null then
    execute format('create index if not exists vtuber_events_vtuber_id_idx on %s (vtuber_id) where vtuber_id is not null', rel);
  end if;
end $$;

-- ── 2. 備份表補主鍵（lint 0004） ──
-- 用既有欄位（2026-12-06 在正式庫查過都不重複、無 null），不新增欄位，`select *` 還原的寫法不受影響。
-- backup.nationality_20260930 建表時就有主鍵，不在清單內（回滾也就不會誤刪它）。
-- 表不存在（例如已清掉）或已有主鍵就跳過。
do $$
declare r record; rel regclass;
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
    if rel is null or exists (select 1 from pg_index where indrelid = rel and indisprimary) then
      continue;
    end if;
    execute format('alter table %s add primary key (%I)', rel, r.column_name);
  end loop;
end $$;

-- ── 3. 刪掉確定用不到的索引（lint 0005） ──
-- 其餘 12 個「沒用過」的刻意保留：8 個是外鍵唯一的覆蓋索引（刪了會變成 lint 0001），
-- 4 個有程式在查（known_issues_public_idx、feedbacks_public_idx、song_play_rate/seen 的清理用索引），表還小所以走全表掃描。

-- 與 unique (user_id, client_id)、idx_user_favorites_user_platform 的前綴重複
drop index if exists public.idx_user_favorites_user;
-- 這三個欄位沒有外鍵，程式與資料庫函式都只寫入、不以它查詢
drop index if exists public.idx_admin_actions_target;
drop index if exists public.idx_system_logs_user;
drop index if exists public.vtuber_reports_stream_idx;
-- 退役中的表（20261204120000），沒有程式在讀
drop index if exists public.idx_vtuber_events_type;
drop index if exists public.idx_vtuber_events_status;
drop index if exists public.idx_vtuber_events_start;
drop index if exists public.idx_livestreams_platform;
drop index if exists retired.idx_vtuber_events_type;
drop index if exists retired.idx_vtuber_events_status;
drop index if exists retired.idx_vtuber_events_start;
drop index if exists retired.idx_livestreams_platform;

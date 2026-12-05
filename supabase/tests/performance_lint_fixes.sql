-- pg_trgm 搬移與效能 lint 修正的測試（20261206030000、20261206030100）。
-- 執行：docker exec -i <db 容器> psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/performance_lint_fixes.sql
-- 整檔在一個交易內，結尾 ROLLBACK。斷言失敗一律 RAISE EXCEPTION，通過印 NOTICE PASS。
BEGIN;

-- T1：pg_trgm 在 extensions
DO $$
BEGIN
  IF (SELECT n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'pg_trgm') <> 'extensions' THEN
    RAISE EXCEPTION 'T1 失敗：pg_trgm 不在 extensions';
  END IF;
  RAISE NOTICE 'PASS T1：pg_trgm 在 extensions';
END $$;

-- T2：search_vtubers 搬移後仍找得到 similarity()
INSERT INTO public.vtubers (name, nationality) VALUES ('zzTrigramProbe', 'TW');
DO $$
DECLARE n integer;
BEGIN
  SET LOCAL ROLE service_role;
  SELECT count(*) INTO n FROM public.search_vtubers('zzTrigramProbe', 5, 0.3::real) s WHERE s.name = 'zzTrigramProbe';
  RESET ROLE;
  IF n <> 1 THEN RAISE EXCEPTION 'T2 失敗：search_vtubers 回 % 列', n; END IF;
  RAISE NOTICE 'PASS T2：search_vtubers 可執行且找到測資';
END $$;

-- T3：兩個 trigram 索引仍可被 ilike 使用
-- 空表時規劃器可能改走 name 的 btree 全索引掃描；在交易內先拿掉它（結尾 ROLLBACK 會還原）
DROP INDEX IF EXISTS public.idx_vtubers_name;
SET LOCAL enable_seqscan = off;
DO $$
DECLARE line text; plan text; q record;
BEGIN
  FOR q IN SELECT * FROM (VALUES
    ($q$explain select 1 from public.vtubers where name ilike '%zzTrigram%'$q$, 'vtubers_name_trgm_idx'),
    ($q$explain select 1 from public.youtube_channels where channel_title ilike '%zzTrigram%'$q$, 'idx_youtube_channels_channel_title')
  ) AS t(sql, idx)
  LOOP
    plan := '';
    FOR line IN EXECUTE q.sql LOOP plan := plan || line || E'\n'; END LOOP;
    IF position(q.idx IN plan) = 0 THEN RAISE EXCEPTION 'T3 失敗：沒用到 %：%', q.idx, plan; END IF;
  END LOOP;
  RAISE NOTICE 'PASS T3：兩個 trigram 索引仍被 ilike 使用';
END $$;
RESET enable_seqscan;

-- T4：public／retired 的外鍵都有覆蓋索引
DO $$
DECLARE missing text;
BEGIN
  SELECT string_agg(c.conrelid::regclass::text || '.' || c.conname, ', ') INTO missing
    FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
   WHERE c.contype = 'f' AND n.nspname IN ('public', 'retired')
     AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid
                      AND (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] @> c.conkey);
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'T4 失敗：沒索引的外鍵 %', missing; END IF;
  RAISE NOTICE 'PASS T4：外鍵都有覆蓋索引';
END $$;

-- T5：public／backup／retired 的表都有主鍵
DO $$
DECLARE missing text; n integer;
BEGIN
  SELECT string_agg(c.oid::regclass::text, ', ') INTO missing
    FROM pg_class c JOIN pg_namespace s ON s.oid = c.relnamespace
   WHERE c.relkind = 'r' AND s.nspname IN ('public', 'backup', 'retired')
     AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid AND i.indisprimary);
  IF missing IS NOT NULL THEN RAISE EXCEPTION 'T5 失敗：沒有主鍵 %', missing; END IF;
  SELECT count(*) INTO n FROM pg_tables WHERE schemaname = 'backup';
  RAISE NOTICE 'PASS T5：每張表都有主鍵（backup % 張）', n;
END $$;

-- T6：該刪的索引不在、該留的還在
DO $$
DECLARE gone text; kept integer;
BEGIN
  SELECT string_agg(schemaname || '.' || indexname, ', ') INTO gone FROM pg_indexes
   WHERE indexname IN ('idx_user_favorites_user', 'idx_admin_actions_target', 'idx_system_logs_user', 'vtuber_reports_stream_idx',
                       'idx_vtuber_events_type', 'idx_vtuber_events_status', 'idx_vtuber_events_start', 'idx_livestreams_platform');
  IF gone IS NOT NULL THEN RAISE EXCEPTION 'T6 失敗：應刪除但仍存在 %', gone; END IF;
  SELECT count(*) INTO kept FROM pg_indexes
   WHERE indexname IN ('song_submissions_user_id_idx', 'feedbacks_user_id_idx', 'idx_vtuber_events_organizer', 'vtuber_reports_vtuber_idx',
                       'vtuber_reports_group_idx', 'schedule_community_posts_channel_idx', 'song_submissions_result_created_idx',
                       'song_segment_performers_vtuber_idx', 'known_issues_public_idx', 'feedbacks_public_idx',
                       'song_play_rate_window_idx', 'song_play_seen_window_idx');
  IF kept <> 12 THEN RAISE EXCEPTION 'T6 失敗：應保留 12 個索引，實得 %', kept; END IF;
  RAISE NOTICE 'PASS T6：刪 8 個、保留 12 個';
END $$;

-- T7：建表時就有主鍵的備份表不受影響
DO $$
BEGIN
  IF to_regclass('backup.nationality_20260930') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_index WHERE indrelid = 'backup.nationality_20260930'::regclass AND indisprimary) THEN
    RAISE EXCEPTION 'T7 失敗：backup.nationality_20260930 的原主鍵不見了';
  END IF;
  RAISE NOTICE 'PASS T7：原有主鍵仍在';
END $$;

ROLLBACK;

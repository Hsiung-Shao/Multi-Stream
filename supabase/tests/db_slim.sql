-- 精簡資料表守門測試（20261204120000_retire_unused_tables）
-- 執行：docker exec -i <db 容器> psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/db_slim.sql
BEGIN;

DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['vtuber_events','vtuber_livestreams','vtuber_subscriber_history','vtubers_backup_20260706'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN RAISE EXCEPTION 'D1 失敗：public.% 還在', t; END IF;
    IF to_regclass('retired.' || t) IS NULL THEN RAISE EXCEPTION 'D1 失敗：retired.% 不存在（資料不可直接刪）', t; END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['vtuber_recommendations','vtuber_categories','vtuber_category_tags','user_mfa_secrets','contribution_rate_limits'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN RAISE EXCEPTION 'D2 失敗：要保留的 public.% 不見了', t; END IF;
  END LOOP;
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_schema_privilege(r, 'retired', 'USAGE') THEN RAISE EXCEPTION 'D3 失敗：% 碰得到 retired', r; END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname IN ('sync_vtuber_livestreams','snapshot_vtuber_subscribers')) THEN
    RAISE EXCEPTION 'D4 失敗：打舊端點的排程還在';
  END IF;
  IF to_regprocedure('public.delete_user_cascade(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'D5 失敗：壞掉的刪帳號函式還在';
  END IF;
  RAISE NOTICE 'PASS D1～D5';
END $$;

-- D6：退役表仍有指向帳號的外鍵，實際刪帳號（刪 auth 使用者）不可被擋
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-4000-8000-0000000000f1', 'zz-slim-a@example.invalid');
INSERT INTO retired.vtuber_events (title, event_type, organizer_id, start_time) VALUES ('zz', 'community', '00000000-0000-4000-8000-0000000000f1', now());
DELETE FROM auth.users WHERE id = '00000000-0000-4000-8000-0000000000f1';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM retired.vtuber_events WHERE organizer_id = '00000000-0000-4000-8000-0000000000f1') THEN
    RAISE EXCEPTION 'D6 失敗：刪帳號後外鍵沒有清掉';
  END IF;
  RAISE NOTICE 'PASS D6';
END $$;

ROLLBACK;

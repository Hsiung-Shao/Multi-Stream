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
  IF has_function_privilege('anon', 'public.delete_user_cascade(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.delete_user_cascade(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'D5 失敗：一般角色可以呼叫刪帳號函式';
  END IF;
  RAISE NOTICE 'PASS D1～D5';
END $$;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-0000000000f1', 'zz-slim-a@example.invalid'),
  ('00000000-0000-4000-8000-0000000000f2', 'zz-slim-b@example.invalid');
INSERT INTO public.user_profiles (supabase_auth_id, display_name) VALUES
  ('00000000-0000-4000-8000-0000000000f1', 'zz a'),
  ('00000000-0000-4000-8000-0000000000f2', 'zz b');
INSERT INTO public.vtuber_contributions (action, payload, status, submitted_by) VALUES
  ('add', '{"name":"zz a"}', 'pending', '00000000-0000-4000-8000-0000000000f1'),
  ('add', '{"name":"zz b"}', 'pending', '00000000-0000-4000-8000-0000000000f2');

SET LOCAL ROLE service_role;
SELECT public.delete_user_cascade('00000000-0000-4000-8000-0000000000f1');
RESET ROLE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_profiles WHERE supabase_auth_id = '00000000-0000-4000-8000-0000000000f1')
     OR EXISTS (SELECT 1 FROM public.vtuber_contributions WHERE submitted_by = '00000000-0000-4000-8000-0000000000f1') THEN
    RAISE EXCEPTION 'D6 失敗：刪帳號後資料還在';
  END IF;
  IF (SELECT count(*) FROM public.user_profiles WHERE supabase_auth_id = '00000000-0000-4000-8000-0000000000f2') <> 1
     OR (SELECT count(*) FROM public.vtuber_contributions WHERE submitted_by = '00000000-0000-4000-8000-0000000000f2') <> 1 THEN
    RAISE EXCEPTION 'D7 失敗：動到別人的資料';
  END IF;
  RAISE NOTICE 'PASS D6～D7';
END $$;

ROLLBACK;

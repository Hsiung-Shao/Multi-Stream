-- 免審核上架（migration 20261223010000_schedule_autopublish.sql）：改時間合併、單一交易寫入、整輪復原、健康檢查、權限。
-- 執行：docker exec -i supabase_db_multi-stream psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/schedule_autopublish.sql
-- 整檔在一個交易內，結尾 ROLLBACK；斷言只看自己的 zz 測資列。

BEGIN;

-- 後天台北 00:00：所有測資都在未來，不受執行時刻影響
CREATE FUNCTION pg_temp.d(h numeric) RETURNS timestamptz LANGUAGE sql STABLE AS
  $$ SELECT (date_trunc('day', now() AT TIME ZONE 'Asia/Taipei') + interval '2 days' + h * interval '1 hour') AT TIME ZONE 'Asia/Taipei' $$;
CREATE FUNCTION pg_temp.vt(m int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('a1000000-0000-4000-8000-' || lpad(m::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.ch(m int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('b1000000-0000-4000-8000-' || lpad(m::text, 12, '0'))::uuid $$;
CREATE FUNCTION pg_temp.ok(title text, cond boolean) RETURNS void LANGUAGE plpgsql AS
  $$ BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION '失敗：%', title; END IF; RAISE NOTICE '通過：%', title; END $$;
CREATE FUNCTION pg_temp.ins(m int, ext text, source text, status text, sched timestamptz, astart timestamptz DEFAULT NULL, aend timestamptz DEFAULT NULL, announced timestamptz DEFAULT now())
RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.streams (vtuber_id, channel_id, platform, external_id, source, status, scheduled_start, actual_start, actual_end, announced_at)
  VALUES (pg_temp.vt(m), pg_temp.ch(m), 'youtube', ext, source, status, sched, astart, aend, announced) $$;
CREATE FUNCTION pg_temp.into_of(ext text) RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT p.external_id FROM public.streams s JOIN public.streams p ON p.id = s.merged_with WHERE s.external_id = ext $$;
CREATE FUNCTION pg_temp.st(ext text) RETURNS text LANGUAGE sql STABLE AS $$ SELECT status FROM public.streams WHERE external_id = ext $$;
CREATE FUNCTION pg_temp.merge() RETURNS json LANGUAGE sql AS $$ SELECT public.schedule_merge_apply(now() - interval '3 hours', now() - interval '1 day') $$;

INSERT INTO public.vtubers (id, name, nationality, slug) SELECT pg_temp.vt(i), 'zz autopub ' || i, 'TW', 'zz-autopub-' || i FROM generate_series(1, 20) i;
INSERT INTO public.vtuber_channels (id, vtuber_id, platform, external_id, handle)
SELECT pg_temp.ch(i), pg_temp.vt(i), 'youtube', 'UCzzAutopublish' || lpad(i::text, 9, '0'), '@zzautopub' || i FROM generate_series(1, 20) i;

-- ───────────── 改時間合併 ─────────────
SELECT pg_temp.ins(1, 'post:zzpost0001:1', 'community_post', 'scheduled', pg_temp.d(20)), pg_temp.ins(1, 'zzap01', 'yt_waiting_room', 'scheduled', pg_temp.d(21));
SELECT pg_temp.ins(2, 'post:zzpost0002:1', 'community_post', 'scheduled', pg_temp.d(20)), pg_temp.ins(2, 'zzap02', 'yt_waiting_room', 'scheduled', pg_temp.d(23.1));
SELECT pg_temp.ins(3, 'post:zzpost0003:1', 'community_post', 'scheduled', pg_temp.d(14)), pg_temp.ins(3, 'post:zzpost0003:2', 'community_post', 'scheduled', pg_temp.d(20)),
       pg_temp.ins(3, 'zzap03', 'yt_waiting_room', 'scheduled', pg_temp.d(21));
SELECT pg_temp.ins(4, 'post:zzpost0004:1', 'community_post', 'scheduled', pg_temp.d(20)), pg_temp.ins(4, 'zzap04a', 'yt_waiting_room', 'scheduled', pg_temp.d(18.5)),
       pg_temp.ins(4, 'zzap04b', 'yt_waiting_room', 'scheduled', pg_temp.d(12));
SELECT pg_temp.ins(5, 'post:zzpost0005:1', 'community_post', 'scheduled', pg_temp.d(23)), pg_temp.ins(5, 'zzap05', 'yt_waiting_room', 'scheduled', pg_temp.d(24.5));
SELECT pg_temp.ins(6, 'post:zzpost0006:1', 'community_post', 'scheduled', pg_temp.d(20)), pg_temp.ins(6, 'zzap06', 'yt_waiting_room', 'ended', pg_temp.d(18), pg_temp.d(18), pg_temp.d(19));
SELECT pg_temp.ins(7, 'post:zzpost0007:1', 'community_post', 'scheduled', pg_temp.d(20)), pg_temp.ins(7, 'zzap07', 'yt_waiting_room', 'ended', pg_temp.d(21), pg_temp.d(21), pg_temp.d(22));
SELECT pg_temp.ins(8, 'post:zzpost0008:1', 'community_post', 'scheduled', pg_temp.d(20), announced => pg_temp.d(22)), pg_temp.ins(8, 'zzap08', 'yt_waiting_room', 'scheduled', pg_temp.d(21));
SELECT pg_temp.merge();
SELECT pg_temp.ok('待機室晚一小時、各一場 → 併入待機室', pg_temp.into_of('post:zzpost0001:1') = 'zzap01'),
       pg_temp.ok('相差超過 3 小時不併', pg_temp.into_of('post:zzpost0002:1') IS NULL),
       pg_temp.ok('同日兩場預告都不併', pg_temp.into_of('post:zzpost0003:1') IS NULL AND pg_temp.into_of('post:zzpost0003:2') IS NULL),
       pg_temp.ok('同日兩場真實場次不併', pg_temp.into_of('post:zzpost0004:1') IS NULL),
       pg_temp.ok('跨台北日期不併', pg_temp.into_of('post:zzpost0005:1') IS NULL),
       pg_temp.ok('預告時間之前就結束的臨時加開不併', pg_temp.into_of('post:zzpost0006:1') IS NULL AND pg_temp.st('post:zzpost0006:1') = 'scheduled'),
       pg_temp.ok('晚一小時開完了 → 預告過期、不會重新出現', pg_temp.into_of('post:zzpost0007:1') = 'zzap07' AND pg_temp.st('post:zzpost0007:1') = 'expired'),
       pg_temp.ok('發文前就開始的場次不併', pg_temp.into_of('post:zzpost0008:1') IS NULL);
SELECT pg_temp.ok('再跑一次沒有變動', (pg_temp.merge() ->> 'changed')::int = 0);
-- 讀取窗外（很早就結束）的真實場次也算一場：不能因為它移出讀取窗就變成一對一
UPDATE public.streams SET status = 'ended', actual_start = scheduled_start, actual_end = now() - interval '5 hours' WHERE external_id = 'zzap04b';
SELECT pg_temp.merge();
SELECT pg_temp.ok('讀取窗外的真實場次仍算一場', pg_temp.into_of('post:zzpost0004:1') IS NULL);

-- 指紋：改時間的真實場次結束時，合併要重算
CREATE TEMP TABLE zz_fp ON COMMIT DROP AS SELECT public.schedule_merge_fp(now() - interval '3 hours') AS fp;
UPDATE public.streams SET status = 'ended', actual_start = scheduled_start, actual_end = scheduled_start + interval '1 hour' WHERE external_id = 'zzap01';
SELECT pg_temp.ok('真實場次結束會改變合併指紋', (SELECT fp FROM zz_fp) <> public.schedule_merge_fp(now() - interval '3 hours'));

-- ───────────── 單一交易寫入 ─────────────
CREATE FUNCTION pg_temp.post(m int, key text, batch uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('post_id', key, 'channel_id', pg_temp.ch(m), 'published_at', now(), 'status', 'parsed', 'batch_id', batch) $$;
CREATE FUNCTION pg_temp.row(m int, key text, n int, h numeric, plat_tbd boolean DEFAULT false, platform text DEFAULT 'youtube') RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('channel_id', pg_temp.ch(m), 'platform', platform, 'external_id', 'post:' || key || ':' || n, 'scheduled_start', pg_temp.d(h),
                            'title', 'zz', 'time_tbd', false, 'platform_tbd', plat_tbd, 'announced_at', now()) $$;

INSERT INTO public.schedule_post_batches (id) VALUES ('e1000000-0000-4000-8000-000000000001'), ('e1000000-0000-4000-8000-000000000002');
SELECT pg_temp.ins(11, 'post:zzoldpost1:1', 'community_post', 'scheduled', pg_temp.d(20)), pg_temp.ins(11, 'post:zzoldpost1:2', 'community_post', 'scheduled', pg_temp.d(44)),
       pg_temp.ins(12, 'post:zzoldpost2:1', 'community_post', 'scheduled', pg_temp.d(20));
SELECT pg_temp.ok('回報寫 3 場、撤 2 場',
  (public.schedule_post_publish(pg_temp.vt(11), pg_temp.post(11, 'zznewpost1', 'e1000000-0000-4000-8000-000000000001'),
     jsonb_build_array(pg_temp.row(11, 'zznewpost1', 1, 19, true), pg_temp.row(11, 'zznewpost1', 2, 43), pg_temp.row(11, 'zznewpost1', 3, 67)),
     array['post:zzoldpost1:1', 'post:zzoldpost1:2', 'post:zzoldpost2:1']))::jsonb = '{"written": 3, "canceled": 2}');
SELECT pg_temp.ok('舊場次撤掉，別人的撤不到', pg_temp.st('post:zzoldpost1:1') = 'canceled' AND pg_temp.st('post:zzoldpost2:1') = 'scheduled'),
  pg_temp.ok('平台未定有寫入', (SELECT platform_tbd FROM public.streams WHERE external_id = 'post:zznewpost1:1'));

DO $$
BEGIN
  PERFORM public.schedule_post_publish(pg_temp.vt(12), pg_temp.post(12, 'zzbadpost1', NULL), jsonb_build_array(pg_temp.row(12, 'zzbadpost1', 1, 19, false, 'kick')), array['post:zzoldpost2:1']);
  RAISE EXCEPTION '不該成功';
EXCEPTION WHEN check_violation THEN NULL;
END $$;
SELECT pg_temp.ok('新場次寫入失敗時舊場次維持原樣、貼文沒有記成看過',
  pg_temp.st('post:zzoldpost2:1') = 'scheduled' AND NOT EXISTS (SELECT 1 FROM public.schedule_community_posts WHERE post_id = 'zzbadpost1'));
DO $$
BEGIN
  PERFORM public.schedule_post_publish(pg_temp.vt(12), pg_temp.post(12, 'zzbadpost2', NULL), jsonb_build_array(pg_temp.row(11, 'zzbadpost2', 1, 19)), '{}');
  RAISE EXCEPTION '不該成功';
EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE '通過：頻道不屬於這位實況主時拒絕';
END $$;

-- ───────────── 整輪復原 ─────────────
-- 第 2 輪取代了第 1 輪在 d(43) 那天的場次；復原第 1 輪時，那天已有較新的場次，不還原舊的
SELECT public.schedule_post_publish(pg_temp.vt(11), pg_temp.post(11, 'zznewpost2', 'e1000000-0000-4000-8000-000000000002'),
  jsonb_build_array(pg_temp.row(11, 'zznewpost2', 1, 42)), array['post:zznewpost1:2']);
UPDATE public.streams SET status = 'live', actual_start = now() WHERE external_id = 'post:zznewpost1:3';
SELECT pg_temp.ok('預覽不改資料',
  json_array_length(public.schedule_batch_revert('e1000000-0000-4000-8000-000000000001') -> 'hidden') = 1 AND pg_temp.st('post:zznewpost1:1') = 'scheduled');
SELECT public.schedule_batch_revert('e1000000-0000-4000-8000-000000000001', false);
SELECT pg_temp.ok('這一輪寫入的隱藏', pg_temp.st('post:zznewpost1:1') = 'hidden'),
       pg_temp.ok('被它撤掉的恢復', pg_temp.st('post:zzoldpost1:1') = 'scheduled'),
       pg_temp.ok('當天已有較新一輪的場次就不恢復', pg_temp.st('post:zzoldpost1:2') = 'canceled'),
       pg_temp.ok('別輪的場次不動', pg_temp.st('post:zznewpost2:1') = 'scheduled'),
       pg_temp.ok('已開台的不動', pg_temp.st('post:zznewpost1:3') = 'live');

-- ───────────── 健康檢查 ─────────────
DELETE FROM public.schedule_community_posts;
DELETE FROM public.schedule_post_batches;
CREATE FUNCTION pg_temp.codes() RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT coalesce(string_agg(x ->> 'code', ',' ORDER BY x ->> 'code'), '') FROM json_array_elements(public.schedule_posts_health() -> 'problems') x $$;
SELECT pg_temp.ok('還沒有任何一輪 → unknown', public.schedule_posts_health() ->> 'status' = 'unknown');
INSERT INTO public.schedule_post_batches (finished_at, sources, stats)
VALUES (now() - interval '2 hours', '{"youtube":{"total":1500,"ok":1500},"x":{"total":1300,"ok":1200}}', '{"audit_days":40,"audit_mismatch":2}');
SELECT pg_temp.ok('都正常 → ok、沒有問題', public.schedule_posts_health() ->> 'status' = 'ok' AND pg_temp.codes() = '');
UPDATE public.schedule_post_batches SET sources = '{"youtube":{"total":1500,"ok":1500},"x":{"total":1300,"ok":90}}';
SELECT pg_temp.ok('X 停擺 → 亮燈並寫明數量', pg_temp.codes() = 'source_x' AND public.schedule_posts_health() #>> '{problems,0,detail}' LIKE '%90／1300%');
UPDATE public.schedule_post_batches SET finished_at = now() - interval '27 hours', sources = '{}', stats = '{"audit_days":40,"audit_mismatch":5}';
SELECT pg_temp.ok('超過 26 小時沒完成＋不一致率超過一成', pg_temp.codes() = 'disagreement,stalled');
UPDATE public.schedule_post_batches SET finished_at = now(), stats = '{"audit_days":20,"audit_mismatch":10}';
SELECT pg_temp.ok('抽查樣本太少不判斷', pg_temp.codes() = '');
INSERT INTO public.schedule_community_posts (post_id, channel_id, status, created_at)
SELECT 'zzvolume' || lpad(w || '_' || i, 6, '0'), pg_temp.ch(1), 'parsed', now() - make_interval(days => 7 * w, hours => 5) FROM generate_series(1, 3) w, generate_series(1, 40) i;
SELECT pg_temp.ok('貼文量驟降', pg_temp.codes() = 'volume_drop');

-- ───────────── 權限 ─────────────
SELECT pg_temp.ok('匿名與登入者都不能呼叫、不能讀批次', bool_and(
         NOT has_function_privilege(r, f, 'execute') AND NOT has_table_privilege(r, 'public.schedule_post_batches', 'select')))
  FROM unnest(array['anon', 'authenticated']) r,
       unnest(array['public.schedule_post_publish(uuid, jsonb, jsonb, text[])', 'public.schedule_batch_revert(uuid, boolean)', 'public.schedule_posts_health()',
                    'public.schedule_merge_apply(timestamptz, timestamptz, boolean)', 'public.schedule_merge_fp(timestamptz)',
                    'public.schedule_snapshot_source(timestamptz)', 'public.schedule_snapshot_check(timestamptz, timestamptz, integer)']) f;

\echo 'schedule_autopublish：全部通過'
ROLLBACK;

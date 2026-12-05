-- 20261205194251_feedback_kinds_and_areas 的檢查。只能對本機資料庫跑；整段包在交易裡最後 rollback。
-- 跑法（Git Bash，repo 根目錄）：
--   M=supabase/migrations/20261205194251_feedback_kinds_and_areas.sql
--   { echo 'begin;'; cat $M $M supabase/tests/feedback_kinds.sql; echo 'rollback;'; } \
--     | docker exec -i supabase_db_multi-stream psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q
-- migration 串兩次＝順便驗可以重跑。

create function pg_temp.expect_check(stmt text, label text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when check_violation then
    return;
  end;
  raise exception '應該被 CHECK 擋下卻寫進去了：%', label;
end $$;

-- 舊寫法（舊快取頁面）照收
insert into public.feedbacks (feedback_type, content, nps_score, usage_time) values ('ui', 'zz 舊表單', 8, array['evening']);

-- 新類型與新欄位
insert into public.feedbacks (feedback_type, content, rating, liked_areas, stuck_areas, source, page, canvas_summary)
  values ('experience', '', 4, array['canvas', 'player'], array['chat'], 'friends', 'canvas', 'twitch:2,youtube:1');
insert into public.feedbacks (feedback_type, content, area, frequency, public_notice)
  values ('bug', 'zz 聊天室空白', 'chat', 'always', true);
insert into public.feedbacks (feedback_type, content, use_case) values ('feature', 'zz 固定版型', 'zz 看聯動時');

select pg_temp.expect_check($q$insert into public.feedbacks (feedback_type, content) values ('idea', 'zz')$q$, '未知類型');
select pg_temp.expect_check($q$insert into public.feedbacks (feedback_type, content, area) values ('bug', 'zz', 'youtube')$q$, 'area 不收 youtube');
select pg_temp.expect_check($q$insert into public.feedbacks (feedback_type, content, frequency) values ('bug', 'zz', 'daily')$q$, 'frequency');
select pg_temp.expect_check($q$insert into public.feedbacks (feedback_type, content, liked_areas) values ('experience', '', array['canvas', 'nope'])$q$, 'liked_areas');
select pg_temp.expect_check($q$insert into public.feedbacks (feedback_type, content, stuck_areas) values ('experience', '', array_fill('chat'::text, array[9]))$q$, 'stuck_areas 超過 8 個');
select pg_temp.expect_check($q$insert into public.feedbacks (feedback_type, content, use_case) values ('feature', 'zz', repeat('a', 1001))$q$, 'use_case 長度');
select pg_temp.expect_check($q$insert into public.feedbacks (feedback_type, content, page) values ('bug', 'zz', repeat('a', 61))$q$, 'page 長度');
select pg_temp.expect_check($q$insert into public.feedbacks (feedback_type, content, canvas_summary) values ('bug', 'zz', repeat('a', 121))$q$, 'canvas_summary 長度');

insert into public.known_issues (title, areas) values ('zz', array['player', 'songs', 'account', 'youtube', 'twitch']);
select pg_temp.expect_check($q$insert into public.known_issues (title, areas) values ('zz', array['billing'])$q$, 'known_issues.areas');

-- 授權不變：匿名者不能直接寫入或讀到回饋
set local role anon;
do $$
begin
  begin
    insert into public.feedbacks (feedback_type, content) values ('bug', 'zz anon');
  exception when insufficient_privilege then
    return;
  end;
  raise exception '匿名者不該能直接寫入 feedbacks';
end $$;
do $$
declare n bigint;
begin
  begin
    select count(*) into n from public.feedbacks;
  exception when insufficient_privilege then
    return;
  end;
  if n > 0 then raise exception '匿名者讀得到 % 筆回饋', n; end if;
end $$;
reset role;

select 'feedback_kinds: ok' as result;

-- 退役沒有程式在用的資料表：只移到 retired schema（不刪資料）。真刪另開 migration。
-- 回滾：supabase/archive/20261204120000_retire_unused_tables_rollback.sql
set local lock_timeout = '5s';

-- 20261202120000 會在這些表上建 policy，必須先套
do $$ begin
  if to_regprocedure('private.is_admin()') is null then
    raise exception '請先套用 20261202120000_identity_change_guard';
  end if;
end $$;

-- 打舊端點（functions/api/cron/，已刪）的排程；本地或已移除時不會出錯
select cron.unschedule(jobid) from cron.job where jobname in ('sync_vtuber_livestreams', 'snapshot_vtuber_subscribers');

create schema if not exists retired;
revoke all on schema retired from public, anon, authenticated, service_role;

do $$ declare t text; begin
  foreach t in array array['vtubers_backup_20260706','vtuber_livestreams','vtuber_subscriber_history','vtuber_events'] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I set schema retired', t);
    end if;
  end loop;
end $$;

-- 刪帳號函式沒有呼叫者且已壞（引用不存在的表、用錯 ID 刪收藏）；實際刪帳號走 functions/api/account/delete.js
drop function if exists public.delete_user_cascade(uuid);

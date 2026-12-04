-- 退役沒有程式在用的資料表：只移到 retired schema（不刪資料）。真刪另開 migration。
-- 回滾：supabase/archive/20261204120000_retire_unused_tables_rollback.sql
set local lock_timeout = '5s';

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

-- 刪帳號函式拿掉 vtuber_events，以及早已 DROP 的 posts／post_reports（原本一呼叫就報錯）

CREATE OR REPLACE FUNCTION "public"."delete_user_cascade"("p_auth_user_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
    v_profile_id uuid;
    v_deleted jsonb := '{}'::jsonb;
    v_count integer;
BEGIN
    -- 取出 user_profiles.id（內部 PK，與 supabase_auth_id 不同）
    SELECT id INTO v_profile_id FROM public.user_profiles
    WHERE supabase_auth_id = p_auth_user_id LIMIT 1;

    -- 1. user_favorites（FK to user_profiles.id）
    IF v_profile_id IS NOT NULL THEN
        DELETE FROM public.user_favorites WHERE user_id = v_profile_id;
        GET DIAGNOSTICS v_count = ROW_COUNT;
        v_deleted := v_deleted || jsonb_build_object('user_favorites', v_count);

        DELETE FROM public.user_favorite_categories WHERE user_id = v_profile_id;
        GET DIAGNOSTICS v_count = ROW_COUNT;
        v_deleted := v_deleted || jsonb_build_object('user_favorite_categories', v_count);

        DELETE FROM public.user_favorite_tags WHERE user_id = v_profile_id;
        GET DIAGNOSTICS v_count = ROW_COUNT;
        v_deleted := v_deleted || jsonb_build_object('user_favorite_tags', v_count);
    END IF;

    -- 2. vtuber_contributions（submitted_by 是 text，登入投稿存 auth user_id::text）
    DELETE FROM public.vtuber_contributions WHERE submitted_by = p_auth_user_id::text;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted || jsonb_build_object('vtuber_contributions', v_count);

    -- 3. contribution_rate_limits
    DELETE FROM public.contribution_rate_limits WHERE user_id = p_auth_user_id;
    GET DIAGNOSTICS v_count = ROW_COUNT;
    v_deleted := v_deleted || jsonb_build_object('contribution_rate_limits', v_count);

    -- 4. 最後刪 user_profiles
    IF v_profile_id IS NOT NULL THEN
        DELETE FROM public.user_profiles WHERE id = v_profile_id;
        GET DIAGNOSTICS v_count = ROW_COUNT;
        v_deleted := v_deleted || jsonb_build_object('user_profiles', v_count);
    END IF;

    RETURN v_deleted;
END;
$$;

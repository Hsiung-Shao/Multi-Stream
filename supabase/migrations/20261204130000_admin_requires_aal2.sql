-- 管理者權限一律要通過兩步驟驗證（aal2）。
-- 原本 *_admin_requires_aal2 只在「有驗證器」時才要求 aal2，管理者停用或用備援碼救回後，aal1 就有完整管理權。
-- 從根本改：沒到 aal2 就不算管理者／審核者（回 false／'new'），所有 policy 一起生效；平常以一般使用者身分瀏覽不受影響。
-- 回滾：supabase/archive/20261204130000_admin_requires_aal2_rollback.sql
set local lock_timeout = '5s';

-- 20261202120000 把這些函式搬到 private，必須先套
do $$ begin
  if to_regprocedure('private.is_admin()') is null or to_regprocedure('private.auth_is_aal2()') is null then
    raise exception '請先套用 20261202120000_identity_change_guard';
  end if;
end $$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.auth_is_aal2() and exists (
    select 1 from public.user_profiles
     where supabase_auth_id = auth.uid() and trust_level = 'admin'
  );
$$;

create or replace function private.auth_trust_level(uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select case when trust_level in ('admin', 'moderator') and not private.auth_is_aal2() then 'new' else trust_level end
       from public.user_profiles
      where supabase_auth_id = uid
        and (uid = auth.uid() or private.is_admin())
      limit 1),
    'new'
  );
$$;

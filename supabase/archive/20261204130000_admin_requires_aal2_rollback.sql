-- 回滾 20261204130000：還原成「aal1 也算管理者，由 *_admin_requires_aal2 另外限制」
create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path to 'public'
as $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_profiles
    WHERE supabase_auth_id = auth.uid()
      AND trust_level = 'admin'
  );
$function$;

create or replace function private.auth_trust_level(uid uuid)
returns text language sql stable security definer set search_path to ''
as $function$
  select coalesce(
    (select trust_level from public.user_profiles
       where supabase_auth_id = uid
         and (uid = auth.uid() or private.is_admin())
       limit 1),
    'new'
  );
$function$;

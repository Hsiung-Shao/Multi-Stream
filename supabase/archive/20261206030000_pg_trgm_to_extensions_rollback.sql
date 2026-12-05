-- 20261206030000_pg_trgm_to_extensions 的手動回滾。
set local lock_timeout = '5s';
alter extension pg_trgm set schema public;
alter function public.search_vtubers(text, integer, real) set search_path = public;

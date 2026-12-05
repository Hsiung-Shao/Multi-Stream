-- 把 pg_trgm 搬出 public（advisor lint 0014 extension_in_public）。
-- 兩個 GIN 索引（vtubers_name_trgm_idx、idx_youtube_channels_channel_title）以 OID 參照 operator class，搬移後不用重建。
-- 唯一在函式內用 similarity() 的是 public.search_vtubers（SECURITY DEFINER、search_path 原本只有 public），
-- 要在同一支 migration 補上 extensions，否則呼叫時找不到函式。
-- 回滾：supabase/archive/20261206030000_pg_trgm_to_extensions_rollback.sql
-- 測試：supabase/tests/performance_lint_fixes.sql
set local lock_timeout = '5s';

create schema if not exists extensions;
alter extension pg_trgm set schema extensions;

-- pg_temp 明寫在最後：沒寫的話暫存 schema 會被排在最前面解析資料表名稱
alter function public.search_vtubers(text, integer, real) set search_path = public, extensions, pg_temp;

-- 第三方綁定／解除綁定（auth.identities）2FA 守門測試：
--   G1/G3/G4/S1 在觸發器與 my_submissions 閘門上線前預期「對的紅」（斷言失敗）
--   G2/G8 需要新介面（許可表、issue_identity_ticket），上線前也會紅
--   G5/G6/G7/S1c 是「行為不變」的守門，上線前後都應綠
-- 執行：docker exec -i supabase_db_multi-stream psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/identity_change_guard.sql
-- 整檔在一個交易內，結尾 ROLLBACK。斷言失敗一律 RAISE EXCEPTION，通過印 NOTICE PASS。
-- 注意：失敗即中止；要逐項看紅燈，把各 `-- @@Gx` 區塊分開跑（共用的測資段在第一個 @@ 之前）。

BEGIN;

-- ───────────── 測資（zz 前綴；先建 identities、最後才建 verified 因子，避免被觸發器擋） ─────────────
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'zz-g1@example.invalid'),   -- G1：有 2FA，一筆 google
  ('00000000-0000-4000-8000-0000000000a2', 'zz-g2@example.invalid'),   -- G2：有 2FA，兩筆 discord
  ('00000000-0000-4000-8000-0000000000a3', 'zz-g3@example.invalid'),   -- G3：有 2FA，無 identity
  ('00000000-0000-4000-8000-0000000000a4', 'zz-g4@example.invalid'),   -- G4：有 2FA，無 identity
  ('00000000-0000-4000-8000-0000000000a5', 'zz-g5@example.invalid'),   -- G5：完全沒因子
  ('00000000-0000-4000-8000-0000000000a6', 'zz-g5b@example.invalid'),  -- G5：只有 unverified 因子
  ('00000000-0000-4000-8000-0000000000a7', 'zz-g7@example.invalid'),   -- G7：有 2FA，一筆 identity
  ('00000000-0000-4000-8000-0000000000a8', 'zz-s1@example.invalid'),   -- S1：有 2FA，有投稿
  ('00000000-0000-4000-8000-0000000000a9', 'zz-s1b@example.invalid');  -- S1c：無 2FA，有投稿

INSERT INTO auth.identities (provider_id, user_id, identity_data, provider) VALUES
  ('zz-g1-google',  '00000000-0000-4000-8000-0000000000a1', '{}', 'google'),
  ('zz-g2-d1',      '00000000-0000-4000-8000-0000000000a2', '{}', 'discord'),
  ('zz-g2-d2',      '00000000-0000-4000-8000-0000000000a2', '{}', 'discord'),
  ('zz-g7-google',  '00000000-0000-4000-8000-0000000000a7', '{}', 'google');

INSERT INTO auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
SELECT gen_random_uuid(), u, 'totp', s::auth.factor_status, now(), now()
FROM (VALUES
  ('00000000-0000-4000-8000-0000000000a1'::uuid, 'verified'),
  ('00000000-0000-4000-8000-0000000000a2'::uuid, 'verified'),
  ('00000000-0000-4000-8000-0000000000a3'::uuid, 'verified'),
  ('00000000-0000-4000-8000-0000000000a4'::uuid, 'verified'),
  ('00000000-0000-4000-8000-0000000000a6'::uuid, 'unverified'),
  ('00000000-0000-4000-8000-0000000000a7'::uuid, 'verified'),
  ('00000000-0000-4000-8000-0000000000a8'::uuid, 'verified')) AS t(u, s);

-- S1 用的投稿（以 postgres 寫入；vtuber_contributions.user_id 是 my_submissions 讀的來源之一）
INSERT INTO public.vtuber_contributions (action, payload, user_id) VALUES
  ('add', '{"name":"zz-s1-submission"}', '00000000-0000-4000-8000-0000000000a8'),
  ('add', '{"name":"zz-s1b-submission"}', '00000000-0000-4000-8000-0000000000a9');

-- 測試輔助：發許可（介面還不存在時靜默略過，讓測試停在斷言失敗，而不是「找不到函式」）
CREATE FUNCTION pg_temp.zz_issue(p_user uuid, p_action text, p_provider text, p_expired boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  PERFORM public.issue_identity_ticket(p_user, p_action, p_provider);
  IF p_expired THEN
    UPDATE private.identity_change_tickets SET expires_at = now() - interval '1 minute'
     WHERE user_id = p_user AND action = p_action AND provider = p_provider;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n <> 1 THEN RAISE EXCEPTION '測試輔助：過期許可更新到 % 列', n; END IF;
  END IF;
EXCEPTION WHEN undefined_function OR undefined_table THEN
  NULL;
END $$;

\echo '測資建立完成'

-- @@G1 ───────────── G1：2FA 帳號沒許可時不能解除綁定 ─────────────
DO $$
DECLARE n int; msg text;
BEGIN
  BEGIN
    DELETE FROM auth.identities WHERE provider_id = 'zz-g1-google';
    RAISE EXCEPTION 'G1 失敗：沒許可竟能解除綁定';
  EXCEPTION WHEN others THEN
    msg := SQLERRM;
  END;
  IF msg NOT LIKE '%identity_change_requires_mfa%' THEN
    RAISE EXCEPTION 'G1 失敗：例外訊息應含 identity_change_requires_mfa，實得 %', msg;
  END IF;
  SELECT count(*) INTO n FROM auth.identities WHERE provider_id = 'zz-g1-google';
  IF n <> 1 THEN RAISE EXCEPTION 'G1 失敗：identity 應仍在，實得 % 筆', n; END IF;
  RAISE NOTICE 'PASS G1：2FA 帳號沒許可不能解除綁定，資料仍在';
END $$;

-- @@G2 ───────────── G2：unlink 許可只能用一次 ─────────────
DO $$
DECLARE n int; msg text := NULL;
BEGIN
  PERFORM pg_temp.zz_issue('00000000-0000-4000-8000-0000000000a2', 'unlink', 'discord');

  DELETE FROM auth.identities WHERE provider_id = 'zz-g2-d1';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'G2 失敗：有許可時第一筆應刪成功，實得 % 列', n; END IF;

  -- 許可用掉就刪（許可表不存在時視為 0）
  BEGIN
    EXECUTE $q$SELECT count(*) FROM private.identity_change_tickets
                WHERE user_id = '00000000-0000-4000-8000-0000000000a2' AND action = 'unlink'$q$ INTO n;
  EXCEPTION WHEN undefined_table THEN n := 0;
  END;
  IF n <> 0 THEN RAISE EXCEPTION 'G2 失敗：許可用過後應被刪除，剩 % 張', n; END IF;

  BEGIN
    DELETE FROM auth.identities WHERE provider_id = 'zz-g2-d2';
    RAISE EXCEPTION 'G2 失敗：第二筆竟被放行（許可被重複使用）';
  EXCEPTION WHEN others THEN
    msg := SQLERRM;
  END;
  IF msg NOT LIKE '%identity_change_requires_mfa%' THEN
    RAISE EXCEPTION 'G2 失敗：第二筆應被擋並含 identity_change_requires_mfa，實得 %', msg;
  END IF;
  SELECT count(*) INTO n FROM auth.identities WHERE provider_id = 'zz-g2-d2';
  IF n <> 1 THEN RAISE EXCEPTION 'G2 失敗：第二筆 identity 應仍在，實得 % 筆', n; END IF;
  RAISE NOTICE 'PASS G2：unlink 許可只能用一次';
END $$;

-- @@G3 ───────────── G3：2FA 帳號沒許可時不能綁定 ─────────────
DO $$
DECLARE msg text;
BEGIN
  BEGIN
    INSERT INTO auth.identities (provider_id, user_id, identity_data, provider)
    VALUES ('zz-g3-twitch', '00000000-0000-4000-8000-0000000000a3', '{}', 'twitch');
    RAISE EXCEPTION 'G3 失敗：沒許可竟能綁定';
  EXCEPTION WHEN others THEN
    msg := SQLERRM;
  END;
  IF msg NOT LIKE '%identity_change_requires_mfa%' THEN
    RAISE EXCEPTION 'G3 失敗：例外訊息應含 identity_change_requires_mfa，實得 %', msg;
  END IF;
  RAISE NOTICE 'PASS G3：2FA 帳號沒許可不能綁定';
END $$;

-- @@G4 ───────────── G4：過期的許可無效（另以有效許可作對照） ─────────────
DO $$
DECLARE msg text; n int;
BEGIN
  -- 對照：有效 link 許可可綁定
  PERFORM pg_temp.zz_issue('00000000-0000-4000-8000-0000000000a4', 'link', 'discord');
  INSERT INTO auth.identities (provider_id, user_id, identity_data, provider)
  VALUES ('zz-g4-discord', '00000000-0000-4000-8000-0000000000a4', '{}', 'discord');

  -- 過期許可：不得放行
  PERFORM pg_temp.zz_issue('00000000-0000-4000-8000-0000000000a4', 'link', 'twitch', true);
  BEGIN
    INSERT INTO auth.identities (provider_id, user_id, identity_data, provider)
    VALUES ('zz-g4-twitch', '00000000-0000-4000-8000-0000000000a4', '{}', 'twitch');
    RAISE EXCEPTION 'G4 失敗：過期許可竟能綁定';
  EXCEPTION WHEN others THEN
    msg := SQLERRM;
  END;
  IF msg NOT LIKE '%identity_change_requires_mfa%' THEN
    RAISE EXCEPTION 'G4 失敗：例外訊息應含 identity_change_requires_mfa，實得 %', msg;
  END IF;
  SELECT count(*) INTO n FROM auth.identities WHERE provider_id = 'zz-g4-twitch';
  IF n <> 0 THEN RAISE EXCEPTION 'G4 失敗：過期許可下不該寫入 identity，實得 % 筆', n; END IF;
  RAISE NOTICE 'PASS G4：過期許可無效（有效許可可綁定）';
END $$;

-- @@G5 ───────────── G5：沒開 2FA 的帳號照舊（無因子、只有 unverified 因子） ─────────────
DO $$
DECLARE u uuid; n int;
BEGIN
  FOREACH u IN ARRAY ARRAY['00000000-0000-4000-8000-0000000000a5'::uuid, '00000000-0000-4000-8000-0000000000a6'::uuid] LOOP
    INSERT INTO auth.identities (provider_id, user_id, identity_data, provider)
    VALUES ('zz-g5-' || u, u, '{}', 'google');
    DELETE FROM auth.identities WHERE provider_id = 'zz-g5-' || u;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n <> 1 THEN RAISE EXCEPTION 'G5 失敗：% 應能刪除剛綁定的 identity，實得 % 列', u, n; END IF;
  END LOOP;
  RAISE NOTICE 'PASS G5：沒有 verified 因子的帳號綁定／解除不受影響';
END $$;

-- @@G6 ───────────── G6：新註冊的第一筆 identity 不受影響 ─────────────
DO $$
DECLARE n int;
BEGIN
  INSERT INTO auth.users (id, email) VALUES ('00000000-0000-4000-8000-0000000000b6', 'zz-g6@example.invalid');
  INSERT INTO auth.identities (provider_id, user_id, identity_data, provider)
  VALUES ('zz-g6-google', '00000000-0000-4000-8000-0000000000b6', '{}', 'google');
  SELECT count(*) INTO n FROM auth.identities WHERE user_id = '00000000-0000-4000-8000-0000000000b6';
  IF n <> 1 THEN RAISE EXCEPTION 'G6 失敗：新使用者應有 1 筆 identity，實得 %', n; END IF;
  RAISE NOTICE 'PASS G6：新註冊第一筆 identity 成功';
END $$;

-- @@G7 ───────────── G7：刪除 2FA 帳號時一起刪 identities ─────────────
DO $$
DECLARE n int;
BEGIN
  DELETE FROM auth.users WHERE id = '00000000-0000-4000-8000-0000000000a7';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'G7 失敗：應刪掉 1 個使用者，實得 %', n; END IF;
  SELECT count(*) INTO n FROM auth.identities WHERE user_id = '00000000-0000-4000-8000-0000000000a7';
  IF n <> 0 THEN RAISE EXCEPTION 'G7 失敗：identities 應被 cascade 刪光，剩 % 筆', n; END IF;
  RAISE NOTICE 'PASS G7：刪除 2FA 帳號連帶刪 identities';
END $$;

-- @@G8 ───────────── G8：一般使用者不能自己發許可（anon 一併測） ─────────────
DO $$
DECLARE r text; ok boolean;
BEGIN
  FOREACH r IN ARRAY ARRAY['authenticated', 'anon'] LOOP
    ok := false;
    BEGIN
      EXECUTE format('set local role %I', r);
      PERFORM public.issue_identity_ticket('00000000-0000-4000-8000-0000000000a3', 'link', 'google');
    EXCEPTION WHEN insufficient_privilege THEN
      ok := true;
    WHEN undefined_function THEN
      EXECUTE 'reset role';
      RAISE EXCEPTION 'G8 失敗：public.issue_identity_ticket 尚不存在';
    END;
    EXECUTE 'reset role';
    IF NOT ok THEN RAISE EXCEPTION 'G8 失敗：% 竟能（或無法判定）呼叫 issue_identity_ticket', r; END IF;
  END LOOP;
  RAISE NOTICE 'PASS G8：authenticated／anon 呼叫 issue_identity_ticket 皆被拒（42501）';
END $$;

-- @@S1 ───────────── S1：沒過 2FA 看不到自己的投稿 ─────────────
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a8","role":"authenticated","aal":"aal1"}';
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.my_submissions();
  IF n <> 0 THEN RAISE EXCEPTION 'S1 失敗：有 2FA 但只有 aal1，應回 0 筆，實得 %', n; END IF;
  RAISE NOTICE 'PASS S1a：2FA 帳號 aal1 看不到自己的投稿';
END $$;

SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a8","role":"authenticated","aal":"aal2"}';
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.my_submissions();
  IF n < 1 THEN RAISE EXCEPTION 'S1 失敗：aal2 應至少 1 筆，實得 %', n; END IF;
  RAISE NOTICE 'PASS S1b：2FA 帳號 aal2 看得到自己的投稿（% 筆）', n;
END $$;
RESET ROLE;

-- @@S1c 對照：沒 2FA 的帳號 aal1 照舊看得到（行為不變）
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a9","role":"authenticated","aal":"aal1"}';
DO $$
DECLARE n int;
BEGIN
  SELECT count(*) INTO n FROM public.my_submissions();
  IF n < 1 THEN RAISE EXCEPTION 'S1c 失敗：沒 2FA 的帳號應至少 1 筆，實得 %', n; END IF;
  RAISE NOTICE 'PASS S1c：沒 2FA 的帳號 aal1 看得到自己的投稿（% 筆）', n;
END $$;
RESET ROLE;

ROLLBACK;

-- RLS 存取矩陣守門測試：鎖住 7 張表在 8 種身分下的 SELECT／INSERT／UPDATE／DELETE 結果。
-- 合併 policy、把 is_admin／has_verified_mfa／auth_is_aal2／auth_trust_level 搬到 private schema 之後，結果必須完全不變；改動前後都應全綠。
-- 執行：docker exec -i supabase_db_multi-stream psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/policy_access_matrix.sql
-- 整檔在一個交易內，結尾 ROLLBACK。有任何格子不符，最後一次 RAISE EXCEPTION 列出全部差異；全符則印 NOTICE PASS。
-- 每格 = 「S看到幾列,I是否可新增,U更新幾列,D刪除幾列」（只算 zz 測資列）；I/U/D 的 DML 都在子交易內執行後回滾，互不影響。
-- 呼叫函式一律不寫 schema 前綴（之後會搬到 private，由 search_path 解析）。

BEGIN;

-- ───────────── 身分測資 ─────────────
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-0000000000c1', 'zz-m-user@example.invalid'),
  ('00000000-0000-4000-8000-0000000000c2', 'zz-m-admin-mfa@example.invalid'),
  ('00000000-0000-4000-8000-0000000000c3', 'zz-m-admin-nomfa@example.invalid'),
  ('00000000-0000-4000-8000-0000000000c4', 'zz-m-mod-nomfa@example.invalid'),
  ('00000000-0000-4000-8000-0000000000c5', 'zz-m-mod-mfa@example.invalid');

-- 以 postgres 寫入（auth.role() 為空，user_profiles_protect_privileged 不會把 trust_level 洗成 new）
INSERT INTO public.user_profiles (supabase_auth_id, display_name, trust_level) VALUES
  ('00000000-0000-4000-8000-0000000000c1', 'zz user',      'new'),
  ('00000000-0000-4000-8000-0000000000c2', 'zz admin mfa', 'admin'),
  ('00000000-0000-4000-8000-0000000000c3', 'zz admin no',  'admin'),
  ('00000000-0000-4000-8000-0000000000c4', 'zz mod no',    'moderator'),
  ('00000000-0000-4000-8000-0000000000c5', 'zz mod mfa',   'moderator');

INSERT INTO auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at) VALUES
  (gen_random_uuid(), '00000000-0000-4000-8000-0000000000c2', 'totp', 'verified', now(), now()),
  (gen_random_uuid(), '00000000-0000-4000-8000-0000000000c5', 'totp', 'verified', now(), now());

-- ───────────── 各表測資：一筆公開可見、一筆不公開 ─────────────
INSERT INTO public.announcements (type, title, status, starts_at) VALUES
  ('announcement', 'zz 公開公告', 'published', now() - interval '1 day'),
  ('announcement', 'zz 草稿公告', 'draft',     now() - interval '1 day');

INSERT INTO public.song_videos (id, video_id, title, status) VALUES
  ('00000000-0000-4000-8000-0000000000d1', 'zzVidPub001', 'zz 公開歌回', 'published'),
  ('00000000-0000-4000-8000-0000000000d2', 'zzVidDraft1', 'zz 草稿歌回', 'draft');
INSERT INTO public.song_segments (video_ref, start_seconds, end_seconds, title) VALUES
  ('00000000-0000-4000-8000-0000000000d1', 0, 60, 'zz 公開片段'),
  ('00000000-0000-4000-8000-0000000000d2', 0, 60, 'zz 草稿片段');

INSERT INTO public.vtuber_categories (name, slug, status) VALUES
  ('zz-approved', 'zz-approved', 'approved'),
  ('zz-pending',  'zz-pending',  'pending');

-- 投稿：一筆屬於 user（submitted_by = 其 uid 字串）、一筆別人的
INSERT INTO public.vtuber_contributions (action, payload, status, submitted_by) VALUES
  ('add', '{"name":"zz own"}',   'pending',  '00000000-0000-4000-8000-0000000000c1'),
  ('add', '{"name":"zz other"}', 'approved', 'zz-someone');

-- 活動：公開（approved）、不公開（pending）、user 自己主辦且 pending
INSERT INTO public.vtuber_events (title, event_type, start_time, status, organizer_id) VALUES
  ('zz 公開活動', 'community', now(), 'approved', NULL),
  ('zz 待審活動', 'community', now(), 'pending',  NULL),
  ('zz 自辦待審', 'community', now(), 'pending',  '00000000-0000-4000-8000-0000000000c1');

-- 直播：SELECT policy 為 true，兩筆都公開（此表沒有「不公開」列）
INSERT INTO public.vtubers (id, name, nationality, slug) VALUES
  ('00000000-0000-4000-8000-0000000000e1', 'zz-matrix-vtuber', 'TW', 'zz-matrix-vtuber');
INSERT INTO public.vtuber_livestreams (vtuber_id, title, video_url, platform) VALUES
  ('00000000-0000-4000-8000-0000000000e1', 'zz 直播一', 'https://example.invalid/1', 'youtube'),
  ('00000000-0000-4000-8000-0000000000e1', 'zz 直播二', 'https://example.invalid/2', 'twitch');

\echo '測資建立完成'

-- ───────────── 矩陣 ─────────────
DO $$
DECLARE
  -- 身分：標籤|role|uid|aal（順序需與下方期望值的 8 格一致）
  idents text[] := ARRAY[
    'anon|anon||',
    'user|authenticated|00000000-0000-4000-8000-0000000000c1|aal1',
    'admin_mfa_aal1|authenticated|00000000-0000-4000-8000-0000000000c2|aal1',
    'admin_mfa_aal2|authenticated|00000000-0000-4000-8000-0000000000c2|aal2',
    'admin_nomfa_aal1|authenticated|00000000-0000-4000-8000-0000000000c3|aal1',
    'mod_nomfa_aal1|authenticated|00000000-0000-4000-8000-0000000000c4|aal1',
    'mod_mfa_aal1|authenticated|00000000-0000-4000-8000-0000000000c5|aal1',
    'mod_mfa_aal2|authenticated|00000000-0000-4000-8000-0000000000c5|aal2'];

  -- 表：{表名, 只算測資列的條件, INSERT 語句, 期望值(8 格以 ; 分隔，依 idents 順序)}；UPDATE／DELETE 語句由程式依條件產生
  tbls text[][] := ARRAY[
    ARRAY['announcements', $w$title like 'zz%'$w$,
      $i$insert into public.announcements (type, title, status) values ('announcement', 'zz ins', 'draft')$i$,
      '1,N,0,0;1,N,0,0;1,N,0,0;2,Y,2,2;1,N,0,0;1,N,0,0;1,N,0,0;1,N,0,0'],
    ARRAY['song_videos', $w$title like 'zz%'$w$,
      $i$insert into public.song_videos (video_id, title, status) values ('zzVidIns001', 'zz ins', 'draft')$i$,
      '1,N,0,0;1,N,0,0;1,N,0,0;2,Y,2,2;1,N,0,0;1,N,0,0;1,N,0,0;1,N,0,0'],
    ARRAY['song_segments', $w$title like 'zz%'$w$,
      $i$insert into public.song_segments (video_ref, start_seconds, end_seconds, title) values ('00000000-0000-4000-8000-0000000000d2', 0, 10, 'zz ins')$i$,
      '1,N,0,0;1,N,0,0;1,N,0,0;2,Y,2,2;1,N,0,0;1,N,0,0;1,N,0,0;1,N,0,0'],
    ARRAY['vtuber_categories', $w$name like 'zz%'$w$,
      $i$insert into public.vtuber_categories (name, slug, status) values ('zz-ins', 'zz-ins', 'pending')$i$,
      '1,N,0,0;1,N,0,0;1,N,0,0;2,Y,2,2;1,N,0,0;1,N,0,0;1,N,0,0;1,N,0,0'],
    ARRAY['vtuber_contributions', $w$payload->>'name' like 'zz%'$w$,
      $i$insert into public.vtuber_contributions (action, payload, status) values ('add', '{"name":"zz ins"}', 'pending')$i$,
      '0,N,0,0;1,N,0,0;0,N,0,0;2,N,2,0;2,N,2,0;2,N,2,0;0,N,0,0;2,N,2,0'],
    ARRAY['vtuber_events', $w$title like 'zz%'$w$,
      $i$insert into public.vtuber_events (title, event_type, start_time, status) values ('zz ins', 'community', now(), 'pending')$i$,
      '1,N,0,0;1,N,0,0;0,N,0,0;3,Y,3,3;3,Y,3,3;3,Y,3,3;0,N,0,0;3,Y,3,3'],
    ARRAY['vtuber_livestreams', $w$title like 'zz%'$w$,
      $i$insert into public.vtuber_livestreams (vtuber_id, title, video_url, platform) values ('00000000-0000-4000-8000-0000000000e1', 'zz ins', 'https://example.invalid/x', 'youtube')$i$,
      '2,N,0,0;2,N,0,0;0,N,0,0;2,Y,2,2;2,Y,2,2;2,Y,2,2;0,N,0,0;2,Y,2,2']
  ];

  ident text; parts text[]; t_name text; t_where text; t_ins text; expect text[];
  i int; j int;
  cur_s int; cur_i text; cur_u int; cur_d int; n int;
  got text; want text;
  diffs text := '';
  report text;
  upd_col text;
BEGIN
  FOR j IN 1 .. array_length(tbls, 1) LOOP
    t_name := tbls[j][1]; t_where := tbls[j][2]; t_ins := tbls[j][3];
    expect := string_to_array(tbls[j][4], ';');
    -- UPDATE 用「把某欄設成自己」，不改資料也會經過 RLS 與觸發器
    upd_col := CASE t_name WHEN 'vtuber_categories' THEN 'name' WHEN 'vtuber_contributions' THEN 'action' ELSE 'title' END;
    report := '';

    FOR i IN 1 .. array_length(idents, 1) LOOP
      ident := idents[i];
      parts := string_to_array(ident, '|');

      -- 切換身分（SET LOCAL 在整個 DO 內有效；每格結束時 reset）
      PERFORM set_config('request.jwt.claims',
        CASE WHEN parts[1] = 'anon' THEN '{"role":"anon"}'
             ELSE json_build_object('sub', parts[3], 'role', parts[2], 'aal', parts[4])::text END, true);
      EXECUTE format('set local role %I', parts[2]);

      EXECUTE format('select count(*) from public.%I where %s', t_name, t_where) INTO cur_s;

      -- INSERT：RLS 擋下（42501）記 N；成功記 Y；子交易一律回滾
      cur_i := 'N';
      BEGIN
        EXECUTE t_ins;
        cur_i := 'Y';
        RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = 'zz_rollback';
      EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
                WHEN insufficient_privilege THEN cur_i := 'N';
      END;

      -- UPDATE：影響列數；RLS 沒放行的列不會被算到
      cur_u := 0;
      BEGIN
        EXECUTE format('update public.%I set %I = %I where %s', t_name, upd_col, upd_col, t_where);
        GET DIAGNOSTICS n = ROW_COUNT; cur_u := n;
        RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = 'zz_rollback';
      EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
                WHEN insufficient_privilege THEN cur_u := 0;
      END;

      -- DELETE
      cur_d := 0;
      BEGIN
        EXECUTE format('delete from public.%I where %s', t_name, t_where);
        GET DIAGNOSTICS n = ROW_COUNT; cur_d := n;
        RAISE EXCEPTION USING ERRCODE = 'ZZ001', MESSAGE = 'zz_rollback';
      EXCEPTION WHEN SQLSTATE 'ZZ001' THEN NULL;
                WHEN insufficient_privilege THEN cur_d := 0;
      END;

      EXECUTE 'reset role';
      PERFORM set_config('request.jwt.claims', '', true);

      got  := cur_s || ',' || cur_i || ',' || cur_u || ',' || cur_d;
      want := expect[i];
      report := report || format(E'\n    %-18s %s', parts[1], got);
      IF got IS DISTINCT FROM want THEN
        diffs := diffs || format(E'\n  %s × %s：期望 %s，實得 %s', t_name, parts[1], want, got);
      END IF;
    END LOOP;

    RAISE NOTICE E'%（S,I,U,D）%', t_name, report;
  END LOOP;

  IF diffs <> '' THEN
    RAISE EXCEPTION E'存取矩陣有 % 格不符：%', (length(diffs) - length(replace(diffs, E'\n', ''))), diffs;
  END IF;
  RAISE NOTICE 'PASS 存取矩陣：7 表 × 8 身分 全數符合';
END $$;

ROLLBACK;

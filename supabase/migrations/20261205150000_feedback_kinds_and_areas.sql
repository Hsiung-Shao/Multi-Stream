-- 意見回饋改版：回饋類型多一個「使用體驗」(experience)、回報分類與送出時狀況的欄位、已知問題影響範圍補三項
--
-- 新欄位全部可空：舊資料與舊快取頁面送出的回饋不受影響。'ui' 類型保留（舊資料與舊頁面仍會用到）。
-- 舊問卷欄位 usage_time／usage_duration／nps_score 不刪（新表單不再收，後台照舊顯示）。
-- content 維持 NOT NULL：使用體驗可以只給分數，沒寫文字時存空字串（/api/feedback/submit 會把 public_notice 壓成 false）。
-- 公開狀態頁 /status 仍只讀 content／status／created_at，新欄位一律不公開。RLS 與授權不變。
--
-- 區域代碼要與 functions/lib/feedback-fields.js、src/features/feedback/feedbackFields.ts 一致（有測試比對）。
--
-- 部署順序：先套這支 migration，再部署 Pages。反過來時回饋仍送得出去（/api/feedback/submit 去掉缺的欄位重送，
--   「使用體驗」改記成 other），但分類資訊不會留下；後台的回饋統計與新篩選會查詢失敗；
--   已知問題選新的影響範圍（player／songs／account）會存不進去。
--
-- 這支可以重跑。
--
-- 回滾（先部署回舊版程式，再跑下列 SQL；experience 的資料會改成 other）：
--   update public.feedbacks set feedback_type = 'other' where feedback_type = 'experience';
--   alter table public.feedbacks drop constraint feedbacks_feedback_type_check;
--   alter table public.feedbacks add constraint feedbacks_feedback_type_check
--     check (feedback_type in ('bug', 'feature', 'ui', 'other'));
--   alter table public.feedbacks drop column area, drop column frequency, drop column use_case,
--     drop column liked_areas, drop column stuck_areas, drop column page, drop column canvas_summary;
--   update public.known_issues set areas = array_remove(array_remove(array_remove(areas, 'player'), 'songs'), 'account');
--   alter table public.known_issues drop constraint known_issues_areas_check;
--   alter table public.known_issues add constraint known_issues_areas_check
--     check (areas <@ array['canvas', 'youtube', 'twitch', 'chat', 'schedule', 'favorites', 'other']::text[]);

set local lock_timeout = '5s';

alter table public.feedbacks drop constraint if exists feedbacks_feedback_type_check;
alter table public.feedbacks add constraint feedbacks_feedback_type_check
  check (feedback_type in ('bug', 'feature', 'ui', 'other', 'experience'));

alter table public.feedbacks
  add column if not exists area text,
  add column if not exists frequency text,
  add column if not exists use_case text,
  add column if not exists liked_areas text[],
  add column if not exists stuck_areas text[],
  add column if not exists page text,
  add column if not exists canvas_summary text;

alter table public.feedbacks
  drop constraint if exists feedbacks_area_check,
  drop constraint if exists feedbacks_frequency_check,
  drop constraint if exists feedbacks_use_case_len,
  drop constraint if exists feedbacks_liked_areas_check,
  drop constraint if exists feedbacks_stuck_areas_check,
  drop constraint if exists feedbacks_page_len,
  drop constraint if exists feedbacks_canvas_summary_len;

alter table public.feedbacks
  add constraint feedbacks_area_check check (
    area in ('canvas', 'player', 'chat', 'schedule', 'favorites', 'songs', 'account', 'other')
  ),
  add constraint feedbacks_frequency_check check (frequency in ('always', 'sometimes', 'once')),
  add constraint feedbacks_use_case_len check (char_length(use_case) <= 1000),
  add constraint feedbacks_liked_areas_check check (
    cardinality(liked_areas) <= 8
    and liked_areas <@ array['canvas', 'player', 'chat', 'schedule', 'favorites', 'songs', 'account', 'other']::text[]
  ),
  add constraint feedbacks_stuck_areas_check check (
    cardinality(stuck_areas) <= 8
    and stuck_areas <@ array['canvas', 'player', 'chat', 'schedule', 'favorites', 'songs', 'account', 'other']::text[]
  ),
  add constraint feedbacks_page_len check (char_length(page) <= 60),
  add constraint feedbacks_canvas_summary_len check (char_length(canvas_summary) <= 120);

comment on column public.feedbacks.area is '回報問題：哪裡出問題。不公開。';
comment on column public.feedbacks.frequency is '回報問題：多常發生（always／sometimes／once）。不公開。';
comment on column public.feedbacks.use_case is '建議功能：什麼時候會用到。不公開。';
comment on column public.feedbacks.liked_areas is '使用體驗：哪裡好用。不公開。';
comment on column public.feedbacks.stuck_areas is '使用體驗：哪裡卡卡的。不公開。';
comment on column public.feedbacks.page is '送出時所在頁面（只到頁面種類，不含頻道或人名）。不公開。';
comment on column public.feedbacks.canvas_summary is '送出時畫布上各平台的路數，如 twitch:2,youtube:1（不含頻道名稱）。不公開。';

-- 已知問題影響範圍：補上和回報表單一致的 player／songs／account；youtube、twitch 保留
alter table public.known_issues drop constraint if exists known_issues_areas_check;
alter table public.known_issues add constraint known_issues_areas_check check (
  areas <@ array['canvas', 'player', 'youtube', 'twitch', 'chat', 'schedule', 'favorites', 'songs', 'account', 'other']::text[]
);

// 意見回饋的固定選項值。
// 要和 supabase/migrations/20261205194251_feedback_kinds_and_areas.sql 的 CHECK、
// 以及前端 src/features/feedback/feedbackFields.ts 一致（tests/functions/feedbackFields.test.ts 比對）。

/** 'ui' 是舊表單的類型：新表單不再送，還開著舊版網頁的人照收 */
export const FEEDBACK_TYPES = ['bug', 'feature', 'experience', 'other', 'ui'];
export const FEEDBACK_AREAS = ['canvas', 'player', 'chat', 'schedule', 'favorites', 'songs', 'account', 'other'];
export const FEEDBACK_FREQUENCIES = ['always', 'sometimes', 'once'];
export const FEEDBACK_SOURCES = ['discord', 'google', 'friends', 'bahamut', 'instagram', 'threads', 'other'];

export const CONTENT_MAX_LEN = 5000;
export const USE_CASE_MAX_LEN = 1000;
export const PAGE_MAX_LEN = 60;
export const CANVAS_SUMMARY_MAX_LEN = 120;

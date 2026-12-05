// 意見回饋的固定選項值（前台表單與管理後台共用）。
// 要和 supabase/migrations/20261205150000_feedback_kinds_and_areas.sql 的 CHECK、
// 以及 functions/lib/feedback-fields.js 一致（tests/functions/feedbackFields.test.ts 比對）。

/** 新表單的四種類型；資料庫另有舊表單的 'ui' */
export const FEEDBACK_KINDS = ['bug', 'feature', 'experience', 'other'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_AREAS = ['canvas', 'player', 'chat', 'schedule', 'favorites', 'songs', 'account', 'other'] as const;
export type FeedbackArea = (typeof FEEDBACK_AREAS)[number];

export const FEEDBACK_FREQUENCIES = ['always', 'sometimes', 'once'] as const;
export type FeedbackFrequency = (typeof FEEDBACK_FREQUENCIES)[number];

export const FEEDBACK_SOURCES = ['discord', 'google', 'friends', 'bahamut', 'instagram', 'threads', 'other'] as const;

export const FEEDBACK_RATINGS = [1, 2, 3, 4, 5] as const;

export const CONTENT_MAX_LEN = 5000;
export const USE_CASE_MAX_LEN = 1000;
export const PAGE_MAX_LEN = 60;
export const CANVAS_SUMMARY_MAX_LEN = 120;

/** 公開開關的預設值：回報與建議預設公開，使用體驗與其他意見預設不公開 */
export const DEFAULT_PUBLISH: Record<FeedbackKind, boolean> = { bug: true, feature: true, experience: false, other: false };

export const isFeedbackArea = (v: unknown): v is FeedbackArea => (FEEDBACK_AREAS as readonly unknown[]).includes(v);

/**
 * 回報表單的區域對不對得上已知問題的影響範圍。
 * 已知問題另有 youtube／twitch（表單上併在「播放器」）；「其他」太廣，不提示。
 */
export function issueMatchesArea(issueAreas: readonly string[], area: FeedbackArea): boolean {
    if (area === 'other') return false;
    return issueAreas.some((a) => a === area || (area === 'player' && (a === 'youtube' || a === 'twitch')));
}

/** 回報的區域 → 建立已知問題時預帶的影響範圍 */
export const issueAreasFor = (area: string | null | undefined): FeedbackArea[] => (isFeedbackArea(area) ? [area] : []);

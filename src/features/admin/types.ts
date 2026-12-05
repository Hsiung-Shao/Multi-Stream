// read／processing／fixed 會公開在 /status（僅限 public_notice）；unread（站方未看過）與 archived 不公開（migration 20261008062610）
// processed 是舊後台寫入的值（migration 相容、不轉換資料），等同 fixed：顯示成「已修正」、公開頁輸出成 fixed，但不再提供選擇
export type SelectableFeedbackStatus = 'unread' | 'read' | 'processing' | 'fixed' | 'archived';
export type FeedbackStatus = SelectableFeedbackStatus | 'processed';

import type { FeedbackArea, FeedbackFrequency } from '../feedback/feedbackFields';

export type FeedbackType = 'bug' | 'feature' | 'experience' | 'other' | 'ui';

export interface FeedbackRecord {
    id: string;
    created_at: string;
    /** 'ui' 只有舊表單會送 */
    feedback_type: FeedbackType;
    /** 使用體驗可以是空字串（只給分數） */
    content: string;
    source: string | null;
    usage_time: string[] | null;
    usage_duration: string | null;
    rating: number | null;
    nps_score: number | null;
    user_agent: string | null;
    screen_resolution: string | null;
    window_size: string | null;
    theme: string | null;
    app_version: string | null;
    status: FeedbackStatus;
    admin_notes: string | null;
    /** 送出時表單已告知會公開：true 且未封存的回報會出現在 /status */
    public_notice?: boolean;
    /** 登入後送出才有；後台只顯示已登入／匿名 */
    user_id?: string | null;
    // 以下欄位由 migration 20261205194251 加入，舊資料是 null
    area?: FeedbackArea | null;
    frequency?: FeedbackFrequency | null;
    use_case?: string | null;
    liked_areas?: FeedbackArea[] | null;
    stuck_areas?: FeedbackArea[] | null;
    /** 送出時的頁面種類（feedbackPageKind） */
    page?: string | null;
    /** 畫布各平台路數，如 'twitch:2,youtube:1' */
    canvas_summary?: string | null;
}

export interface FeedbackFilter {
    feedbackType?: string;
    /** 資料庫狀態；另有 'open'＝未解決（未讀、已讀、處理中） */
    status?: string;
    /** 問題發生的地方；使用體驗勾在好用／卡住的也算 */
    area?: FeedbackArea;
    frequency?: FeedbackFrequency;
    /** 送出時有沒有開公開 */
    publicNotice?: boolean;
    dateFrom?: string;
    dateTo?: string;
    /** 內容關鍵字(ilike 模糊比對) */
    search?: string;
    /** 只顯示有評分或 NPS 的回饋(評分/NPS 分頁用) */
    hasScore?: boolean;
    page: number;
    pageSize: number;
}

export interface FeedbackStats {
    total: number;
    unread: number;
    byType: Record<string, number>;
    byStatus: Record<string, number>;
    avgRating: number | null;
    avgNps: number | null;
    /** NPS 標準分數:(推薦者 9-10 − 批評者 0-6) / 有 NPS 樣本數 × 100,範圍 -100~100 */
    npsScore: number | null;
    /** 近 7 日新增回饋數 */
    last7Days: number;
    /** 近 30 日每日回饋數(含 0 的日期,由舊到新;date 為本地 YYYY-MM-DD) */
    byDay: { date: string; count: number }[];
    /** 評分分布,index 0~4 對應 1~5 分 */
    ratingDist: number[];
    /** NPS 分布,index 0~10 對應 0~10 分 */
    npsDist: number[];
    /** 使用體驗類型的筆數、其中有寫文字的筆數 */
    experienceCount: number;
    experienceWithText: number;
    /** 怎麼知道本站（多到少） */
    sourceDist: { source: string; count: number }[];
    /** 使用體驗勾的「好用」「卡住」次數，每個地方一列 */
    areaSentiment: { area: FeedbackArea; liked: number; stuck: number }[];
    /** 還沒修好的問題回報 */
    openBugs: number;
    openBugsByArea: { area: FeedbackArea; count: number }[];
}

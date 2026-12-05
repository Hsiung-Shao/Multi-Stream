import type { FeedbackArea, FeedbackFrequency, FeedbackKind } from './feedbackFields';

/** 送到 /api/feedback/submit 的內容；各類型只帶自己的欄位 */
export interface FeedbackPayload {
    feedbackType: FeedbackKind;
    /** 使用體驗可以是空字串 */
    content: string;
    /** 公開開關開著且有文字：後端只公開帶這個旗標的回報 */
    publicNotice: boolean;

    // 回報問題
    area?: FeedbackArea;
    frequency?: FeedbackFrequency;
    // 建議功能
    useCase?: string;
    // 使用體驗
    rating?: number;
    likedAreas?: FeedbackArea[];
    stuckAreas?: FeedbackArea[];
    source?: string;

    // 一起送出的資訊（表單上看得到，不公開）
    userAgent: string;
    screenResolution: string;
    windowSize: string;
    theme: string;
    version: string;
    page: string;
    canvasSummary?: string;
}

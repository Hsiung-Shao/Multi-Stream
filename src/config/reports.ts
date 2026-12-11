// 資料報告清單（單一來源）：/reports 索引頁、測試都讀這份。新增報告＝加一列＋routes.ts PAGE_PATHS＋App SEO case＋seo-meta＋sitemap。
// 卡片文案在 reports namespace 的 index.<page>.title／index.<page>.desc；新的排前面。
export const REPORTS = [
    { page: 'reportSubscriberGrowth', datePublished: '2026-11-26', period: '2026-10-01 – 2026-11-24' },
    { page: 'reportDebutTrends', datePublished: '2026-11-26', period: '2017 – 2026-09' },
    { page: 'reportStreamHours', datePublished: '2026-11-26', period: '2026-10-01 – 2026-11-24' },
] as const;

export type ReportPage = (typeof REPORTS)[number]['page'];

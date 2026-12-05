/**
 * Feedback 相關的共用顯示設定(類型/狀態的 label 與配色)與小工具。
 * 原本重複散落在 AdminDashboard / FeedbackTable / FeedbackDetail,統一收斂到這裡。
 *
 * 注意:admin 後台恆為深色(useAppliedTheme 強制),因此語意強調色
 * 使用 Tailwind 調色盤的 400 系即可,不會有淺色底對比問題。
 */

import { Bug, Lightbulb, Palette, HelpCircle, Smile } from 'lucide-react';
import { feedbackPageGroup, parseCanvasSummary, type FeedbackPageGroup } from '../../feedback/feedbackContext';
import type { FeedbackFrequency } from '../../feedback/feedbackFields';
import { ISSUE_AREA_LABEL } from '../hooks/useAdminKnownIssues';
import type { IssueArea } from '../../status/api';
import type { FeedbackRecord, FeedbackStatus, FeedbackType, SelectableFeedbackStatus } from '../types';

export const TYPE_CONFIG: Record<FeedbackType, { label: string; icon: typeof Bug; color: string }> = {
    bug: { label: '回報問題', icon: Bug, color: 'text-red-400' },
    feature: { label: '建議功能', icon: Lightbulb, color: 'text-amber-400' },
    experience: { label: '使用體驗', icon: Smile, color: 'text-primary-text' },
    other: { label: '其他意見', icon: HelpCircle, color: 'text-muted-foreground' },
    ui: { label: 'UI/UX（舊表單）', icon: Palette, color: 'text-violet-400' },
};

/**
 * 查對照表，查不到回原字串。回饋欄位是匿名使用者送來的：直接 map[key] 時，
 * '__proto__' 這類字串會查到原型上的物件，React 畫它會丟例外、整個後台白頁。
 */
export const labelOf = (map: Record<string, string>, key: string) => (Object.prototype.hasOwnProperty.call(map, key) ? map[key] : key);

/** 回饋的地方與已知問題的影響範圍是同一組名稱 */
export const areaLabel = (area: string) => labelOf(ISSUE_AREA_LABEL as Record<IssueArea, string>, area);

export const FREQUENCY_LABEL: Record<FeedbackFrequency, string> = {
    always: '每次都會',
    sometimes: '偶爾',
    once: '只發生過一次',
};

export const SOURCE_LABEL: Record<string, string> = {
    discord: 'Discord', google: 'Google', friends: '朋友推薦',
    bahamut: '巴哈姆特', instagram: 'Instagram', threads: 'Threads', other: '其他',
};

const PAGE_LABEL: Record<FeedbackPageGroup, string> = {
    home: '首頁', canvas: '畫布', schedule: '開台週表', songs: '歌單',
    status: '服務狀態', settings: '設定', instructions: '教學', other: '其他頁面',
};

export const pageLabel = (page: string) => PAGE_LABEL[feedbackPageGroup(page)];

/** 送出時畫布上的直播；沒有 page（舊資料）時回 null */
export function canvasText(record: Pick<FeedbackRecord, 'page' | 'canvas_summary'>): string | null {
    const canvas = parseCanvasSummary(record.canvas_summary);
    if (canvas) return `${canvas.total} 路直播（${canvas.parts.join('、')}）`;
    return record.page ? '沒有直播' : null;
}

export const NO_TEXT_LABEL = '（只給分數，沒寫文字）';

type StatusConf = { label: string; bg: string; text: string; dot: string };
const FIXED_CONF: StatusConf = { label: '已修正', bg: 'bg-emerald-500/10', text: 'text-emerald-400', dot: 'bg-emerald-400' };

/** 所有可能出現在資料庫的狀態（含舊值 processed，顯示同「已修正」） */
export const STATUS_CONFIG: Record<FeedbackStatus, StatusConf> = {
    unread: { label: '未讀', bg: 'bg-orange-500/10', text: 'text-orange-400', dot: 'bg-orange-400' },
    read: { label: '已讀', bg: 'bg-blue-500/10', text: 'text-blue-400', dot: 'bg-blue-400' },
    processing: { label: '處理中', bg: 'bg-amber-500/10', text: 'text-amber-400', dot: 'bg-amber-400' },
    fixed: FIXED_CONF,
    processed: FIXED_CONF,
    archived: { label: '封存', bg: 'bg-muted', text: 'text-muted-foreground', dot: 'bg-muted-foreground' },
};

/** 下拉選單可選的狀態（不提供舊值 processed） */
export const STATUS_OPTIONS: SelectableFeedbackStatus[] = ['unread', 'read', 'processing', 'fixed', 'archived'];

/** 舊值 processed 視同 fixed（下拉選單與「是否有變更」都用這個比較） */
export function normalizeFeedbackStatus(s: FeedbackStatus): SelectableFeedbackStatus {
    return s === 'processed' ? 'fixed' : s;
}

/** 滿意度星號 */
export const stars = (rating: number) => `${'★'.repeat(rating)}${'☆'.repeat(Math.max(0, 5 - rating))}`;

export function timeAgo(dateStr: string): string {
    const now = Date.now();
    const date = new Date(dateStr).getTime();
    const diff = now - date;
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return '剛剛';
    if (mins < 60) return `${mins} 分鐘前`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours} 小時前`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days} 天前`;
    return new Date(dateStr).toLocaleDateString('zh-TW');
}

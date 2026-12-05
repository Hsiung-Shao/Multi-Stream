// 沒送出的回饋草稿：關掉視窗後保留到分頁關閉（sessionStorage，不跨分頁、不上傳）。

import {
    FEEDBACK_AREAS, FEEDBACK_FREQUENCIES, FEEDBACK_KINDS, FEEDBACK_SOURCES, CONTENT_MAX_LEN, USE_CASE_MAX_LEN,
    DEFAULT_PUBLISH, isFeedbackArea, type FeedbackArea, type FeedbackFrequency, type FeedbackKind,
} from './feedbackFields';

export const FEEDBACK_DRAFT_KEY = 'feedbackDraft';

export interface FeedbackDraft {
    kind: FeedbackKind;
    area: FeedbackArea | '';
    frequency: FeedbackFrequency | '';
    content: string;
    useCase: string;
    /** 0＝還沒給分（不預選，避免灌高平均） */
    rating: number;
    liked: FeedbackArea[];
    stuck: FeedbackArea[];
    source: string;
    /** 使用者撥過的公開開關，按類型記；沒撥過的用類型預設 */
    publish: Partial<Record<FeedbackKind, boolean>>;
}

export const emptyDraft = (): FeedbackDraft => ({
    kind: 'bug', area: '', frequency: '', content: '', useCase: '', rating: 0, liked: [], stuck: [], source: '', publish: {},
});

/**
 * 換類型。文字會跟著走：是在「不公開」的狀態下寫的，換到預設公開的類型也維持不公開，要公開得自己打開。
 */
export function changeKind(draft: FeedbackDraft, kind: FeedbackKind): FeedbackDraft {
    if (kind === draft.kind) return draft;
    const writtenPrivately = !!draft.content.trim() && !(draft.publish[draft.kind] ?? DEFAULT_PUBLISH[draft.kind]);
    return { ...draft, kind, publish: writtenPrivately ? { ...draft.publish, [kind]: false } : draft.publish };
}

/** 有沒有值得帶回來的內容：只切過類型或點過區域不算 */
export const hasDraftContent = (d: FeedbackDraft) =>
    !!(d.content.trim() || d.useCase.trim() || d.rating || d.liked.length || d.stuck.length);

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | '' => ((list as readonly unknown[]).includes(v) ? (v as T) : '');
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const areas = (v: unknown) => (Array.isArray(v) ? FEEDBACK_AREAS.filter((a) => v.includes(a)) : []);

function parseDraft(raw: string): FeedbackDraft | null {
    const v = JSON.parse(raw) as Record<string, unknown> | null;
    if (!v || typeof v !== 'object') return null;
    const publish: FeedbackDraft['publish'] = {};
    const saved = (v.publish ?? {}) as Record<string, unknown>;
    for (const kind of FEEDBACK_KINDS) if (typeof saved[kind] === 'boolean') publish[kind] = saved[kind] as boolean;
    return {
        kind: oneOf(FEEDBACK_KINDS, v.kind) || 'bug',
        area: isFeedbackArea(v.area) ? v.area : '',
        frequency: oneOf(FEEDBACK_FREQUENCIES, v.frequency),
        content: text(v.content, CONTENT_MAX_LEN),
        useCase: text(v.useCase, USE_CASE_MAX_LEN),
        rating: typeof v.rating === 'number' && [1, 2, 3, 4, 5].includes(v.rating) ? v.rating : 0,
        liked: areas(v.liked),
        stuck: areas(v.stuck),
        source: oneOf(FEEDBACK_SOURCES, v.source),
        publish,
    };
}

export function loadDraft(): FeedbackDraft | null {
    try {
        const raw = sessionStorage.getItem(FEEDBACK_DRAFT_KEY);
        const draft = raw ? parseDraft(raw) : null;
        return draft && hasDraftContent(draft) ? draft : null;
    } catch {
        return null;
    }
}

/** 沒有內容就移除（刪光文字之後不該再帶回舊草稿） */
export function saveDraft(draft: FeedbackDraft): void {
    try {
        if (hasDraftContent(draft)) sessionStorage.setItem(FEEDBACK_DRAFT_KEY, JSON.stringify(draft));
        else sessionStorage.removeItem(FEEDBACK_DRAFT_KEY);
    } catch { /* 隱私模式或容量滿：只是不保留草稿 */ }
}

/**
 * 送出成功後清掉草稿。送出中關掉視窗又重開、改了內容的話，儲存的草稿已經不是送出的那份，要留著。
 */
export function clearSentDraft(sent: FeedbackDraft): void {
    try {
        if (sessionStorage.getItem(FEEDBACK_DRAFT_KEY) === JSON.stringify(sent)) sessionStorage.removeItem(FEEDBACK_DRAFT_KEY);
    } catch { /* ignore */ }
}

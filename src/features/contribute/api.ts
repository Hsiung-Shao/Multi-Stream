// 投稿 VTuber 與資料回報的前端 API（後端：functions/api/vtuber/*、functions/api/report.js）。
// 一律帶逾時（memory error_client_fetch_needs_timeout）；錯誤轉成 SubmitError（code 對應 i18n contribute.error.*）。
import { authHeaders } from '../auth/authStore';
import { track } from '../../utils/analytics';

const TIMEOUT_MS = 15_000;

export class SubmitError extends Error {
    constructor(
        public code: string,
        public status: number,
        public data: Record<string, unknown> | null = null,
    ) {
        super(code);
        this.name = 'SubmitError';
    }
}

async function requestJson<T>(path: string, init: RequestInit = {}, signal?: AbortSignal): Promise<T> {
    // 已登入就帶權杖：投稿記到帳號、改用帳號限流
    const auth = init.method === 'POST' ? await authHeaders() : {};
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort);
    let res: Response;
    try {
        res = await fetch(path, {
            ...init,
            signal: controller.signal,
            headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...auth, ...(init.headers || {}) },
        });
    } catch (e) {
        if (signal?.aborted) throw e;
        throw new SubmitError((e as Error)?.name === 'AbortError' ? 'timeout' : 'network', 0);
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
    }
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok || data?.ok === false) {
        throw new SubmitError(typeof data?.error === 'string' ? data.error : `http_${res.status}`, res.status, data);
    }
    return data as T;
}

export interface LookedUpChannel {
    channelId: string;
    title: string | null;
    avatarUrl: string | null;
    handle: string | null;
}

export interface ChannelLookupResult {
    channel: LookedUpChannel;
    /** 已經在週表上（有個人頁） */
    exists: { name: string; slug: string } | null;
    /** 已有人推薦、待審中 */
    pending: boolean;
}

export function lookupChannel(url: string, signal?: AbortSignal): Promise<ChannelLookupResult> {
    return requestJson<ChannelLookupResult>(`/api/vtuber/channel-lookup?url=${encodeURIComponent(url)}`, {}, signal);
}

export type AffiliationType = 'personal' | 'agency' | 'circle';

export interface ContributionInput {
    youtubeUrl: string;
    name: string;
    nationality: string;
    nationalityEvidenceUrl?: string;
    /** groupUrl：新團體的官網或 X（選填） */
    affiliation: { type: AffiliationType; groupName?: string; groupUrl?: string };
    bio?: string;
    avatarUrl?: string;
    subscriberCount?: string;
    socials: { x?: string; facebook?: string; instagram?: string; twitch?: string };
    note?: string;
    contact?: string;
    turnstileToken: string | null;
}

export async function submitContribution(input: ContributionInput): Promise<{ ok: true; id: string | null }> {
    const result = await requestJson<{ ok: true; id: string | null }>('/api/vtuber/contribute', { method: 'POST', body: JSON.stringify(input) });
    if (result?.ok) track.contributeSubmit('vtuber');
    return result;
}

export type SchedulePlatform = 'youtube' | 'twitch';

/** 週表投稿的一列：日期與時間以台北時間解讀（與後端 functions/lib/schedule-submit.js 一致） */
export interface ScheduleEntryInput {
    /** YYYY-MM-DD */
    date: string;
    /** HH:MM */
    time: string;
    title: string;
    platform: SchedulePlatform;
}

export interface ScheduleEntriesInput {
    vtuberId: string;
    entries: ScheduleEntryInput[];
    note?: string;
    contact?: string;
    turnstileToken: string | null;
}

/** 投稿某位 VTuber 的本週週表（/api/schedule/entries；後台核准後才出現在週表） */
export async function submitScheduleEntries(input: ScheduleEntriesInput): Promise<{ ok: true; id: string | null }> {
    const result = await requestJson<{ ok: true; id: string | null }>('/api/schedule/entries', { method: 'POST', body: JSON.stringify(input) });
    if (result?.ok) track.contributeSubmit('schedule');
    return result;
}

export type ReportKind = 'vtuber_info' | 'stream' | 'roster' | 'missing_vtuber';

/** 「補充資料」可填的欄位（與後端 SUGGESTED_KEYS 一致，functions/lib/vtuber-submit.js） */
export const SUGGESTED_FIELDS = ['x', 'facebook', 'instagram', 'youtube', 'twitch', 'bio'] as const;
export type SuggestedField = (typeof SUGGESTED_FIELDS)[number];
export type ReportSuggested = Partial<Record<SuggestedField, string>>;

export interface ReportInput {
    kind: ReportKind;
    reasons: string[];
    /** 只有勾「補充資料」（add_info）時送出 */
    suggested?: ReportSuggested;
    vtuberId?: string;
    groupId?: string;
    stream?: { platform: 'youtube' | 'twitch'; externalId: string };
    description?: string;
    sourceUrls?: string[];
    contact?: string;
    pageUrl?: string;
    turnstileToken: string | null;
}

export async function submitReport(input: ReportInput): Promise<{ ok: true }> {
    const result = await requestJson<{ ok: true }>('/api/report', { method: 'POST', body: JSON.stringify(input) });
    if (result?.ok) track.reportSubmit(input.kind);
    return result;
}

/** 與後端 REPORT_REASONS_BY_KIND 相同（functions/lib/vtuber-submit.js） */
export const REPORT_REASONS: Record<ReportKind, string[]> = {
    vtuber_info: ['name', 'group', 'nationality', 'graduated', 'channel_link', 'not_vtuber', 'add_info', 'other'],
    stream: ['wrong_time', 'cancelled', 'duplicate', 'other'],
    roster: ['missing_member', 'wrong_member', 'graduated', 'other'],
    missing_vtuber: ['other'],
};

export interface TurnstileConfig {
    siteKey: string | null;
    enforced: boolean;
}

let turnstileConfig: Promise<TurnstileConfig> | null = null;

/** 同一個頁面只抓一次；失敗時不快取，下次再試 */
export function fetchTurnstileConfig(): Promise<TurnstileConfig> {
    if (!turnstileConfig) {
        turnstileConfig = requestJson<TurnstileConfig>('/api/turnstile-config').catch((e) => {
            turnstileConfig = null;
            throw e;
        });
    }
    return turnstileConfig;
}

/** 測試用 */
export function resetTurnstileConfigCache(): void {
    turnstileConfig = null;
}

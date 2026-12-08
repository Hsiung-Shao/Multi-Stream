// 投稿、回報、歌回投稿、公告回應的 GA4 事件（openspec/changes/add-feature-analytics-events）：
// 伺服器收下才送，被拒、逾時、網路錯誤、取消都不送，事件不帶使用者填的內容。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { track } = vi.hoisted(() => ({
    track: {
        contributeSubmit: vi.fn(),
        reportSubmit: vi.fn(),
        songSubmit: vi.fn(),
        announcementRespond: vi.fn(),
    },
}));
vi.mock('../../src/utils/analytics', () => ({ track }));
vi.mock('../../src/features/auth/authStore', () => ({ authHeaders: async () => ({}) }));

import { submitContribution, submitReport, submitScheduleEntries } from '../../src/features/contribute/api';
import { submitSongTimeline } from '../../src/features/songs/submitApi';
import { submitAnnouncementResponse } from '../../src/features/announcements/api';

/** 伺服器回固定的狀態與內容 */
const server = (status: number, body: unknown = { ok: true }) => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
};
const offline = () => vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));

const vtuberInput = {
    youtubeUrl: 'https://www.youtube.com/@x', name: '某某', nationality: 'TW',
    affiliation: { type: 'personal' as const }, socials: {}, note: '備註', contact: 'me@example.com', turnstileToken: null,
};
const scheduleInput = {
    vtuberId: 'v1', entries: [{ date: '2026-12-10', time: '20:00', title: '歌回', platform: 'youtube' as const }],
    note: '備註', contact: 'me@example.com', turnstileToken: null,
};
const reportInput = {
    kind: 'vtuber_info' as const, reasons: ['name'], description: '說明文字', contact: 'me@example.com', turnstileToken: null,
};

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllGlobals());

describe('推薦 VTuber', () => {
    it('伺服器收下：送一次 contribute_submit，kind 是 vtuber', async () => {
        server(200, { ok: true, id: 'abc' });
        await expect(submitContribution(vtuberInput)).resolves.toEqual({ ok: true, id: 'abc' });
        expect(track.contributeSubmit.mock.calls).toEqual([['vtuber']]);
    });

    it('伺服器拒絕（403）：不送', async () => {
        server(403, { ok: false, error: 'forbidden' });
        await expect(submitContribution(vtuberInput)).rejects.toThrow();
        expect(track.contributeSubmit).not.toHaveBeenCalled();
    });

    it('網路錯誤：不送', async () => {
        offline();
        await expect(submitContribution(vtuberInput)).rejects.toThrow();
        expect(track.contributeSubmit).not.toHaveBeenCalled();
    });
});

describe('投稿週表', () => {
    it('伺服器收下：送一次 contribute_submit，kind 是 schedule', async () => {
        server(200, { ok: true, id: 'abc' });
        await submitScheduleEntries(scheduleInput);
        expect(track.contributeSubmit.mock.calls).toEqual([['schedule']]);
    });

    it('rate_limited：不送', async () => {
        server(429, { ok: false, error: 'rate_limited' });
        await expect(submitScheduleEntries(scheduleInput)).rejects.toThrow();
        expect(track.contributeSubmit).not.toHaveBeenCalled();
    });

    it('網路錯誤：不送', async () => {
        offline();
        await expect(submitScheduleEntries(scheduleInput)).rejects.toThrow();
        expect(track.contributeSubmit).not.toHaveBeenCalled();
    });
});

describe('資料回報', () => {
    it('伺服器收下：送一次 report_submit，kind 是回報種類，事件沒有說明與聯絡方式', async () => {
        server(200, { ok: true });
        await submitReport(reportInput);
        expect(track.reportSubmit.mock.calls).toEqual([['vtuber_info']]);
    });

    it.each(['vtuber_info', 'stream', 'roster', 'missing_vtuber'] as const)('%s：kind 照送', async (kind) => {
        server(200, { ok: true });
        await submitReport({ ...reportInput, kind });
        expect(track.reportSubmit.mock.calls).toEqual([[kind]]);
    });

    it('伺服器回錯誤：不送', async () => {
        server(400, { ok: false, error: 'invalid_reason' });
        await expect(submitReport(reportInput)).rejects.toThrow();
        expect(track.reportSubmit).not.toHaveBeenCalled();
    });

    it('網路錯誤：不送', async () => {
        offline();
        await expect(submitReport(reportInput)).rejects.toThrow();
        expect(track.reportSubmit).not.toHaveBeenCalled();
    });
});

describe('回應是 200 但不是伺服器的 JSON（例如被換成網頁）', () => {
    const htmlPage = () => vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html><title>app</title>', { status: 200, headers: { 'content-type': 'text/html' } })));

    it('推薦 VTuber、投稿週表、資料回報：都不送', async () => {
        htmlPage();
        await submitContribution(vtuberInput);
        await submitScheduleEntries(scheduleInput);
        await submitReport(reportInput);
        expect(track.contributeSubmit).not.toHaveBeenCalled();
        expect(track.reportSubmit).not.toHaveBeenCalled();
    });

    it('歌回時間軸：不送', async () => {
        const fetchFn = vi.fn(async () => new Response('<!doctype html>', { status: 200 }));
        await submitSongTimeline({ videoId: 'abcdefghijk', title: '歌回', vtuberId: null, streamedAt: null, rev: null, durationSeconds: null, segments: [], note: null, contact: null, turnstileToken: null }, undefined, fetchFn);
        expect(track.songSubmit).not.toHaveBeenCalled();
    });
});

describe('歌回時間軸投稿', () => {
    const seg = (start: number) => ({ start, end: start + 100, title: '曲', artist: null, versionNote: null, endEstimated: false });
    const songInput = {
        videoId: 'abcdefghijk', title: '歌回', vtuberId: null, streamedAt: null, rev: 'r1', durationSeconds: 3600,
        segments: [seg(0), seg(200), seg(400)], note: null, contact: null, turnstileToken: null,
    };
    const respond = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

    it('修正既有歌回、3 個片段：送 song_submit(revision, 3)', async () => {
        const result = await submitSongTimeline(songInput, undefined, respond(201, { ok: true, id: 'i', kind: 'revision' }));
        expect(result.kind).toBe('revision');
        expect(track.songSubmit.mock.calls).toEqual([['revision', 3]]);
    });

    it('新歌回：kind 是 new', async () => {
        await submitSongTimeline({ ...songInput, rev: null, segments: [seg(0)] }, undefined, respond(201, { ok: true, id: 'i', kind: 'new' }));
        expect(track.songSubmit.mock.calls).toEqual([['new', 1]]);
    });

    it('伺服器拒絕：不送', async () => {
        await expect(submitSongTimeline(songInput, undefined, respond(409, { ok: false, error: 'stale_edit' }))).rejects.toThrow();
        expect(track.songSubmit).not.toHaveBeenCalled();
    });

    it('使用者在回應前取消：不送', async () => {
        const ctrl = new AbortController();
        const fetchFn = vi.fn((_url: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => {
            const abort = () => reject(new DOMException('aborted', 'AbortError'));
            if (init?.signal?.aborted) abort();
            else init?.signal?.addEventListener('abort', abort);
        }));
        const pending = submitSongTimeline(songInput, ctrl.signal, fetchFn as unknown as typeof fetch);
        const assertion = expect(pending).rejects.toMatchObject({ code: 'aborted' });
        ctrl.abort();
        await assertion;
        expect(track.songSubmit).not.toHaveBeenCalled();
    });

    it('網路錯誤：不送', async () => {
        const fetchFn = vi.fn(async () => { throw new TypeError('Failed to fetch'); });
        await expect(submitSongTimeline(songInput, undefined, fetchFn as unknown as typeof fetch)).rejects.toThrow();
        expect(track.songSubmit).not.toHaveBeenCalled();
    });
});

describe('回應公告', () => {
    it('投票成功：送 announcement_respond(poll)，kind 不會送給伺服器', async () => {
        const fetchMock = server(200, { ok: true });
        const result = await submitAnnouncementResponse({
            announcement_id: 'a1', kind: 'poll', choices: [{ option_id: 'o1' }], device_id: 'd1',
        });
        expect(result).toEqual({ ok: true });
        expect(track.announcementRespond.mock.calls).toEqual([['poll']]);
        const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
        expect(body).toEqual({ announcement_id: 'a1', choices: [{ option_id: 'o1' }], device_id: 'd1' });
    });

    it('問卷成功：kind 是 survey', async () => {
        server(200, { ok: true });
        await submitAnnouncementResponse({ announcement_id: 'a2', kind: 'survey', choices: [] });
        expect(track.announcementRespond.mock.calls).toEqual([['survey']]);
    });

    it('已經回應過：不送', async () => {
        server(200, { ok: false, reason: 'already_responded' });
        const result = await submitAnnouncementResponse({ announcement_id: 'a1', kind: 'poll', choices: [] });
        expect(result).toEqual({ ok: false, reason: 'already_responded' });
        expect(track.announcementRespond).not.toHaveBeenCalled();
    });

    it('伺服器 500：不送', async () => {
        server(500, {});
        const result = await submitAnnouncementResponse({ announcement_id: 'a1', kind: 'poll', choices: [] });
        expect(result).toEqual({ ok: false, error: 'http_500' });
        expect(track.announcementRespond).not.toHaveBeenCalled();
    });

    it('網路錯誤：不送', async () => {
        offline();
        const result = await submitAnnouncementResponse({ announcement_id: 'a1', kind: 'survey', choices: [] });
        expect(result).toEqual({ ok: false, error: 'network_error' });
        expect(track.announcementRespond).not.toHaveBeenCalled();
    });
});

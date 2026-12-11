// 意見回饋：固定選項值三處一致（後端常數／前端常數／migration CHECK）；送出 API 的各類型規則
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as server from '../../functions/lib/feedback-fields.js';
import * as client from '../../src/features/feedback/feedbackFields';
import { onRequestPost } from '../../functions/api/feedback/submit.js';
import { publicFeedbackQuery } from '../../functions/lib/feedback-public.js';

const sql = readFileSync(resolve(__dirname, '../../supabase/migrations/20261205194251_feedback_kinds_and_areas.sql'), 'utf8');
const checkList = (constraint: string) => sql
    .match(new RegExp(`add constraint ${constraint}\\s+check \\(([\\s\\S]*?)(?:\\),\\r?\\n|\\);)`))![1]
    .match(/'[a-z]+'/g)!.map((s) => s.slice(1, -1)).sort();
const sorted = (list: readonly string[]) => [...list].sort();

describe('固定選項值一致', () => {
    it('類型：資料庫＝後端；前端＝去掉舊的 ui', () => {
        expect(checkList('feedbacks_feedback_type_check')).toEqual(sorted(server.FEEDBACK_TYPES));
        expect(sorted([...client.FEEDBACK_KINDS, 'ui'])).toEqual(sorted(server.FEEDBACK_TYPES));
    });

    it('區域與頻率', () => {
        expect(client.FEEDBACK_AREAS).toEqual(server.FEEDBACK_AREAS);
        for (const name of ['feedbacks_area_check', 'feedbacks_liked_areas_check', 'feedbacks_stuck_areas_check']) {
            expect(checkList(name), name).toEqual(sorted(server.FEEDBACK_AREAS));
        }
        expect(client.FEEDBACK_SOURCES).toEqual(server.FEEDBACK_SOURCES);
        expect(client.FEEDBACK_FREQUENCIES).toEqual(server.FEEDBACK_FREQUENCIES);
        expect(checkList('feedbacks_frequency_check')).toEqual(sorted(server.FEEDBACK_FREQUENCIES));
    });

    it('長度上限', () => {
        for (const key of ['CONTENT_MAX_LEN', 'USE_CASE_MAX_LEN', 'PAGE_MAX_LEN', 'CANVAS_SUMMARY_MAX_LEN'] as const) {
            expect(client[key], key).toBe(server[key]);
        }
        expect(sql).toContain(`char_length(use_case) <= ${server.USE_CASE_MAX_LEN}`);
        expect(sql).toContain(`char_length(page) <= ${server.PAGE_MAX_LEN}`);
        expect(sql).toContain(`char_length(canvas_summary) <= ${server.CANVAS_SUMMARY_MAX_LEN}`);
    });
});

describe('/api/feedback/submit', () => {
    let inserts: Array<Record<string, unknown>>;
    let respond: (n: number) => Response;

    beforeEach(() => {
        inserts = [];
        respond = () => new Response('[{}]', { status: 201 });
        vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
            if (String(input).includes('/rest/v1/feedbacks') && init?.method === 'POST') {
                inserts.push(JSON.parse(String(init.body)));
                return respond(inserts.length);
            }
            return new Response('[]');
        }));
    });
    afterEach(() => vi.unstubAllGlobals());

    const submit = (body: unknown) => onRequestPost({
        request: new Request('https://multistreaming.org/api/feedback/submit', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7', Origin: 'https://multistreaming.org' },
            body: JSON.stringify(body),
        }),
        env: { SUPABASE_URL: 'http://sb', SUPABASE_SERVICE_ROLE_KEY: 'k', RATE_LIMIT_KV: { get: async () => null, put: async () => {} } },
    }) as Promise<Response>;

    it('使用體驗：只給分數就收，沒有文字一律不公開', async () => {
        expect((await submit({ feedbackType: 'experience', content: '  ', rating: 4, publicNotice: true, likedAreas: ['canvas', 'nope', 'canvas'], stuckAreas: [], page: 'canvas', canvasSummary: 'twitch:3' })).status).toBe(200);
        expect(inserts[0]).toMatchObject({ feedback_type: 'experience', content: '', rating: 4, public_notice: false, liked_areas: ['canvas'], page: 'canvas', canvas_summary: 'twitch:3' });
        expect(inserts[0]).not.toHaveProperty('stuck_areas');
    });

    it('使用體驗沒有分數、其他類型沒有文字都擋', async () => {
        for (const body of [
            { feedbackType: 'experience', content: '很順' },
            { feedbackType: 'experience', content: '', rating: 0 },
            { feedbackType: 'experience', content: '', rating: '5' },
            { feedbackType: 'bug', content: ' ' },
            { feedbackType: 'feature', rating: 5 },
            { feedbackType: 'idea', content: 'x' },
            { feedbackType: 'bug', content: 'x'.repeat(5001) },
        ]) {
            expect((await submit(body)).status, JSON.stringify(body).slice(0, 60)).toBe(400);
        }
        expect(inserts).toHaveLength(0);
    });

    it('各類型只收自己的欄位；不認得的值丟掉', async () => {
        await submit({ feedbackType: 'bug', content: 'x', area: 'chat', frequency: 'daily', useCase: '不該收', likedAreas: ['chat'], page: '頻道 名稱', canvasSummary: 'twitch:2,某人' });
        expect(inserts[0]).toMatchObject({ area: 'chat' });
        for (const column of ['frequency', 'use_case', 'liked_areas', 'page', 'canvas_summary']) expect(inserts[0], column).not.toHaveProperty(column);
        await submit({ feedbackType: 'feature', content: 'x', area: 'chat', useCase: `${'a'.repeat(999)}😀😀` });
        expect(inserts[1]).not.toHaveProperty('area');
        expect(Array.from(String(inserts[1].use_case))).toHaveLength(1000);
        expect(String(inserts[1].use_case).endsWith('😀')).toBe(true);
    });

    it('舊表單（ui、問卷欄位）照收', async () => {
        expect((await submit({ feedbackType: 'ui', content: 'x', npsScore: 8, usageTime: ['evening'] })).status).toBe(200);
        expect(inserts[0]).toMatchObject({ feedback_type: 'ui', nps_score: 8, usage_time: ['evening'], public_notice: false });
    });

    it('5000 個中文字加使用時機不會被大小上限擋掉', async () => {
        expect((await submit({ feedbackType: 'feature', content: '字'.repeat(5000), useCase: '字'.repeat(1000) })).status).toBe(200);
        expect((await submit({ feedbackType: 'bug', content: 'x', userAgent: 'a'.repeat(33 * 1024) })).status).toBe(413);
    });

    it('還沒套 migration（缺新欄位）：去掉新欄位重送，公開旗標保留', async () => {
        respond = (n) => (n === 1
            ? new Response(JSON.stringify({ code: 'PGRST204', message: "Could not find the 'area' column of 'feedbacks' in the schema cache" }), { status: 400 })
            : new Response('[{}]', { status: 201 }));
        expect((await submit({ feedbackType: 'bug', content: 'x', area: 'chat', page: 'canvas', publicNotice: true })).status).toBe(200);
        expect(inserts).toHaveLength(2);
        expect(inserts[1]).not.toHaveProperty('area');
        expect(inserts[1]).not.toHaveProperty('page');
        expect(inserts[1]).toHaveProperty('public_notice', true);
    });

    it('舊 CHECK 還不收使用體驗：改記成「其他」，分數與文字留下', async () => {
        respond = () => (inserts.at(-1)!.feedback_type === 'experience'
            ? new Response(JSON.stringify({ code: '23514', message: 'new row for relation "feedbacks" violates check constraint "feedbacks_feedback_type_check"' }), { status: 400 })
            : new Response('[{}]', { status: 201 }));
        expect((await submit({ feedbackType: 'experience', content: '很順', rating: 5 })).status).toBe(200);
        expect(inserts.at(-1)).toMatchObject({ feedback_type: 'other', rating: 5, content: '很順' });
    });

    it('寫入失敗的錯誤紀錄不含使用者寫的內容', async () => {
        const logs: string[] = [];
        vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
            if (String(input).includes('/rest/v1/feedbacks')) return new Response(JSON.stringify({ code: '23514', message: 'violates check constraint "x"', details: 'Failing row contains (我的私事)' }), { status: 400 });
            if (init?.body) logs.push(String(init.body));
            return new Response('[]');
        }));
        expect((await submit({ feedbackType: 'bug', content: '我的私事' })).status).toBe(500);
        expect(logs.join('')).toContain('23514');
        expect(logs.join('')).not.toContain('我的私事');
    });

    it('來源只收固定選項', async () => {
        await submit({ feedbackType: 'experience', rating: 3, source: '__proto__' });
        expect(inserts[0].source).toBeNull();
    });

    it('被退回的請求不扣每小時額度', async () => {
        const put = vi.fn();
        const res = await onRequestPost({
            request: new Request('https://multistreaming.org/api/feedback/submit', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.7', Origin: 'https://multistreaming.org' }, body: JSON.stringify({ feedbackType: 'bug', content: '' }) }),
            env: { SUPABASE_URL: 'http://sb', SUPABASE_SERVICE_ROLE_KEY: 'k', RATE_LIMIT_KV: { get: async () => null, put } },
        }) as Response;
        expect(res.status).toBe(400);
        expect(put).not.toHaveBeenCalled();
    });

    it('公開頁的查詢排除空內容', () => {
        expect(publicFeedbackQuery(Date.now())).toContain('content=neq.&');
    });
});

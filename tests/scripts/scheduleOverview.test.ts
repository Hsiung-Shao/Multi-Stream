import { describe, expect, it } from 'vitest';
// @ts-expect-error 腳本是 .mjs，沒有型別宣告
import { buildScheduleOverview } from '../../scripts/schedule-overview/overview-lib.mjs';
import { streamHabits } from '../../src/features/schedule/ScheduleOverview';
import data from '../../src/data/schedule-overview.json';

const snapshot = {
    channels: {
        a: { name: '甲', nationality: 'TW', youtube: 'UCa', twitch: 'a', agency: 'A社', group: '一組' },
        b: { name: '乙', nationality: 'TW', youtube: 'UCb', agency: 'A社', collabs: ['B社'] },
        c: { name: '丙', nationality: 'HK', youtube: 'UCc', agency: 'B社', group: '一組' },
        d: { name: '丁', nationality: 'XX', youtube: 'UCd' },
    },
};

describe('buildScheduleOverview', () => {
    const out = buildScheduleOverview(snapshot, { generatedAt: '2026-12-11' });

    it('頻道、Twitch、地區（不認得的地區算其他）', () => {
        expect(out.channels).toBe(4);
        expect(out.withTwitch).toBe(1);
        expect(out.byNationality).toEqual({ TW: 2, HK: 1, MY: 0, JP: 0, KR: 0, OTHER: 1 });
    });

    it('公司只算正式所屬，合作藝人不重複算；排行依人數再依名稱', () => {
        expect(out.agencies).toBe(2);
        expect(out.corporateChannels).toBe(3);
        expect(out.topAgencies).toEqual([{ name: 'A社', channels: 2 }, { name: 'B社', channels: 1 }]);
        expect(out.groups).toBe(1);
    });

    it('不是 snapshot 格式時直接報錯，不寫出空資料', () => {
        expect(() => buildScheduleOverview({}, { generatedAt: 'x' })).toThrow();
        expect(() => buildScheduleOverview({ channels: {} }, { generatedAt: 'x' })).toThrow();
    });
});

describe('streamHabits', () => {
    it('最熱門整點、晚上 7 點到午夜的比例、YouTube 比例', () => {
        const byHour = Array.from({ length: 24 }, (_, h) => (h === 20 ? 50 : h >= 19 ? 10 : 1));
        // 19..23：10+50+10+10+10=90；其他 19 個小時各 1 → 共 109
        expect(streamHabits(byHour, { twitch: 1, youtube: 3 })).toEqual({ peakHour: 20, eveningPct: 83, youtubePct: 75 });
    });
});

describe('src/data/schedule-overview.json', () => {
    it('格式', () => {
        expect(data.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(data.channels).toBeGreaterThan(0);
        expect(data.topAgencies.length).toBeLessThanOrEqual(8);
    });
});

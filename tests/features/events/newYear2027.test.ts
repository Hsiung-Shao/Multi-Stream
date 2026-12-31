import { describe, expect, it } from 'vitest';
import { buildNyeEntries, EVENT_END, NYE_CATEGORIES } from '../../../src/features/events/newYear2027';
import { currentIndex, lineupOf } from '../../../src/features/events/newYear2027Lineup';
import type { ScheduleSnapshot } from '../../../src/features/schedule/types';

const at = (s: string) => Date.parse(`${s}:00+08:00`);
const EVENING = at('2026-12-31T20:00');
const snap = {
    version: 1, generated_at: '', recent: [],
    channels: {
        jp: { name: 'JP', nationality: 'JP', youtube: 'UCjp' },
        tw: { name: 'TW', nationality: 'TW', youtube: 'UCtw', twitch: 'twv' },
        no: { name: 'No login', nationality: 'TW' },
    },
    live: [
        { vtuber_id: 'jp', platform: 'youtube', external_id: 'aaaaaaaaaaa', source: 'yt_waiting_room', status: 'live', title: '年越し雑談' },
        { vtuber_id: 'tw', platform: 'youtube', external_id: 'bbbbbbbbbbb', source: 'yt_waiting_room', status: 'live', title: '一般雜談' },
        { vtuber_id: 'no', platform: 'twitch', external_id: '1', source: 'twitch_live', status: 'live', title: '跨年' },
        { vtuber_id: 'tw', platform: 'youtube', external_id: 'iVuwTlj6zGc', source: 'yt_waiting_room', status: 'live', title: '百人跨年' },
    ],
    upcoming: [
        { vtuber_id: 'tw', platform: 'twitch', external_id: '2', source: 'twitch_schedule', status: 'scheduled', title: '跨年歌回', scheduled_start: '2026-12-31T14:00:00Z' },
        { vtuber_id: 'tw', platform: 'twitch', external_id: '3', source: 'twitch_schedule', status: 'scheduled', title: '2027 新年', scheduled_start: '2027-01-03T14:00:00Z' },
    ],
} as unknown as ScheduleSnapshot;

describe('跨年直播專區', () => {
    it('VTuber 依標題挑、台港馬在前，排除無法播放、已列在大型企劃與跨年夜以外的場次', () => {
        expect(buildNyeEntries(snap, EVENING, 'zh-TW').vtuber.map((e) => e.stream.external_id)).toEqual(['2', 'aaaaaaaaaaa']);
    });

    it('依時間切換狀態，過了預計結束就下架', () => {
        const bridge = (now: number) => buildNyeEntries(null, now, 'zh-TW').fireworks.find((e) => e.stream.external_id === '-6fN3CMpabQ')?.stream.status;
        expect(bridge(EVENING)).toBe('scheduled');
        expect(bridge(at('2026-12-31T20:30'))).toBe('live');
        expect(bridge(at('2026-12-31T21:00'))).toBeUndefined();
    });

    it('同一部影片不重複、影片 ID 格式正確', () => {
        const all = buildNyeEntries(null, at('2026-12-31T19:05'), 'en');
        const ids = NYE_CATEGORIES.flatMap((c) => all[c].map((e) => e.stream.external_id));
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.every((id) => /^[\w-]{11}$/.test(id))).toBe(true);
    });

    it('活動結束後全部清空，包含週表來的場次', () => {
        const over = buildNyeEntries(snap, EVENT_END, 'zh-TW');
        expect(NYE_CATEGORIES.every((c) => over[c].length === 0)).toBe(true);
    });

    it('節目表：依時間指出現在輪到誰，跨過午夜也對；只有順序的場次不猜', () => {
        const nowOn = (id: string, t: string) => { const l = lineupOf(id); return l[currentIndex(l, at(t))]?.name; };
        expect(nowOn('zPhqwstPvJU', '2026-12-31T18:59')).toBeUndefined();
        expect(nowOn('zPhqwstPvJU', '2026-12-31T20:10')).toBe('蕭煌奇');
        expect(nowOn('tE_Ggfhwon0', '2027-01-01T00:15')).toBe('圭賢');
        expect(nowOn('CxXm4gmvFmE', '2026-12-31T21:00')).toBeUndefined();
    });

    it('有時間的節目表依先後排列，而且都對得到清單上的影片', () => {
        const all = buildNyeEntries(null, at('2026-12-31T19:05'), 'zh-TW');
        const withLineup = NYE_CATEGORIES.flatMap((c) => all[c]).filter((e) => lineupOf(e.stream.external_id).length > 0);
        expect(withLineup).toHaveLength(11);
        for (const e of withLineup) {
            const times = lineupOf(e.stream.external_id).flatMap((i) => (i.start ? [Date.parse(i.start)] : []));
            expect(times).toEqual([...times].sort((a, b) => a - b));
        }
    });
});

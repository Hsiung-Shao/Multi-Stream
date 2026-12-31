import { describe, expect, it } from 'vitest';
import { buildNyeEntries, EVENT_END, NYE_CATEGORIES } from '../../../src/features/events/newYear2027';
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
});

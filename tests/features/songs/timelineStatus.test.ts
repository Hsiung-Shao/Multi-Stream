// 時間軸狀態：哪些場次顯示「歌單」、哪些顯示「補時間軸」、哪些不顯示。
import { describe, expect, it } from 'vitest';
import { KARAOKE_TITLE_HINTS, isKaraokeTitle, missingTimelines, nextStream, timelineOf } from '../../../src/features/songs/lib/timelineStatus';
import type { ScheduleStream } from '../../../src/features/schedule/types';

const VIDEO = 'abcdefghijk';
const ended: ScheduleStream = { vtuber_id: 'v1', platform: 'youtube', external_id: VIDEO, source: 'yt_waiting_room', status: 'ended', title: '【歌回】晚安' };
const EMPTY = new Map<string, { codes: string[] }>();

describe('isKaraokeTitle', () => {
    const TITLES = ['【歌回】晚安', '【歌枠】おやすみ', '深夜歌雜', '歌雑 練習', '【カラオケ】深夜', '弾き語り配信', '弹唱', 'KARAOKE night', 'unarchived singing stream', '노래방송', '点歌台', '歌回！聊天室打 !點歌'];
    it.each(TITLES)('%s 是歌回，資料庫先篩時也抓得到', (title) => {
        expect(isKaraokeTitle(title)).toBe(true);
        expect(KARAOKE_TITLE_HINTS.some((w) => title.toLowerCase().includes(w))).toBe(true);
    });
    it.each(['雜談 !點歌 !discord', '打遊戲 ！点歌', '【歌回】精華 #shorts', '新作初見', 'using a new mic', '', undefined])('%s 不是歌回', (title) => {
        expect(isKaraokeTitle(title)).toBe(false);
    });
});

describe('timelineOf', () => {
    it('結束的 YouTube 歌回不在目錄 → 可以補', () => {
        expect(timelineOf(ended, EMPTY)).toBe('missing');
    });
    it('在目錄 → 回歌單，標題不像歌回也一樣', () => {
        expect(timelineOf({ ...ended, title: '雜談' }, new Map([[VIDEO, { codes: ['aaaaaaaa'] }]]))).toEqual({ codes: ['aaaaaaaa'] });
    });
    it('目錄沒載入 → 不顯示', () => {
        expect(timelineOf(ended, undefined)).toBeNull();
    });
    it.each<[string, Partial<ScheduleStream>]>([
        ['Twitch', { platform: 'twitch' }],
        ['沒有平台', { platform: undefined }],
        ['社群週表圖', { external_id: 'post:abc:1', source: 'community_post' }],
        ['投稿場次的 id 剛好 11 碼', { external_id: 'sub:abcde:1', source: 'x' }],
        ['id 不是影片 id', { external_id: 'short' }],
        ['存檔遺失', { vod_status: 'missing' }],
        ['還沒結束', { status: 'scheduled' }],
        ['不像歌回', { title: '雜談' }],
    ])('%s → 不顯示', (_, patch) => {
        expect(timelineOf({ ...ended, ...patch } as ScheduleStream, EMPTY)).toBeNull();
    });
    it('missingTimelines 只留可以補的，順序不變', () => {
        const b = { ...ended, external_id: 'bbbbbbbbbbb' };
        expect(missingTimelines([ended, { ...ended, title: '雜談' }, b], EMPTY)).toEqual([ended, b]);
    });
});

describe('nextStream', () => {
    const chat = { ...ended, status: 'scheduled', title: '雜談' };
    const sing = { ...ended, status: 'scheduled' };
    it('直播中 → 歌回 → 最近一場 → 沒有', () => {
        expect(nextStream([chat], [sing])).toEqual({ kind: 'live', stream: chat });
        expect(nextStream([], [chat, sing])).toEqual({ kind: 'karaoke', stream: sing });
        expect(nextStream([], [chat])).toEqual({ kind: 'stream', stream: chat });
        expect(nextStream([], [])).toBeNull();
    });
});

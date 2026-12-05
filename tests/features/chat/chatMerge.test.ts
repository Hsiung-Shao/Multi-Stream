// 畫布共用聊天室的合併規則：分頁、選中項、提醒條件
import { describe, it, expect } from 'vitest';
import { mergeReminderReasons, sharedChatView } from '../../../src/features/chat/chatMerge';
import type { CanvasItem } from '../../../src/types/canvas';

const item = (i: string, type: CanvasItem['type'], contentId: number | null, x: number, y: number, w: number, h: number, extra: Partial<CanvasItem> = {}): CanvasItem =>
    ({ i, type, contentId, layout: { x, y, w, h }, ...extra });

/** 3 串＋1 共用聊天室；聊天室目前指向 chat */
const shared = (chat: number): CanvasItem[] => [
    item('s1', 'stream', 1, 0, 0, 10, 12),
    item('s2', 'stream', 2, 10, 0, 10, 12),
    item('s3', 'stream', 3, 0, 12, 20, 12),
    item('c', 'chat', chat, 20, 0, 4, 24, { sharedChat: true }),
];

const split = (): CanvasItem[] => [
    item('s1', 'stream', 1, 0, 0, 20, 12),
    item('s2', 'stream', 2, 0, 12, 20, 12),
    item('t', 'chat', 1, 20, 0, 4, 12, { sharedChat: true, chatRole: 'twitch' }),
    item('o', 'chat', 2, 20, 12, 4, 12, { sharedChat: true, chatRole: 'other' }),
];

const platforms = (map: Record<number, string>) => (id: number) => map[id];
const allTwitch = platforms({ 1: 'twitch', 2: 'twitch', 3: 'twitch' });
const mixed = platforms({ 1: 'twitch', 2: 'youtube', 3: 'twitch' });

describe('sharedChatView', () => {
    it('全 Twitch、合併開：只有「合併」', () => {
        expect(sharedChatView(shared(1), 'c', true, allTwitch)).toEqual({ shared: true, canMerge: true, merged: true, tabs: ['merged'], selected: 'merged' });
    });

    it('合併關：每個頻道一個分頁，選中目前那一路', () => {
        expect(sharedChatView(shared(2), 'c', false, allTwitch)).toMatchObject({ merged: false, tabs: [1, 2, 3], selected: 2 });
    });

    it('混合平台、合併開：合併＋YouTube 分頁；停在 YouTube 時顯示原生聊天室', () => {
        expect(sharedChatView(shared(2), 'c', true, mixed)).toMatchObject({ merged: false, tabs: ['merged', 2], selected: 2 });
        expect(sharedChatView(shared(3), 'c', true, mixed)).toMatchObject({ merged: true, selected: 'merged' });
    });

    it('沒有 Twitch：沒有合併開關', () => {
        const yt = platforms({ 1: 'youtube', 2: 'youtube', 3: 'youtube' });
        expect(sharedChatView(shared(1), 'c', true, yt)).toMatchObject({ canMerge: false, merged: false, tabs: [1, 2, 3] });
    });

    it('拆成兩個視窗：Twitch 窗合併、其他平台窗沒有開關', () => {
        expect(sharedChatView(split(), 't', true, mixed)).toMatchObject({ canMerge: true, merged: true, tabs: ['merged'] });
        expect(sharedChatView(split(), 'o', true, mixed)).toMatchObject({ canMerge: false, merged: false, tabs: [2], selected: 2 });
    });

    it('每路各一聊、或找不到視窗：不是共用聊天室', () => {
        const perStream = [item('s1', 'stream', 1, 0, 0, 8, 24), item('c1', 'chat', 1, 8, 0, 4, 24), item('s2', 'stream', 2, 12, 0, 8, 24), item('c2', 'chat', 2, 20, 0, 4, 24)];
        expect(sharedChatView(perStream, 'c1', true, allTwitch).shared).toBe(false);
        expect(sharedChatView(shared(1), 'missing', true, allTwitch).shared).toBe(false);
    });
});

describe('mergeReminderReasons', () => {
    const base = { merge: true, items: shared(1), platformOf: mixed, twitchSignedIn: false, authUnknown: false, muted: {} };

    it('未登入＋混 YouTube：兩件事都提醒', () => {
        expect(mergeReminderReasons(base)).toEqual({ login: true, youtube: true });
    });

    it('Twitch 登入且全 Twitch：不提醒', () => {
        expect(mergeReminderReasons({ ...base, platformOf: allTwitch, twitchSignedIn: true })).toBeNull();
    });

    it('合併關、沒有 Twitch、每路各一個：不提醒', () => {
        expect(mergeReminderReasons({ ...base, merge: false })).toBeNull();
        expect(mergeReminderReasons({ ...base, platformOf: () => 'youtube' })).toBeNull();
        expect(mergeReminderReasons({ ...base, items: [item('s1', 'stream', 1, 0, 0, 12, 24)] })).toBeNull();
    });

    it('登入狀態未定時不提醒登入', () => {
        expect(mergeReminderReasons({ ...base, authUnknown: true })).toEqual({ login: false, youtube: true });
    });

    it('「不再提醒」登入與 YouTube 分開記', () => {
        expect(mergeReminderReasons({ ...base, muted: { login: true } })).toEqual({ login: false, youtube: true });
        expect(mergeReminderReasons({ ...base, muted: { login: true, youtube: true } })).toBeNull();
    });
});

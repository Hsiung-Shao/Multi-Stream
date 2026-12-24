/**
 * 動態島「布局清單」的純計算：直播數、套用中版型、縮圖格子、狀態列。畫面在 IslandLayoutPicker。
 */
import type { CanvasItem, LayoutSlot } from '../../types/canvas';
import type { GridRect } from '../../utils/layoutPresets';
import { fitChatColumn, isSharedChatLayout } from '../../utils/canvasItemOps';
import type { LayoutPresetSpec, PresetMode } from '../../utils/layoutCatalog';
import { STREAM_PLATFORMS, type StreamPlatform } from '../../utils/platforms';

export type PickerTab = 'video' | 'chat' | 'custom';

/** 「7+」那一格列出的路數 */
export const MANY_COUNTS = [7, 8, 9, 12, 16] as const;

/** 直播數按鈕：僅串流 1～6 與 7（＝7+）；含聊天室 1～6 */
export const countOptions = (tab: PickerTab): number[] => (tab === 'video' ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 6]);

/** 預設跟著目前路數；一路都沒有時先給 2 路 */
export function defaultCount(tab: PickerTab, live: number): number {
    return Math.min(live || 2, tab === 'video' ? 7 : 6);
}

const rectKey = (type: CanvasItem['type'], r: GridRect) => `${type}:${r.x},${r.y},${r.w},${r.h}`;

/** 畫布幾何的比對鍵（只看類型與位置，不看內容） */
export const geometryKey = (items: readonly Pick<CanvasItem, 'type' | 'layout'>[]): string =>
    items.map(i => rectKey(i.type, i.layout)).sort().join(';');

/** 版型套到目前畫布後的幾何：橫式的右側聊天室欄會跟著使用者的欄寬偏好（同 buildPresetCanvasItems） */
export function presetGeometryKey(preset: LayoutPresetSpec, chatCols: number): string {
    const items: CanvasItem[] = [
        ...preset.streams.map((layout, i): CanvasItem => ({ i: `s${i}`, type: 'stream', contentId: null, layout })),
        ...preset.chats.map((layout, i): CanvasItem => ({ i: `c${i}`, type: 'chat', contentId: null, layout, sharedChat: preset.mode === 's' || preset.mode === 'm' })),
    ];
    return geometryKey(preset.orientation === 'L' && preset.chats.length > 0 ? fitChatColumn(items, chatCols) : items);
}

export interface ThumbCell {
    rect: GridRect;
    kind: 'live' | 'empty' | 'chat';
    /** 直播格與每路一聊的聊天室序號（1 起） */
    label?: number;
    platform?: string;
    /** 聊天格上緣的平台色線，可能多色 */
    stripe?: StreamPlatform[];
}

function stripeOf(platforms: readonly string[]): ThumbCell['stripe'] {
    const present = STREAM_PLATFORMS.filter(p => platforms.includes(p));
    return present.length > 0 ? present : undefined;
}

/** 版型縮圖。platforms＝目前直播依序的平台（超過版型路數的不放上畫布） */
export function thumbCells(streams: readonly GridRect[], chats: readonly GridRect[], mode: PresetMode, platforms: readonly string[]): ThumbCell[] {
    const placed = platforms.slice(0, streams.length);
    const streamCells = streams.map((rect, i): ThumbCell => (i < placed.length
        ? { rect, kind: 'live', label: i + 1, platform: placed[i] }
        : { rect, kind: 'empty', label: i + 1 }));
    const chatCells = chats.map((rect, i): ThumbCell => {
        if (mode === 'e') return { rect, kind: 'chat', label: i + 1, stripe: stripeOf(placed[i] ? [placed[i]] : []) };
        // 兩個聊天室：一個收 Twitch、一個收其他平台（版型預覽還沒有直播時畫 YouTube）
        if (mode === 'm') return { rect, kind: 'chat', stripe: i === 0 ? ['twitch'] : stripeOf(placed.filter(p => p !== 'twitch')) ?? ['youtube'] };
        return { rect, kind: 'chat', stripe: stripeOf(placed) };
    });
    return [...streamCells, ...chatCells];
}

export interface CustomSummary {
    streams: GridRect[];
    chats: GridRect[];
    shared: boolean;
    /** 與 geometryKey(canvasItems) 比對，判斷這個自定義版面是否套用中 */
    key: string;
}

export function summarizeSlots(slots: readonly LayoutSlot[]): CustomSummary {
    const items = slots.map((s, i): CanvasItem => ({
        // 舊存檔可能沒有 type：套用時當成直播格（同 applyCustomLayout）
        i: String(i), type: s.type ?? 'stream', contentId: null, layout: { x: s.x, y: s.y, w: s.w, h: s.h },
        ...(s.sharedChat ? { sharedChat: true } : {}), ...(s.chatRole ? { chatRole: s.chatRole } : {}),
    }));
    return {
        streams: items.filter(i => i.type === 'stream').map(i => i.layout),
        chats: items.filter(i => i.type === 'chat').map(i => i.layout),
        shared: isSharedChatLayout(items),
        key: geometryKey(items),
    };
}

export type PickerStatus =
    | { key: 'layout.status_live' | 'layout.status_exact'; live: number }
    | { key: 'layout.status_empty'; live: number; n: number }
    | { key: 'layout.status_over' | 'layout.status_over_custom'; live: number; n: number; rest: number };

/** 清單底部的一句話：套用游標所在（或套用中）的版型會發生什麼事 */
export function statusOf(live: number, slots: number | null, custom: boolean): PickerStatus {
    if (slots === null) return { key: 'layout.status_live', live };
    if (live < slots) return { key: 'layout.status_empty', live, n: slots - live };
    if (live > slots) return { key: custom ? 'layout.status_over_custom' : 'layout.status_over', live, n: slots, rest: live - slots };
    return { key: 'layout.status_exact', live };
}

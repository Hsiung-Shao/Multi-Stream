/**
 * 動態島「布局清單」的預排版型（2026-12 定案）。
 *
 * 幾何全部是事先排好的 24×24 格，橫式螢幕（L）與直式螢幕（P）各一套；畫布依視窗寬高等分，
 * 所以同一組格子在兩種螢幕上的像素比例完全不同，不能共用。
 *
 * mode：
 *   v  僅串流
 *   s  一個合併／共用聊天室
 *   m  兩個聊天室：chats[0] = Twitch（可合併）、chats[1] = 其他平台
 *   e  每路各一個聊天室（chats[i] 對應 streams[i]）
 *
 * 不變量（tests/utils/layoutCatalog.test.ts 鎖住）：填滿整個畫布、不重疊、串流不小於 6×6、
 * 聊天室不窄於 MIN_CHAT_COLS、不矮於 MIN_CHAT_ROWS。
 */
import type { GridRect } from './layoutPresets';

export type ScreenOrientation = 'L' | 'P';
export type PresetMode = 'v' | 's' | 'm' | 'e';

export interface LayoutPresetSpec {
    id: string;
    orientation: ScreenOrientation;
    mode: PresetMode;
    count: number;
    /** i18n：common 的 layout.preset_<nameKey> */
    nameKey: PresetNameKey;
    streams: GridRect[];
    chats: GridRect[];
}

export type PresetNameKey =
    | 'full' | 'cols2' | 'rows2' | 'big_small' | 'big_two' | 'top_bottom2' | 'top2_bottom' | 'cols3'
    | 'quad' | 'big_three' | 'top_bottom3' | 'center' | 'cinema' | 'top2_bottom3' | 'big_four' | 'grid'
    | 'big_five' | 'dual_main' | 'big_six' | 'grid2x3' | 'grid3x2' | 'chat_right' | 'chat_left'
    | 'side_by_side' | 'pairs_stacked' | 'video_top' | 'tall_chat' | 'quad_pairs' | 'chat_column'
    | 'stacked_pairs' | 'rows3' | 'tall_main' | 'rows4' | 'rows3_plus2' | 'two_main_four'
    | 'chat_bottom' | 'half_half' | 'alternate' | 'cols3_pairs';

type Slots = { streams: GridRect[]; chats: GridRect[] };

const R = (x: number, y: number, w: number, h: number): GridRect => ({ x, y, w, h });
/** 把一橫列切成 k 格（以邊界取整，除不盡的格數分散到各格） */
const row = (y: number, h: number, k: number, x0 = 0, w = 24): GridRect[] => Array.from({ length: k }, (_, i) => {
    const a = x0 + Math.round((i * w) / k), b = x0 + Math.round(((i + 1) * w) / k);
    return R(a, y, b - a, h);
});
/** 把一直欄由 y0 起切成 k 格 */
const col = (x: number, w: number, k: number, y0 = 0, h = 24): GridRect[] => Array.from({ length: k }, (_, i) => {
    const a = y0 + Math.round((i * h) / k), b = y0 + Math.round(((i + 1) * h) / k);
    return R(x, a, w, b - a);
});
const grid = (cols: number, rows: number, x0 = 0, y0 = 0, w = 24, h = 24): GridRect[] =>
    Array.from({ length: rows }, (_, r) => row(y0 + (r * h) / rows, h / rows, cols, x0, w)).flat();
/** 每個 slot 左右切：串流在左、聊天室在右（寬 cw） */
const beside = (slots: GridRect[], cw: number): Slots => ({
    streams: slots.map(s => R(s.x, s.y, s.w - cw, s.h)),
    chats: slots.map(s => R(s.x + s.w - cw, s.y, cw, s.h)),
});
/** 每個 slot 上下切：串流在上（高 sh）、聊天室在下 */
const under = (slots: GridRect[], sh: number): Slots => ({
    streams: slots.map(s => R(s.x, s.y, s.w, sh)),
    chats: slots.map(s => R(s.x, s.y + sh, s.w, s.h - sh)),
});
const join = (...parts: Slots[]): Slots => ({ streams: parts.flatMap(p => p.streams), chats: parts.flatMap(p => p.chats) });

const presets: LayoutPresetSpec[] = [];
const add = (orientation: ScreenOrientation, mode: PresetMode, count: number, key: string, nameKey: PresetNameKey, slots: Slots) =>
    presets.push({ id: `${orientation}${mode.toUpperCase()}${count}${key}`, orientation, mode, count, nameKey, ...slots });

/* ---------- 橫式：僅串流 ---------- */
const LV = (n: number, key: string, name: PresetNameKey, streams: GridRect[]) => add('L', 'v', n, key, name, { streams, chats: [] });
LV(1, 'a', 'full', [R(0, 0, 24, 24)]);
LV(2, 'a', 'cols2', row(0, 24, 2));
LV(2, 'b', 'rows2', col(0, 24, 2));
LV(2, 'c', 'big_small', [R(0, 0, 18, 24), R(18, 0, 6, 24)]);
LV(3, 'a', 'big_two', [R(0, 0, 16, 24), ...col(16, 8, 2)]);
LV(3, 'b', 'top_bottom2', [R(0, 0, 24, 16), ...row(16, 8, 2)]);
LV(3, 'c', 'top2_bottom', [...row(0, 12, 2), R(0, 12, 24, 12)]);
LV(3, 'd', 'cols3', row(0, 24, 3));
LV(4, 'a', 'quad', grid(2, 2));
LV(4, 'b', 'big_three', [R(0, 0, 18, 24), ...col(18, 6, 3)]);
LV(4, 'c', 'top_bottom3', [R(0, 0, 24, 16), ...row(16, 8, 3)]);
LV(5, 'a', 'center', [...col(0, 6, 2), R(6, 0, 12, 24), ...col(18, 6, 2)]);
LV(5, 'b', 'cinema', [R(0, 0, 24, 14), ...row(14, 10, 4)]);
LV(5, 'c', 'top2_bottom3', [...row(0, 12, 2), ...row(12, 12, 3)]);
LV(5, 'd', 'big_four', [R(0, 0, 16, 24), ...col(16, 8, 4)]);
LV(6, 'a', 'grid', grid(3, 2));
LV(6, 'b', 'big_five', [R(0, 0, 16, 16), ...col(16, 8, 2, 0, 16), ...row(16, 8, 3)]);
LV(6, 'c', 'dual_main', [...row(0, 16, 2), ...row(16, 8, 4)]);
LV(7, 'a', 'big_six', [R(0, 0, 18, 16), ...col(18, 6, 2, 0, 16), ...row(16, 8, 4)]);
LV(8, 'a', 'grid', [...grid(3, 2, 0, 0, 24, 16), ...row(16, 8, 2)]);
LV(9, 'a', 'grid', grid(3, 3));
LV(12, 'a', 'grid', grid(4, 3));
LV(16, 'a', 'grid', grid(4, 4));

/* ---------- 橫式：一個合併／共用聊天室（右側 4 欄） ---------- */
const LS = (n: number, key: string, name: PresetNameKey, streams: GridRect[]) => add('L', 's', n, key, name, { streams, chats: [R(20, 0, 4, 24)] });
LS(2, 'a', 'rows2', col(0, 20, 2));
LS(2, 'b', 'cols2', row(0, 24, 2, 0, 20));
LS(3, 'a', 'top2_bottom', [...row(0, 12, 2, 0, 20), R(0, 12, 20, 12)]);
LS(3, 'b', 'big_two', [R(0, 0, 20, 16), ...row(16, 8, 2, 0, 20)]);
LS(4, 'a', 'quad', grid(2, 2, 0, 0, 20));
LS(4, 'b', 'top_bottom3', [R(0, 0, 20, 16), ...row(16, 8, 3, 0, 20)]);
LS(4, 'c', 'big_three', [R(0, 0, 14, 24), ...col(14, 6, 3)]);
LS(5, 'a', 'top2_bottom3', [...row(0, 12, 2, 0, 20), ...row(12, 12, 3, 0, 20)]);
LS(5, 'b', 'big_four', [R(0, 0, 14, 24), ...col(14, 6, 4)]);
LS(6, 'a', 'grid2x3', grid(2, 3, 0, 0, 20));
LS(6, 'b', 'grid3x2', [...row(0, 12, 3, 0, 20), ...row(12, 12, 3, 0, 20)]);
LS(6, 'c', 'big_five', [R(0, 0, 14, 16), ...col(14, 6, 2, 0, 16), ...row(16, 8, 3, 0, 20)]);

/* ---------- 橫式：每路各一個聊天室 ----------
 * 原生聊天室有自己的標題列、橫幅與輸入框：768px 高的螢幕上，聊天格少於 10 列（約 280px）就幾乎看不到訊息，
 * 寬度少於 4 欄（約 230px）工具列也放不下。這裡的聊天格因此一律至少 10 列、4 欄。 */
const LE = (n: number, key: string, name: PresetNameKey, slots: Slots) => add('L', 'e', n, key, name, slots);
LE(1, 'a', 'chat_right', beside([R(0, 0, 24, 24)], 4));
LE(1, 'b', 'chat_left', { streams: [R(4, 0, 20, 24)], chats: [R(0, 0, 4, 24)] });
LE(2, 'a', 'side_by_side', beside(row(0, 24, 2), 4));
LE(2, 'b', 'pairs_stacked', beside(col(0, 24, 2), 6));
LE(2, 'c', 'video_top', under(row(0, 24, 2), 14));
LE(3, 'a', 'video_top', under(row(0, 24, 3), 12));
LE(3, 'b', 'tall_chat', under(row(0, 24, 3), 8));
LE(3, 'c', 'big_two', { streams: [R(0, 0, 14, 14), ...col(14, 10, 2, 0, 14)], chats: row(14, 10, 3) });
LE(4, 'a', 'quad_pairs', beside(grid(2, 2), 4));
LE(4, 'b', 'chat_column', { streams: grid(2, 2, 0, 0, 16), chats: grid(2, 2, 16, 0, 8) });
LE(5, 'a', 'video_top', { streams: [R(0, 0, 12, 14), ...grid(2, 2, 12, 0, 12, 14)], chats: [R(0, 14, 8, 10), ...row(14, 10, 4, 8, 16)] });
LE(5, 'b', 'chat_column', { streams: [...grid(2, 2, 0, 0, 12, 16), R(0, 16, 12, 8)], chats: [...row(0, 12, 3, 12, 12), R(12, 12, 4, 12), R(16, 12, 8, 12)] });
LE(6, 'a', 'video_top', { streams: grid(3, 2, 0, 0, 24, 14), chats: row(14, 10, 6) });
LE(6, 'b', 'chat_column', { streams: grid(2, 3, 0, 0, 12), chats: grid(3, 2, 12, 0, 12) });

/* ---------- 直式：僅串流 ---------- */
const PV = (n: number, key: string, name: PresetNameKey, streams: GridRect[]) => add('P', 'v', n, key, name, { streams, chats: [] });
PV(1, 'a', 'full', [R(0, 0, 24, 24)]);
PV(2, 'a', 'rows2', col(0, 24, 2));
PV(2, 'b', 'big_small', [R(0, 0, 24, 16), R(0, 16, 24, 8)]);
PV(3, 'a', 'rows3', col(0, 24, 3));
PV(3, 'b', 'top_bottom2', [R(0, 0, 24, 12), ...row(12, 12, 2)]);
PV(3, 'c', 'tall_main', [R(0, 0, 24, 16), ...row(16, 8, 2)]);
PV(4, 'a', 'rows4', col(0, 24, 4));
PV(4, 'b', 'quad', grid(2, 2));
PV(4, 'c', 'big_three', [R(0, 0, 24, 15), ...row(15, 9, 3)]);
PV(5, 'a', 'big_four', [R(0, 0, 24, 12), ...grid(2, 2, 0, 12, 24, 12)]);
PV(5, 'b', 'rows3_plus2', [...col(0, 24, 3, 0, 18), ...row(18, 6, 2)]);
PV(6, 'a', 'grid2x3', grid(2, 3));
PV(6, 'b', 'big_five', [R(0, 0, 24, 12), ...row(12, 6, 2), ...row(18, 6, 3)]);
PV(6, 'c', 'two_main_four', [...col(0, 24, 2, 0, 12), ...grid(2, 2, 0, 12, 24, 12)]);
PV(7, 'a', 'big_six', [R(0, 0, 24, 6), ...grid(2, 3, 0, 6, 24, 18)]);
PV(8, 'a', 'grid', grid(2, 4));
PV(9, 'a', 'grid', grid(3, 3));
PV(12, 'a', 'grid', grid(3, 4));
PV(16, 'a', 'grid', grid(4, 4));

/* ---------- 直式：一個合併／共用聊天室（下方滿寬） ---------- */
const PS = (n: number, key: string, name: PresetNameKey, streams: GridRect[], chatRows: number) =>
    add('P', 's', n, key, name, { streams, chats: [R(0, 24 - chatRows, 24, chatRows)] });
PS(2, 'a', 'rows2', col(0, 24, 2, 0, 16), 8);
PS(2, 'b', 'cols2', row(0, 12, 2), 12);
PS(3, 'a', 'rows3', col(0, 24, 3, 0, 18), 6);
PS(3, 'b', 'big_two', [R(0, 0, 24, 10), ...row(10, 6, 2)], 8);
PS(4, 'a', 'quad', grid(2, 2, 0, 0, 24, 18), 6);
PS(4, 'b', 'big_three', [R(0, 0, 24, 10), ...row(10, 6, 3)], 8);
PS(5, 'a', 'big_four', [R(0, 0, 24, 6), ...grid(2, 2, 0, 6, 24, 12)], 6);
PS(5, 'b', 'top2_bottom3', [...row(0, 9, 2), ...row(9, 9, 3)], 6);
PS(6, 'a', 'grid2x3', grid(2, 3, 0, 0, 24, 18), 6);
PS(6, 'b', 'grid3x2', grid(3, 2, 0, 0, 24, 18), 6);

/* ---------- 直式：每路各一個聊天室 ---------- */
/* 1080 寬的直式螢幕上，聊天格少於 6 欄（270px）原生聊天室只剩幾個字寬、工具列放不下 */
const PE = (n: number, key: string, name: PresetNameKey, slots: Slots) => add('P', 'e', n, key, name, slots);
PE(1, 'a', 'chat_bottom', under([R(0, 0, 24, 24)], 8));
PE(1, 'b', 'half_half', under([R(0, 0, 24, 24)], 12));
PE(2, 'a', 'video_top', { streams: col(0, 24, 2, 0, 16), chats: row(16, 8, 2) });
PE(2, 'b', 'alternate', under(col(0, 24, 2), 6));
PE(2, 'c', 'side_by_side', beside(col(0, 24, 2), 8));
PE(3, 'a', 'video_top', { streams: col(0, 24, 3, 0, 18), chats: row(18, 6, 3) });
PE(3, 'b', 'side_by_side', beside(col(0, 24, 3), 8));
PE(4, 'a', 'side_by_side', beside(col(0, 24, 4), 8));
PE(4, 'b', 'video_top', { streams: grid(2, 2, 0, 0, 24, 18), chats: row(18, 6, 4) });
PE(4, 'c', 'quad_pairs', under(grid(2, 2), 6));
PE(5, 'b', 'stacked_pairs', join({ streams: row(0, 6, 2), chats: row(12, 6, 2) }, { streams: row(6, 6, 3), chats: row(18, 6, 3) }));
PE(6, 'b', 'cols3_pairs', under(grid(3, 2), 6));

/* ---------- 兩個聊天室：把共用聊天室拆成 Twitch 與其他平台（橫式上下、直式左右） ---------- */
for (const p of presets.filter(q => q.mode === 's')) {
    const c = p.chats[0];
    const chats = p.orientation === 'L'
        ? [R(c.x, c.y, c.w, c.h / 2), R(c.x, c.y + c.h / 2, c.w, c.h / 2)]
        : [R(c.x, c.y, c.w / 2, c.h), R(c.x + c.w / 2, c.y, c.w / 2, c.h)];
    add(p.orientation, 'm', p.count, p.id.slice(-1), p.nameKey, { streams: p.streams, chats });
}

export const LAYOUT_CATALOG: readonly LayoutPresetSpec[] = presets;

const byId = new Map(presets.map(p => [p.id, p]));
export const catalogPreset = (id: string): LayoutPresetSpec | undefined => byId.get(id);

export const presetsFor = (orientation: ScreenOrientation, mode: PresetMode, count: number): LayoutPresetSpec[] =>
    presets.filter(p => p.orientation === orientation && p.mode === mode && p.count === count);

export const orientationOf = (aspect: number): ScreenOrientation => (aspect < 1 ? 'P' : 'L');

import type { LayoutType } from './layoutUtils';
import type { ChatRole } from '../types/canvas';
import { MIN_STREAM_CELLS, MIN_CHAT_ROWS, MIN_CHAT_COLS, MAX_CHAT_COLS } from '../components/Canvas/sizeLimits';
import { catalogPreset, type LayoutPresetSpec } from './layoutCatalog';



/**
 * Calculates a balanced grid layout for N items within a 24x24 container.
 * Used for N <= 16.
 */
export const calculateAutoGridLayout = (count: number): { x: number, y: number, w: number, h: number }[] => {
    const specs: { x: number, y: number, w: number, h: number }[] = [];

    // Grid Logic Configuration
    let cols = 1;
    let rows = 1;

    // Define grid structure based on count
    if (count <= 1) { cols = 1; rows = 1; }
    else if (count <= 2) { cols = 2; rows = 1; }
    else if (count <= 4) { cols = 2; rows = 2; }
    else if (count <= 6) { cols = 3; rows = 2; }
    else if (count <= 9) { cols = 3; rows = 3; }
    else if (count <= 12) { cols = 4; rows = 3; }
    else { cols = 4; rows = 4; } // Max 16

    // Avoid NaN if count is 0
    if (count === 0) return [];

    const cellW = Math.floor(24 / cols);
    const cellH = Math.floor(24 / rows);

    for (let i = 0; i < count; i++) {
        // Horizontal-First: Fill columns first (right), then rows (down)
        // r = floor(i / cols)
        // c = i % cols
        const r = Math.floor(i / cols);
        const c = i % cols;

        specs.push({
            x: c * cellW,
            y: r * cellH,
            w: cellW,
            h: cellH
        });
    }

    return specs;
};

// Define layout types
// shared_chat：N 路串流共用 1 個聊天室（聊天室標頭分頁切換顯示哪一路）
export type LayoutMode = 'video_only' | 'with_chat' | 'shared_chat';

export interface LayoutTemplate {
    id: string;
    nameKey: string; // i18n key or simple name for now
    icon: string; // Lucide icon name or similar (string identifier)
    count: number; // Required stream count
    type: LayoutMode;
    // Function to generate items for N streams
    // contentId can be number (streamId) or null (empty slot)
    // aspect：畫布寬高比（W/H），16:9 感知的版型用它算格數；其餘版型忽略
    generate: (streamIds: (number | string | null)[], aspect: number) => any[];
}

// ==================================================================================
// 版型填滿與排法選擇
// ==================================================================================
//
// 畫布是 24 欄 × 24 列、依視窗寬高等分，所以格子不是正方形：一塊 w×h 格的像素比例是
// (w/h)·aspect。使用者裁定「上下、左右都不留空」：版型一律把整塊區域填滿，寧可播放器內有黑邊，
// 也不要畫布上有空白。螢幕比例（aspect）用在「選排法」：同樣 N 路，挑每路實際 16:9 畫面最大的那種。

const DEFAULT_ASPECT = 16 / 9;
// 串流最小邊長、聊天室欄寬範圍只有 Canvas/sizeLimits.ts 一份（縮放、推擠、版型共用）
export { MIN_CHAT_COLS, MAX_CHAT_COLS };
/** 聊天室欄的預設寬度；聊天室滿高 */
export const DEFAULT_CHAT_COLS = 4;
/** 工具列寬度選單的三段：窄／標準／寬 */
export const CHAT_WIDTH_STEPS = [3, 4, 6] as const;

/** 聊天室欄寬夾進合法範圍（0 = 收合，見 canvasItemOps.collapseChats，不經過這裡） */
export const clampChatCols = (cols: number): number =>
    Math.max(MIN_CHAT_COLS, Math.min(MAX_CHAT_COLS, Math.round(Number.isFinite(cols) ? cols : DEFAULT_CHAT_COLS)));

/** 畫布寬高比，與 gridConfig 同源（SimpleCanvas 以 window.innerWidth/innerHeight 切格） */
export const getCanvasAspect = (): number => {
    if (typeof window === 'undefined' || !window.innerWidth || !window.innerHeight) return DEFAULT_ASPECT;
    return window.innerWidth / window.innerHeight;
};

export interface Tile { x: number; y: number; w: number; h: number }
export interface FitArea { x0: number; cols: number; rows: number }
export interface GridRect { x: number; y: number; w: number; h: number }

const FULL_AREA: FitArea = { x0: 0, cols: 24, rows: 24 };

/**
 * K×R 格線在 area 內每格的欄寬、列高（可為小數）。
 * 預設列高低於最小尺寸時夾到 6、畫布往下長；minRows = 0 表示不夾，一律留在 area 的高度內。
 */
function cellSize(K: number, R: number, area: FitArea, minRows: number = MIN_STREAM_CELLS) {
    const cw = area.cols / K;
    const rh = Math.max(minRows, area.rows / R);
    return { cw, rh, fits: area.rows / R >= MIN_STREAM_CELLS };
}

/** 一個 cw×rh 格視窗裡實際 16:9 畫面的邊長指標（寬 cw·aspect、高 rh·16/9 取小者），用來比較哪種排法畫面最大 */
const pictureSize = (cw: number, rh: number, aspect: number) => Math.min(cw * aspect, (rh * 16) / 9);

/**
 * 把以 tile 描述的版型結構換算成整數格，並把 area 完全填滿。
 * 以邊界取整（第 i 條欄線在 round(i·cols/K)）而不是各格各自取整，相鄰視窗不會有縫也不會重疊，
 * 除不盡的格數分散到各欄。tile 座標可以是小數（最後一列撐滿整列時會用到）。
 */
export function fitTiles(tiles: Tile[], _aspect: number = DEFAULT_ASPECT, area: FitArea = FULL_AREA): GridRect[] {
    return placeTiles(tiles, area, MIN_STREAM_CELLS);
}

function placeTiles(tiles: Tile[], area: FitArea, minRows: number): GridRect[] {
    if (tiles.length === 0) return [];
    const K = Math.max(...tiles.map(t => t.x + t.w));
    const R = Math.max(...tiles.map(t => t.y + t.h));
    const { cw, rh } = cellSize(K, R, area, minRows);
    const colEdge = (i: number) => area.x0 + Math.round(i * cw);
    const rowEdge = (j: number) => Math.round(j * rh);
    return tiles.map(t => {
        const x = colEdge(t.x), y = rowEdge(t.y);
        return { x, y, w: colEdge(t.x + t.w) - x, h: rowEdge(t.y + t.h) - y };
    });
}

/** k 欄均分的格線 tile；最後一列不滿時把該列的格子撐寬、填滿整列 */
function gridTiles(count: number, k: number): Tile[] {
    const tiles: Tile[] = [];
    const lastRowCount = count % k || k;
    const lastRow = Math.ceil(count / k) - 1;
    for (let i = 0; i < count; i++) {
        const r = Math.floor(i / k);
        if (r === lastRow) {
            const w = k / lastRowCount;
            tiles.push({ x: (i % k) * w, y: r, w, h: 1 });
        } else {
            tiles.push({ x: i % k, y: r, w: 1, h: 1 });
        }
    }
    return tiles;
}

/**
 * 在 area 內挑每路實際畫面最大的 k 欄格線，填滿 area 並回傳各路的格子。
 * 先找每格都不小於 6×6 的排法；怎麼排都塞不下時（例如 13 路以上加右側聊天室欄、或聊天室調寬後
 * 串流區只剩 16 欄），改成「每格可以小於下限、但整個留在 area 高度內」的多欄網格。
 * 舊版這時所有 k 的畫面大小都被夾成同一個值，平手取 k = 1，結果所有直播疊成一欄、往下長到 78～96 列。
 */
function bestGridRects(n: number, aspect: number, area: FitArea): GridRect[] {
    const maxK = Math.max(1, Math.min(n, Math.floor(area.cols / MIN_STREAM_CELLS)));
    let best: { k: number; score: number } | null = null;
    for (let k = 1; k <= maxK; k++) {
        const { cw, rh, fits } = cellSize(k, Math.ceil(n / k), area);
        if (!fits) continue;
        // 同級比每路實際畫面大小（以一般格計，最後一列撐寬的格只會更大）
        const score = pictureSize(cw, rh, aspect);
        if (!best || score > best.score) best = { k, score };
    }
    if (best) return placeTiles(gridTiles(n, best.k), area, MIN_STREAM_CELLS);

    for (let k = 1; k <= n; k++) {
        const { cw, rh } = cellSize(k, Math.ceil(n / k), area, 0);
        const score = pictureSize(cw, rh, aspect);
        if (!best || score > best.score) best = { k, score };
    }
    return placeTiles(gridTiles(n, best!.k), area, 0);
}

/**
 * 通用版面：串流填滿左側、聊天室在最右側一欄（寬 chatCols、多個時上下平分）。
 * 手動新增視窗後的自動重排、共用聊天室版型、聊天室調寬／收合都走這裡；沒有聊天室時串流填滿整個畫布。
 * chatCols = 0 表示聊天室收合：串流填滿全寬，聊天室格子寬 0、貼在最右緣（x = 24）。
 * 回傳 streams 與 chats 兩組格子（依序對應呼叫端的視窗順序）。
 */
export function generateColumnLayout(
    nStreams: number,
    nChats: number,
    aspect: number = DEFAULT_ASPECT,
    chatWidth: number = DEFAULT_CHAT_COLS,
): { streams: GridRect[]; chats: GridRect[] } {
    const chatCols = columnChatCols(nChats, chatWidth);
    const streamArea: FitArea = { x0: 0, cols: 24 - chatCols, rows: 24 };
    const streams = nStreams > 0 ? bestGridRects(nStreams, aspect, streamArea) : [];
    return { streams, chats: columnChatRects(nChats, chatCols) };
}

const columnChatCols = (nChats: number, chatWidth: number) =>
    nChats > 0 ? (chatWidth === 0 ? 0 : clampChatCols(chatWidth)) : 0;

/** 右側聊天室欄：寬 chatCols、多個時上下平分（每個至少 MIN_CHAT_ROWS 列） */
function columnChatRects(nChats: number, chatCols: number): GridRect[] {
    const chats: GridRect[] = [];
    const rh = Math.max(MIN_CHAT_ROWS, 24 / nChats);
    for (let i = 0; i < nChats; i++) {
        const y = Math.round(i * rh);
        chats.push({ x: 24 - chatCols, y, w: chatCols, h: Math.round((i + 1) * rh) - y });
    }
    return chats;
}

/**
 * generateColumnLayout 在「任何」螢幕比例下可能產生的所有版面（依欄數 k 列舉，兩種列高規則都列）。
 * 比例只用來挑 k；選定 k 之後的擺法與比例無關。所以「現況是不是標準欄式排法」要拿這份清單比對，
 * 不能拿目前比例重排一次來比——使用者縮放瀏覽器後比例變了，挑出的 k 不同，會把標準版面誤判成自訂排法。
 * 串流依位置（上→下、左→右）排序後與 streams 逐一對應（與 layoutColumns 的配對順序相同）。
 */
export function columnLayoutVariants(nStreams: number, nChats: number, chatWidth: number): { streams: GridRect[]; chats: GridRect[] }[] {
    const chatCols = columnChatCols(nChats, chatWidth);
    const chats = columnChatRects(nChats, chatCols);
    if (nStreams === 0) return [{ streams: [], chats }];
    const area: FitArea = { x0: 0, cols: 24 - chatCols, rows: 24 };
    const variants: { streams: GridRect[]; chats: GridRect[] }[] = [];
    for (let k = 1; k <= nStreams; k++) {
        for (const minRows of [MIN_STREAM_CELLS, 0]) variants.push({ streams: placeTiles(gridTiles(nStreams, k), area, minRows), chats });
    }
    return variants;
}

/**
 * N 路串流 + 1 個共用聊天室（聊天室固定在最右側、滿高）。
 * 串流區（24 − 聊天室寬）裡列舉 k 欄的格線，挑每路實際畫面最大的排法，並把串流區完全填滿。
 * 16:9 螢幕上 4 路＝田字、3 路＝上 2 下 1（下面那格撐滿整列）、2 路＝上下疊（比左右並排的畫面大）。
 */
export function generateSharedChatLayout(
    streamIds: (number | string | null)[],
    aspect: number = DEFAULT_ASPECT,
    chatContentId: number | string | null = streamIds[0] ?? null,
    chatCols: number = DEFAULT_CHAT_COLS,
): any[] {
    const n = Math.max(1, streamIds.length);
    const { streams, chats } = generateColumnLayout(n, 1, aspect, chatCols);
    const items: any[] = streams.map((r, i) => ({ type: 'stream', ...r, contentId: streamIds[i] ?? null }));
    items.push({ type: 'chat', ...chats[0], contentId: chatContentId, sharedChat: true });
    return items;
}

/** 直式螢幕下方聊天室的高度範圍（列） */
export const bottomChatRows = (rows: number): number =>
    Math.max(MIN_CHAT_ROWS, Math.min(12, Math.round(Number.isFinite(rows) ? rows : 8)));

/** 串流填滿上方、聊天室在最下面一列（多個時左右平分） */
export function generateBottomChatLayout(
    nStreams: number,
    nChats: number,
    aspect: number,
    chatRows: number,
): { streams: GridRect[]; chats: GridRect[] } {
    const rows = bottomChatRows(chatRows);
    const streams = nStreams > 0 ? bestGridRects(nStreams, aspect, { x0: 0, cols: 24, rows: 24 - rows }) : [];
    const chats = Array.from({ length: nChats }, (_, i) => {
        const x = Math.round((i * 24) / nChats);
        return { x, y: 24 - rows, w: Math.round(((i + 1) * 24) / nChats) - x, h: rows };
    });
    return { streams, chats };
}

export interface SharedChatSpec { contentId: number | string | null; chatRole?: ChatRole }

/**
 * 新增／移除串流後重產共用聊天室版面：保留聊天室的數量、角色與位置（右側欄或下方列）。
 * size 是右側欄寬（格）或下方列高（格）。
 */
export function generateSharedLayout(
    streamIds: (number | string | null)[],
    aspect: number,
    chats: SharedChatSpec[],
    size: number,
    placement: 'right' | 'bottom',
): any[] {
    const n = Math.max(1, streamIds.length);
    const rects = placement === 'bottom'
        ? generateBottomChatLayout(n, chats.length, aspect, size)
        : generateColumnLayout(n, chats.length, aspect, size);
    return [
        ...rects.streams.map((r, i) => ({ type: 'stream', ...r, contentId: streamIds[i] ?? null })),
        ...rects.chats.map((r, i) => ({
            type: 'chat', ...r, contentId: chats[i].contentId, sharedChat: true,
            ...(chats[i].chatRole ? { chatRole: chats[i].chatRole } : {}),
        })),
    ];
}

/** 預排版型產生畫布 item 規格。chats 依序對應版型的聊天室格子（每路一聊時對應同序號的直播） */
export function presetSpecs(preset: LayoutPresetSpec, streamIds: (number | string | null)[], chats: SharedChatSpec[]): any[] {
    const shared = preset.mode === 's' || preset.mode === 'm';
    return [
        ...preset.streams.map((r, i) => ({ type: 'stream', ...r, contentId: streamIds[i] ?? null })),
        ...preset.chats.map((r, i) => (shared
            ? { type: 'chat', ...r, contentId: chats[i]?.contentId ?? null, sharedChat: true, ...(chats[i]?.chatRole ? { chatRole: chats[i].chatRole } : {}) }
            : { type: 'chat', ...r, contentId: streamIds[i] ?? null })),
    ];
}

/** 沿用預排版型幾何的版型（舊版型裡串流窄於下限或留空洞的那幾個） */
const fromCatalog = (presetId: string) => (streamIds: (number | string | null)[]) =>
    presetSpecs(catalogPreset(presetId)!, streamIds, []);

/** 以 tile 結構定義的純串流版型 */
const tileTemplate = (tiles: Tile[]) =>
    (streamIds: (number | string | null)[], aspect: number) =>
        fitTiles(tiles, aspect).map((r, i) => ({ type: 'stream', ...r, contentId: streamIds[i] ?? null }));

/**
 * Generates a standard layout for N streams.
 * Priority: Matches explicit template -> Falls back to Auto Grid
 */
export const getStandardLayout = (count: number, mode: LayoutMode = 'video_only'): any[] => {
    const targetTemplateId = `template-${count}-${mode === 'video_only' ? 'landscape' : 'chat'}`;
    const standardTemplate = layoutTemplates.find(t => t.id === targetTemplateId);

    if (standardTemplate) {
        // Generate placeholder IDs if not provided
        const ids = Array(count).fill(null);
        return standardTemplate.generate(ids, DEFAULT_ASPECT);
    }

    // Fallback: Auto Grid
    const specs = calculateAutoGridLayout(count);
    return specs.map(spec => ({
        type: 'stream',
        x: spec.x,
        y: spec.y,
        w: spec.w,
        h: spec.h
    }));
};

/**
 * 快捷鍵 Alt+1～6、Alt+9 對應的版型：與動態島布局清單「僅串流」分頁裡同路數的那一格相同。
 */
export const templateIdForLayoutType = (layout: LayoutType): string =>
    layout === 9 ? 'template-9-grid' : `template-${layout}-landscape`;

/**
 * Generates a Layout Spec (CanvasItems) based on a template ID and provided stream IDs.
 */
export const generateLayoutFromTemplate = (
    templateId: string,
    streamIds: (number | string)[],
    aspect: number = DEFAULT_ASPECT,
): any[] => {
    const template = layoutTemplates.find(t => t.id === templateId);
    if (!template) return [];

    // Ensure we have enough IDs, fill with null if needed
    const paddedIds: (number | string | null)[] = [...streamIds];
    while (paddedIds.length < template.count) {
        paddedIds.push(null);
    }

    return template.generate(paddedIds, aspect);
}

export const layoutTemplates: LayoutTemplate[] = [
    // ==================================================================================
    // 1. VIDEO ONLY MODE (一般橫向/網格)
    // ==================================================================================
    {
        id: 'template-1-landscape',
        nameKey: 'layout.t_1_v',
        icon: 'Square',
        count: 1,
        type: 'video_only',
        generate: (streamIds) => [
            { type: 'stream', x: 0, y: 0, w: 24, h: 24, contentId: streamIds[0] ?? null }
        ]
    },
    // 2～6 路：結構（主次、欄列）與圖示不變，以 tile 描述並填滿整個畫布
    {
        id: 'template-2-landscape',
        nameKey: 'layout.t_2_v',
        icon: 'Columns2',
        count: 2,
        type: 'video_only',
        generate: tileTemplate([
            { x: 0, y: 0, w: 1, h: 1 }, { x: 1, y: 0, w: 1, h: 1 },
        ])
    },
    {
        id: 'template-3-landscape', // Renamed from focus to landscape for consistency as default "3-person"
        nameKey: 'layout.t_3_v',
        icon: 'PanelLeft',
        count: 3,
        type: 'video_only',
        generate: tileTemplate([
            { x: 0, y: 0, w: 2, h: 2 }, // Main
            { x: 2, y: 0, w: 1, h: 1 }, // Top Right
            { x: 2, y: 1, w: 1, h: 1 }, // Bottom Right
        ])
    },
    {
        id: 'template-4-landscape',
        nameKey: 'layout.t_4_v',
        icon: 'LayoutGrid',
        count: 4,
        type: 'video_only',
        generate: tileTemplate(gridTiles(4, 2))
    },
    {
        id: 'template-5-landscape',
        nameKey: 'layout.t_5_v',
        icon: 'Columns3',
        count: 5,
        type: 'video_only',
        generate: tileTemplate([
            // Left Col
            { x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 1, w: 1, h: 1 },
            // Center Main
            { x: 1, y: 0, w: 2, h: 2 },
            // Right Col
            { x: 3, y: 0, w: 1, h: 1 }, { x: 3, y: 1, w: 1, h: 1 },
        ])
    },
    {
        id: 'template-6-landscape',
        nameKey: 'layout.t_6_v',
        icon: 'Grid3x3',
        count: 6,
        type: 'video_only',
        generate: tileTemplate(gridTiles(6, 3))
    },

    // ==================================================================================
    // 2. WITH CHAT MODE (包含聊天室 - 嚴格 4 格寬)
    // ==================================================================================
    {
        id: 'template-1-chat',
        nameKey: 'layout.t_1_c',
        icon: 'Square',
        count: 1,
        type: 'with_chat',
        generate: (streamIds) => [
            { type: 'stream', x: 0, y: 0, w: 20, h: 24, contentId: streamIds[0] ?? null }, // 24 - 4 = 20
            { type: 'chat', x: 20, y: 0, w: 4, h: 24, contentId: streamIds[0] ?? null }    // Fixed 4w
        ]
    },
    {
        id: 'template-2-chat',
        nameKey: 'layout.t_2_c',
        icon: 'Columns2',
        count: 2,
        type: 'with_chat',
        generate: (streamIds) => {
            // Split 24 into 2 blocks of 12.
            // Each block: Stream 8w + Chat 4w = 12w.
            const items: any[] = [];
            // Slot 1
            items.push({ type: 'stream', x: 0, y: 0, w: 8, h: 24, contentId: streamIds[0] ?? null });
            items.push({ type: 'chat', x: 8, y: 0, w: 4, h: 24, contentId: streamIds[0] ?? null });
            // Slot 2
            items.push({ type: 'stream', x: 12, y: 0, w: 8, h: 24, contentId: streamIds[1] ?? null });
            items.push({ type: 'chat', x: 20, y: 0, w: 4, h: 24, contentId: streamIds[1] ?? null });
            return items;
        }
    },
    {
        id: 'template-3-chat',
        nameKey: 'layout.t_3_c',
        icon: 'PanelLeft',
        count: 3,
        type: 'with_chat',
        generate: (streamIds) => {
            // N=3 With Chat: 2 Rows
            // Top Row: 3 Streams (8x12 each)
            // Bottom Row: 3 Chats (8x12 each)
            const items: any[] = [];

            // Top Row: Streams
            for (let i = 0; i < 3; i++) {
                items.push({ type: 'stream', x: i * 8, y: 0, w: 8, h: 12, contentId: streamIds[i] ?? null });
            }

            // Bottom Row: Chats
            for (let i = 0; i < 3; i++) {
                items.push({ type: 'chat', x: i * 8, y: 12, w: 8, h: 12, contentId: streamIds[i] ?? null });
            }
            return items;
        }
    },
    {
        id: 'template-4-chat',
        nameKey: 'layout.t_4_c',
        icon: 'LayoutGrid',
        count: 4,
        type: 'with_chat',
        generate: (streamIds) => {
            // 2x2 Grid. Each cell 12x12.
            // Cell: Stream 8w + Chat 4w.
            const items: any[] = [];
            // Row 1
            items.push({ type: 'stream', x: 0, y: 0, w: 8, h: 12, contentId: streamIds[0] ?? null });
            items.push({ type: 'chat', x: 8, y: 0, w: 4, h: 12, contentId: streamIds[0] ?? null });

            items.push({ type: 'stream', x: 12, y: 0, w: 8, h: 12, contentId: streamIds[1] ?? null });
            items.push({ type: 'chat', x: 20, y: 0, w: 4, h: 12, contentId: streamIds[1] ?? null });

            // Row 2
            items.push({ type: 'stream', x: 0, y: 12, w: 8, h: 12, contentId: streamIds[2] ?? null });
            items.push({ type: 'chat', x: 8, y: 12, w: 4, h: 12, contentId: streamIds[2] ?? null });

            items.push({ type: 'stream', x: 12, y: 12, w: 8, h: 12, contentId: streamIds[3] ?? null });
            items.push({ type: 'chat', x: 20, y: 12, w: 4, h: 12, contentId: streamIds[3] ?? null });
            return items;
        }
    },

    {
        id: 'template-6-chat',
        nameKey: 'layout.t_6_c',
        icon: 'Grid3x3',
        count: 6,
        type: 'with_chat',
        generate: fromCatalog('LE6a'),
    },

    // ==================================================================================
    // 2b. SHARED CHAT MODE（N 串 + 1 個共用聊天室）
    // ==================================================================================
    ...[2, 3, 4].map((n): LayoutTemplate => ({
        id: `template-${n}-sharedchat`,
        nameKey: `layout.t_${n}_sc`,
        icon: 'PanelRight',
        count: n,
        type: 'shared_chat',
        generate: (streamIds, aspect) => generateSharedChatLayout(streamIds.slice(0, n), aspect),
    })),

    // ==================================================================================
    // 3. SPECIAL / CREATIVE (Video Only Presets exposed as Custom or Special)
    // ==================================================================================
    {
        id: 'template-5-cinema',
        nameKey: 'layout.t_5_cinema',
        icon: 'Monitor',
        count: 5,
        type: 'video_only',
        generate: (streamIds) => [
            { type: 'stream', x: 0, y: 0, w: 24, h: 14, contentId: streamIds[0] ?? null }, // Main
            { type: 'stream', x: 0, y: 14, w: 6, h: 10, contentId: streamIds[1] ?? null },
            { type: 'stream', x: 6, y: 14, w: 6, h: 10, contentId: streamIds[2] ?? null },
            { type: 'stream', x: 12, y: 14, w: 6, h: 10, contentId: streamIds[3] ?? null },
            { type: 'stream', x: 18, y: 14, w: 6, h: 10, contentId: streamIds[4] ?? null }
        ]
    },
    {
        id: 'template-7-cinema',
        nameKey: 'layout.t_7_cinema',
        icon: 'Monitor',
        count: 7,
        type: 'video_only',
        generate: fromCatalog('LV7a'),
    },

    // High Density Grids (Defined for standard access)
    {
        id: 'template-8-grid',
        nameKey: 'layout.t_8_grid',
        icon: 'LayoutGrid',
        count: 8,
        type: 'video_only',
        generate: fromCatalog('LV8a'),
    },
    {
        id: 'template-9-grid',
        nameKey: 'layout.t_9_grid',
        icon: 'Grid3x3',
        count: 9,
        type: 'video_only',
        generate: (streamIds) => calculateAutoGridLayout(9).map((spec, i) => ({
            type: 'stream', ...spec, contentId: streamIds[i] ?? null
        }))
    },
    {
        id: 'template-12-grid',
        nameKey: 'layout.t_12_grid',
        icon: 'Grid3x3',
        count: 12,
        type: 'video_only',
        generate: (streamIds) => calculateAutoGridLayout(12).map((spec, i) => ({
            type: 'stream', ...spec, contentId: streamIds[i] ?? null
        }))
    },
    {
        id: 'template-16-grid',
        nameKey: 'layout.t_16_grid',
        icon: 'Grid',
        count: 16,
        type: 'video_only',
        generate: (streamIds) => calculateAutoGridLayout(16).map((spec, i) => ({
            type: 'stream', ...spec, contentId: streamIds[i] ?? null
        }))
    }
];

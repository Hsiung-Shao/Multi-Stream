import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import { useUIStore } from './useUIStore';
import { StreamData, parseStreamUrl, validateUrl } from '../utils/streamUtils';
import { defaultNewLevel, materializeLevel, streamLevel } from '../utils/audioLevels';
import i18n from '../i18n/i18n';
import { youtubeApi } from '../utils/youtubeApi';
import { upsertChannel } from '../features/youtube/YouTubeChannelRepository';
import { ChatLayoutType } from '../utils/chatLayoutUtils';
import { LayoutType, autoSelectLayout, isLayoutOverCapacity } from '../utils/layoutUtils';
import { CanvasItem, CanvasItemType, LayoutPreset } from '../types/canvas';
import { LayoutMode, LayoutTemplate, layoutTemplates, generateLayoutFromTemplate, calculateAutoGridLayout, getCanvasAspect, generateSharedLayout, presetSpecs, templateIdForLayoutType, DEFAULT_CHAT_COLS, clampChatCols, type SharedChatSpec } from '../utils/layoutPresets';
import { catalogPreset, orientationOf, presetsFor, type LayoutPresetSpec } from '../utils/layoutCatalog';
import { isSharedChatLayout, isSplitChat, hasBottomChat, repairSplitChats, fitChatColumn, streamContentIdsByPosition, retargetChatsOf, swapItemLayouts, selectMainStreamItemId, withSharedFlag, relayoutItems, collapseChats, expandChats, keepChatsCollapsed, chatsCollapsed, isCollapsedChat } from '../utils/canvasItemOps';
import { findAvailablePosition } from '../utils/layoutEngine';
// import { calculateDualDirectionLayout } from '../utils/layoutPresets'; // Removed old import
import { CustomLayout, LayoutSlot } from '../types/canvas';
import { layoutStorage } from '../utils/layoutStorage';
import { logEvent, isTrackingEnabled, track } from '../utils/analytics';
import { userSegmentationManager, FEATURE_FLAGS } from '../utils/userSegmentation';

interface StreamStoreState {
    streams: StreamData[];
    layout: LayoutType;
    layoutMode: 'auto' | 'canvas';
    userLayout: LayoutType | null;
    chatLayout: ChatLayoutType;

    // Canvas State
    canvasItems: CanvasItem[];
    presets: LayoutPreset[];
    customLayouts: CustomLayout[]; // User saved layouts

    // Actions
    addStream: (url: string, options?: { withChat?: boolean, withStream?: boolean, displayName?: string, targetWindowId?: string }) => Promise<{ success: boolean; message?: string; streamId?: number }>;
    removeStream: (id: number, forceRemove?: boolean) => void;
    moveStream: (fromIndex: number, toIndex: number) => void;
    setChatLayout: (layout: ChatLayoutType) => void;
    setLayout: (layout: LayoutType, isUserAction?: boolean) => void;
    updateStream: (id: number, updates: Partial<StreamData>) => void;
    setStreams: (streams: StreamData[]) => void;
    setAllMuted: (muted: boolean) => void;

    // Custom Layout Actions
    saveCustomLayout: (name: string) => Promise<void>;
    deleteCustomLayout: (id: string) => Promise<void>;
    renameCustomLayout: (id: string, newName: string) => Promise<void>;
    updateCustomLayoutFromCurrent: (id: string) => Promise<void>;
    applyCustomLayout: (id: string) => void;
    loadCustomLayoutsFromBackup: () => Promise<void>;

    // Canvas Actions
    setLayoutMode: (mode: 'auto' | 'canvas') => void;
    // Grid Mode
    gridMode: boolean;
    toggleGridMode: () => void;
    gridSize: { w: number; h: number };
    gridColumns: number;
    setGridSize: (size: { w: number; h: number }) => void;

    // Magnetic Mode
    magneticMode: boolean;
    toggleMagneticMode: () => void;

    addCanvasItem: (type: CanvasItemType, streamId: number | null) => void;
    removeCanvasItem: (itemId: string) => void;
    updateCanvasLayout: (items: any[]) => void;
    saveCurrentLayout: (name: string) => void;
    deleteLayout: (id: string) => void;
    applyLayout: (id: string) => void;

    addEmptyGroup: () => void;
    clearCanvasItems: () => void;
    // 短暫播放回復(short-play restore)
    lastActiveAt: number;
    touchLastActive: () => void;
    restoreSession: (data: { streams: StreamData[]; canvasItems: CanvasItem[]; layoutMode: 'auto' | 'canvas' }) => void;
    updateCanvasItem: (itemId: string, updates: Partial<CanvasItem>) => void;
    /** 兩個視窗互換位置與尺寸（i 不變，播放器不重建） */
    swapCanvasItems: (aId: string, bId: string) => void;
    /** 與「主畫面」（面積最大的串流視窗）互換位置 */
    setMainCanvasItem: (itemId: string) => void;
    syncCanvasWithStreams: () => void;

    // New Action
    applyAutoLayout: (mode: LayoutMode) => void;
    applyTemplateLayout: (templateId: string) => void;
    /** 套用布局清單的預排版型（utils/layoutCatalog） */
    applyPresetLayout: (presetId: string) => void;
    /** 打開合併聊天室時：停在其他平台分頁的共用聊天室切回 Twitch */
    showMergedInSharedChats: () => void;

    /** 右側聊天室欄的寬度偏好（格數 3～8）；重排、共用聊天室版型、展開收合的聊天室都用它 */
    chatColumnWidth: number;
    /** 調整聊天室欄寬：寫入偏好並把畫布重排成「串流在左、聊天室在右側一欄」（i 不變） */
    setChatColumnWidth: (cols: number) => void;
    /** 收合全部聊天室，串流填滿全寬（見 canvasItemOps 的收合表示法） */
    collapseChats: () => void;
    /** 展開收合的聊天室，恢復偏好寬度 */
    expandChats: () => void;
}


// Helper for Auto-Reflow
// Helper for Auto-Reflow (RGL handles packing, we just ensure basic initial placement)
// In RGL, if we add items at y: Infinity, it puts them at the bottom.
// We can just return items as is, or do basic initial grid assignment if needed.
// For migration, we'll simplify this to just ensure valid grid units.
const normalizeCanvasItems = (items: CanvasItem[]): CanvasItem[] => {
    // 收合的聊天室寬 0 是合法值（見 canvasItemOps），不能被下面的 `|| 6` 補成 6——那會把它放到畫布外（x = 24）
    return items.map(item => isCollapsedChat(item) ? item : ({
        ...item,
        layout: {
            x: item.layout.x ?? 0,
            y: item.layout.y ?? Infinity, // Put at bottom if undefined
            w: item.layout.w || 6,
            h: item.layout.h || 6
        }
    }));
};

/** 畫布同時最多幾路直播（空視窗與聊天室不算） */
export const MAX_STREAMS = 16;
/** addStream 因已達上限而失敗時回傳的 message（錯誤代碼；顯示文字由呼叫端用 i18n 的 quick_add.max_streams） */
export const MAX_STREAMS_REACHED = 'maxStreamsReached';

const isTwitchIn = (streams: readonly { id: number; platform: string }[]) => (id: number | string) =>
    streams.some(s => s.id === id && s.platform === 'twitch');

/** 版型規格 → 畫布 item：有內容的 item 沿用原本的 i（i 是畫布的 React key，一變播放器就重建） */
const materialize = (prev: readonly CanvasItem[], specs: any[]): CanvasItem[] => {
    const availableItems = [...prev];
    return specs.map(spec => {
        let existingId: string | null = null;

        // 只重用有內容的 item：空槽的 ID 帶著舊版面的配對語意（empty-stream-X ↔ empty-chat-X），
        // 沿用到新位置會讓之後的「新增串流填空槽」把聊天室配到不相鄰的槽（applyCustomLayout 同理）
        if (spec.contentId != null) {
            const matchIndex = availableItems.findIndex(item =>
                item.type === spec.type && item.contentId === spec.contentId
            );

            if (matchIndex !== -1) {
                existingId = availableItems[matchIndex].i;
                availableItems.splice(matchIndex, 1);
            }
        }

        return {
            i: existingId || `${spec.type}-${uuidv4()}-${spec.contentId || 'empty'}`,
            type: spec.type,
            contentId: spec.contentId || null,
            layout: { x: spec.x, y: spec.y, w: spec.w, h: spec.h },
            // 共用聊天室標記只跟著版型走：換成其他版型時重建的 item 不帶，沿用 ID 也不會殘留
            ...(spec.sharedChat ? { sharedChat: true } : {}),
            ...(spec.chatRole ? { chatRole: spec.chatRole } : {}),
        };
    });
};

/**
 * 預排版型（動態島布局清單）。直播少於版型路數時補空視窗；多於路數時只排前 N 路。
 * 共用聊天室預設指向 Twitch（合併開著時就會停在「合併」）；沒有同時兩種平台時，
 * 兩個聊天室的版型改用一個聊天室的同一款。
 */
const buildPresetCanvasItems = (
    state: Pick<StreamStoreState, 'streams' | 'canvasItems' | 'chatColumnWidth'>,
    requested: LayoutPresetSpec,
): CanvasItem[] => {
    const ids: (number | null)[] = state.streams.map(s => s.id);
    while (ids.length < requested.count) ids.push(null);
    const onLayout = ids.slice(0, requested.count).filter((id): id is number => id !== null);
    const isTwitch = isTwitchIn(state.streams);
    const twitch = onLayout.filter(id => isTwitch(id));
    const others = onLayout.filter(id => !isTwitch(id));
    const preset = requested.mode === 'm' && (twitch.length === 0 || others.length === 0)
        ? catalogPreset(requested.id.replace(/^(.)M/, '$1S'))!
        : requested;
    // 沿用「現有聊天室正在顯示、且仍在新版面上」的那一路，聊天室 item 才能沿用原本的 i
    const keep = (pool: number[]) => state.canvasItems.find(i => i.type === 'chat' && i.contentId != null && pool.includes(i.contentId))?.contentId ?? null;
    let chats: SharedChatSpec[] = [];
    if (preset.mode === 'm') {
        chats = [
            { contentId: keep(twitch) ?? twitch[0], chatRole: 'twitch' },
            { contentId: keep(others) ?? others[0], chatRole: 'other' },
        ];
    } else if (preset.mode === 's') {
        const pool = useUIStore.getState().chatMerge && twitch.length > 0 ? twitch : onLayout;
        chats = [{ contentId: keep(pool) ?? pool[0] ?? null }];
    }
    const items = materialize(state.canvasItems, presetSpecs(preset, ids, chats));
    // 橫式的右側聊天室欄沿用使用者調過的寬度（縮放後直播會過窄就維持版型原寬）
    return preset.orientation === 'L' && chats.length > 0 ? fitChatColumn(items, state.chatColumnWidth) : items;
};

/** 共用聊天室版面新增／移除一路後重產：聊天室數量、角色、位置（右側欄或下方列）都維持 */
const regenerateShared = (
    prev: readonly CanvasItem[],
    streamIds: number[],
    isTwitch: (id: number) => boolean,
    chatCols: number,
): any[] => {
    const split = isSplitChat(prev);
    const bottom = hasBottomChat(prev);
    const chats = prev.filter(i => i.type === 'chat')
        .sort((a, b) => Number(b.chatRole === 'twitch') - Number(a.chatRole === 'twitch'))
        .map(c => ({
            contentId: c.contentId ?? (split ? streamIds.find(id => isTwitch(id) === (c.chatRole === 'twitch')) : streamIds[0]) ?? null,
            chatRole: split ? c.chatRole : undefined,
        }));
    const size = bottom ? prev.find(i => i.type === 'chat')!.layout.h : chatCols;
    return generateSharedLayout(streamIds, getCanvasAspect(), chats, size, bottom ? 'bottom' : 'right');
};

/**
 * Alt+數字對應的版型 id（依序嘗試）。橫式沿用原本的版型，沒有的路數補預排版型；
 * 直式螢幕一律用直式的預排版型。畫布上有聊天室時沿用同類版型，不把聊天室拿掉。
 */
const hotkeyCandidates = (layout: LayoutType, items: readonly CanvasItem[], aspect: number): string[] => {
    const o = orientationOf(aspect);
    const hasChat = items.some(i => i.type === 'chat');
    const shared = hasChat && isSharedChatLayout(items);
    const split = shared && isSplitChat(items);
    // 該類第一款預排版型；清單依實測增刪過，不能假設代號是 a
    const first = (mode: LayoutPresetSpec['mode']) => presetsFor(o, mode, layout)[0]?.id;
    const out: (string | undefined)[] = [];
    if (o === 'P') {
        if (shared && layout > 1) out.push(split ? first('m') : undefined, first('s'));
        else if (hasChat) out.push(first('e'));
        out.push(first('v'));
    } else {
        if (hasChat) {
            if (!shared) out.push(`template-${layout}-chat`, first('e'));
            else if (layout === 1) out.push('template-1-chat');
            else out.push(split ? first('m') : `template-${layout}-sharedchat`, first('s'));
        }
        out.push(templateIdForLayoutType(layout));
    }
    return out.filter((id): id is string => !!id);
};

/**
 * 依版型重建畫布 item（動態島布局清單與 Alt+數字共用）。
 * 直播少於版型路數時補空視窗；多於路數時只排前 N 路，其餘這次不放上畫布。
 */
const buildTemplateCanvasItems = (
    state: Pick<StreamStoreState, 'streams' | 'canvasItems' | 'chatColumnWidth'>,
    template: LayoutTemplate,
    /**
     * 以共用聊天室版型產生（N 路串流 + 1 個聊天室欄，帶 sharedChat、寬度沿用 chatColumnWidth）。
     * 預設只有共用聊天室版型本身才這樣產生。兩條呼叫路徑對「共用聊天室狀態下套 1 路＋聊天室」刻意不同：
     *   - 動態島布局清單（applyTemplateLayout）：使用者明確點了某一格版型，照字面套用——
     *     1-chat 就是「1 路＋自己的聊天室」，離開共用聊天室模式、不帶 sharedChat、聊天室 4 欄
     *   - Alt+數字（setLayout）：使用者只指定路數，版面類型沿用目前的（既有規則「Alt+數字保留聊天室」），
     *     所以 Alt+1 傳 true：保留共用聊天室與欄寬偏好
     */
    asSharedChat: boolean = template.type === 'shared_chat',
): CanvasItem[] => {
    const needed = template.count;
    const processingIds: (number | null)[] = state.streams.map(s => s.id);
    while (processingIds.length < needed) {
        processingIds.push(null);
    }

    let newItemsSpecs: any[];
    if (asSharedChat) {
        // 共用聊天室沿用「現有聊天室正在顯示、且仍在新版面上」的那一路，
        // 這樣聊天室 item 也能被下面的 ID 池配對到、沿用原本的 i
        const onLayout = processingIds.slice(0, needed);
        const keep = state.canvasItems.find(i => i.type === 'chat' && i.contentId != null && onLayout.includes(i.contentId));
        // 聊天室欄寬沿用使用者調過的偏好（調寬／收合功能）
        newItemsSpecs = generateSharedLayout(onLayout, getCanvasAspect(), [{ contentId: keep?.contentId ?? onLayout[0] ?? null }], state.chatColumnWidth, 'right');
    } else {
        newItemsSpecs = template.generate(processingIds, getCanvasAspect());
    }

    return materialize(state.canvasItems, newItemsSpecs);
};

/** 存版面用：房間舞台模式的格線版面是重疊的（候場浮在舞台上），先排成不重疊的平分，存下來才能在任何外殼套用 */
function savableItems(items: CanvasItem[], chatCols: number): CanvasItem[] {
    const ui = useUIStore.getState();
    return ui.islandStyle === 'room' && ui.roomMode === 'stage' ? relayoutItems(items, getCanvasAspect(), [], chatCols) : items;
}

/**
 * 目前畫布轉成自訂版面的 slot（所有存自訂版面的入口都經過這裡，先過 savableItems）。聊天室收合時先以偏好寬度展開再存：
 * 自訂版面存的是「版面長相」，套用時聊天室應該看得到，也避免存出寬 0 的 slot。
 */
const slotsOf = (current: CanvasItem[], chatCols: number): LayoutSlot[] => {
    const items = savableItems(current, chatCols);
    return (chatsCollapsed(items) ? expandChats(items, getCanvasAspect(), chatCols) : items).map(item => ({
        x: item.layout.x,
        y: item.layout.y,
        w: item.layout.w,
        h: item.layout.h,
        type: item.type,
        ...(item.sharedChat ? { sharedChat: true } : {}),
        ...(item.chatRole ? { chatRole: item.chatRole } : {}),
    }));
};

export const useStreamStore = create<StreamStoreState>()(
    persist(
        (set, get) => ({
            streams: [],
            layout: 2,
            layoutMode: 'auto',
            userLayout: null,
            chatLayout: 'none',
            canvasItems: [],
            chatColumnWidth: DEFAULT_CHAT_COLS,
            presets: [],
            customLayouts: [],
            lastActiveAt: 0,

            // Grid Mode Init
            gridMode: true,
            gridSize: { w: 80, h: 80 },
            gridColumns: 24,

            setGridSize: (size) => set(state => ({
                gridSize: size,
                canvasItems: state.canvasItems // No more manual reflow needed
            })),

            toggleGridMode: () => set(state => ({ gridMode: !state.gridMode })),

            // Magnetic Mode
            magneticMode: false,
            toggleMagneticMode: () => set(state => ({ magneticMode: !state.magneticMode })),

            addStream: async (url: string, options = { withChat: true, withStream: true, displayName: undefined as string | undefined, targetWindowId: undefined as string | undefined }) => {
                try {
                    const state = get();

                    // Check limits
                    if (state.streams.length >= MAX_STREAMS) {
                        return { success: false, message: MAX_STREAMS_REACHED };
                    }
                    const trimmedUrl = url.trim();
                    let finalUrl = trimmedUrl;

                    // 1. Validate & Parse
                    const validation = validateUrl(finalUrl);
                    if (!validation.valid) {
                        if (!finalUrl.includes('.') && !finalUrl.includes('/')) {
                            finalUrl = `https://twitch.tv/${finalUrl}`;
                        } else {
                            // 帶上驗證的原因：不支援的平台要看得到支援哪些
                            return { success: false, message: validation.error || i18n.t('stream:url_invalid_format') };
                        }
                    }

                    const streamData = parseStreamUrl(finalUrl);

                    if (!streamData || !streamData.platform) {
                        return { success: false, message: streamData?.error || i18n.t('stream:url_invalid_format') };
                    }

                    // Kick 頻道名不分大小寫、又有兩個網域：正規化後重複檢查才抓得到
                    if (streamData.platform === 'kick') finalUrl = `https://kick.com/${streamData.channelId}`;

                    // 2. Check Duplicates
                    const existing = state.streams.find(s => s.originalUrl === finalUrl);
                    if (existing) {
                        return { success: false, message: i18n.t('stream:already_exists'), streamId: existing.id };
                    }

                    // Create new Stream Object
                    // 同一毫秒連續加入（分享連結逐一加入 Twitch）時 Date.now() 會撞號，取目前最大 ID 加一保底
                    const newId = Math.max(Date.now(), ...state.streams.map(s => s.id + 1));
                    // Use provided displayName if available, otherwise fallback to channelId
                    const customDisplayName = (options as any).displayName;
                    let displayName = customDisplayName || streamData.channelId;

                    // Attempt to fetch Title for YouTube
                    if (streamData.platform === 'youtube') {
                        // Default fallback
                        if (!displayName) {
                            if (streamData.videoId) {
                                displayName = `YouTube Video (${streamData.videoId})`;
                            } else {
                                displayName = 'YouTube Stream';
                            }
                        }

                        try {
                            const shouldUpdateTitle = !options.displayName; // Only update from API if no custom name provided

                            if (streamData.videoId) {
                                const info = await youtubeApi.getVideoInfo(streamData.videoId);
                                if (info && info.title) {
                                    if (shouldUpdateTitle) displayName = info.title;

                                    if (!streamData.channelId && info.channelId) {
                                        streamData.channelId = info.channelId;
                                    }

                                    // 收集 YouTube 頻道到離線資料庫(fire-and-forget,不阻塞加入)
                                    if (info.channelId && info.channelTitle) {
                                        upsertChannel({ channel_id: info.channelId, channel_title: info.channelTitle }).catch(() => {});
                                    }
                                }
                            } else if (streamData.channelId) {
                                const title = await youtubeApi.getChannelTitleFromChannelId(streamData.channelId);
                                if (title) {
                                    if (shouldUpdateTitle) displayName = title;
                                    // 收集 YouTube 頻道到離線資料庫(fire-and-forget,不阻塞加入)
                                    upsertChannel({ channel_id: streamData.channelId, channel_title: title }).catch(() => {});
                                }
                            }
                        } catch (e) {
                            console.warn('Failed to fetch YouTube title:', e);
                            // Start using fallback automatically if fetch failed
                        }
                    } else if (!displayName && streamData.platform === 'twitch') {
                        // Basic fallback for Twitch if parsing failed to get channelId (unlikely with regex)
                        displayName = streamData.channelId || 'Twitch Stream';
                    }

                    const newStream: StreamData = {
                        id: newId,
                        platform: streamData.platform!,
                        channelId: streamData.channelId,
                        videoId: streamData.videoId,
                        originalUrl: finalUrl,
                        level: defaultNewLevel(useUIStore.getState().masterVolume),
                        chatVisible: true,
                        isMuted: useUIStore.getState().autoMuteNewStream,
                        displayName: displayName
                    };

                    const newStreams = [...state.streams, newStream];
                    let newCanvasItems = [...state.canvasItems];

                    // 一律走模板排版，不看 layoutMode：layoutMode 預設 'auto'，只有 NewCanvasPage 掛載後才變 'canvas'，
                    // 首頁「貼上網址馬上看」、?streams= 分享連結都會在畫布掛載前呼叫 addStream。
                    // 原本 'auto' 走的舊分支寫死 pixel 座標（w:480 / w:300、兩者同在 x:0,y:0），
                    // 在 24 格網格下被放大約 20 倍且互相重疊 → 首頁貼連結黑畫面（2026-09 修）。
                    {
                        // Smart Layout System: Template-Based Architecture

                        // 0. Check for Empty Slots (Targeted or Global)
                        // If targetWindowId is provided, we MUST use it or fail to fill it? 
                        // Actually, if provided, we find that specific index.

                        let targetSlotIndex = -1;

                        if (options.targetWindowId) {
                            targetSlotIndex = state.canvasItems.findIndex(i => i.i === options.targetWindowId && i.contentId === null);
                        }

                        // Fallback to finding ANY empty stream slot if no target or target invalid
                        if (targetSlotIndex === -1 && !options.targetWindowId) {
                            targetSlotIndex = state.canvasItems.findIndex(i => i.type === 'stream' && i.contentId === null);
                        }

                        if (targetSlotIndex !== -1) {
                            // --- Strategy A: Fill Empty Slot ---

                            // 1. Fill the Stream Slot
                            newCanvasItems = state.canvasItems.map((item, index) => {
                                if (index === targetSlotIndex) {
                                    return { ...item, contentId: newId };
                                }
                                return item;
                            });

                            // 2. Fill Paired Chat Slot (if withChat)
                            // Safety Check: If the TARGET itself was a chat window, we should NOT go looking for another chat window to fill "pair".
                            const targetIsChat = state.canvasItems[targetSlotIndex].type === 'chat';

                            if (options.withChat && !targetIsChat) {
                                // Try to find a chat with the same unique ID suffix
                                // ID format: type-layoutId-uniqueId or similar?
                                // addEmptyGroup uses: `empty-stream-${uniqueId}` and `empty-chat-${uniqueId}`

                                const targetItem = state.canvasItems[targetSlotIndex];
                                // Extract suffix after 'stream-'
                                // If ID starts with 'empty-stream-', suffix is the rest.
                                // But ID could be anything if it came from template? 
                                // Standard RGL IDs from presets: `stream-${uuid}-${streamId}` (not helpful for empty)
                                // Empty IDs: `empty-stream-${uniqueId}`

                                let pairedChatIndex = -1;

                                if (targetItem.i && targetItem.i.startsWith('empty-stream-')) {
                                    const suffix = targetItem.i.replace('empty-stream-', '');
                                    const expectedChatId = `empty-chat-${suffix}`;
                                    pairedChatIndex = newCanvasItems.findIndex(i => i.i === expectedChatId && i.contentId === null);
                                }

                                // If no paired found, fallback to finding ANY empty chat (legacy behavior, but optional)
                                // User request implies "don't mess up layout". 
                                // Prioritize paired. If not found, maybe just don't add chat? 
                                // Or find nearest? Let's stick to Paired First.
                                // If no pair, fall back to "First Available Empty Chat" to be helpful?
                                // Maybe better to NOT fill random chats to avoid confusion.

                                if (pairedChatIndex !== -1) {
                                    newCanvasItems[pairedChatIndex] = { ...newCanvasItems[pairedChatIndex], contentId: newId };
                                } else {
                                    // Find all empty streams and chats to determine RANK
                                    // This assumes strict N:N correspondence in templates (which is true for N=1~6 with_chat)
                                    // S1, S2, S3... C1, C2, C3...
                                    // Rank of S[i] among empty streams should equal Rank of C[i] among empty chats.

                                    const emptyStreams = state.canvasItems.filter(i => i.type === 'stream' && i.contentId === null);
                                    const emptyChats = state.canvasItems.filter(i => i.type === 'chat' && i.contentId === null);

                                    // Find my rank among empty streams
                                    // targetItem is state.canvasItems[targetSlotIndex]
                                    const myRank = emptyStreams.findIndex(i => i.i === targetItem.i);

                                    if (myRank !== -1 && myRank < emptyChats.length) {
                                        // Pick the chat with the same rank
                                        const targetChat = emptyChats[myRank];
                                        const chatIndexInCanvas = newCanvasItems.findIndex(i => i.i === targetChat.i);

                                        if (chatIndexInCanvas !== -1) {
                                            newCanvasItems[chatIndexInCanvas] = { ...newCanvasItems[chatIndexInCanvas], contentId: newId };
                                        }
                                    } else {
                                        // Still fallback to first available if rank matching fails
                                        const firstEmptyChat = newCanvasItems.findIndex(i => i.type === 'chat' && i.contentId === null);
                                        if (firstEmptyChat !== -1) {
                                            newCanvasItems[firstEmptyChat] = { ...newCanvasItems[firstEmptyChat], contentId: newId };
                                        }
                                    }
                                }
                            }
                        } else {
                            // --- Strategy B: Smart Layout Reflow (No empty slots available) ---

                            // 1. Determine Target Layout Mode
                            // If the user requests chat, OR if we are adding a chat window, we favor 'with_chat' mode.
                            // However, for consistency, we base it on the resulting composition.
                            // If options.withChat is true, we act in 'with_chat' mode for this operation.
                            // 共用聊天室版面（N 串 + 1 聊）新增一路時維持同一種版面：不替新串流補聊天室，
                            // 聊天室繼續顯示原本那一路（沿用它的 contentId，下面的 ID 池就會沿用同一個 i）。
                            const sharedChat = isSharedChatLayout(state.canvasItems);
                            const targetMode: LayoutMode = sharedChat ? 'shared_chat' : (options.withChat) ? 'with_chat' : 'video_only';
                            const streamCount = newStreams.length;

                            // 2. Select Template
                            // We look for a template that matches the count and mode.
                            let targetItems: any[] = [];
                            const template = sharedChat ? undefined : layoutTemplates.find(t => t.count === streamCount && t.type === targetMode);

                            if (sharedChat) {
                                targetItems = regenerateShared(state.canvasItems, newStreams.map(s => s.id), isTwitchIn(newStreams), state.chatColumnWidth);
                            } else if (template) {
                                // Generate items from template
                                const streamIds = newStreams.map(s => s.id);
                                targetItems = generateLayoutFromTemplate(template.id, streamIds, getCanvasAspect());
                            } else {
                                // Fallback: Auto Grid (Video Only default for large numbers)
                                // If count > 6 or no template found, we use auto grid.
                                const specs = calculateAutoGridLayout(streamCount);
                                const streamIds = newStreams.map(s => s.id);

                                targetItems = specs.map((spec, index) => ({
                                    type: 'stream',
                                    contentId: streamIds[index],
                                    layout: spec,
                                    i: `stream-${uuidv4().slice(0, 8)}-${streamIds[index]}` // Temp ID, will be resolved below
                                }));
                            }

                            // 3. ID Preservation (Diff & Patch)
                            // We maintain a pool of available items to ensure we don't reuse the same item twice
                            const availableItems = [...state.canvasItems];

                            newCanvasItems = targetItems.map(target => {
                                const matchIndex = availableItems.findIndex(
                                    prev => prev.type === target.type && prev.contentId === target.contentId
                                );

                                if (matchIndex !== -1) {
                                    // Reuse existing item
                                    const existingItem = availableItems[matchIndex];
                                    availableItems.splice(matchIndex, 1); // Remove from pool

                                    // Preserve the ID ('i') but update the layout
                                    return {
                                        ...withSharedFlag(existingItem, !!target.sharedChat, target.chatRole),
                                        layout: {
                                            x: target.layout?.x ?? target.x,
                                            y: target.layout?.y ?? target.y,
                                            w: target.layout?.w ?? target.w,
                                            h: target.layout?.h ?? target.h
                                        }
                                    };
                                } else {
                                    // Create new item
                                    return {
                                        ...target,
                                        layout: {
                                            x: target.layout?.x ?? target.x,
                                            y: target.layout?.y ?? target.y,
                                            w: target.layout?.w ?? target.w,
                                            h: target.layout?.h ?? target.h
                                        },
                                        i: target.i || `${target.type}-${uuidv4().slice(0, 8)}-${target.contentId || 'empty'}`
                                    };
                                }
                            });
                            // 聊天室原本收合就維持收合（加一路不該把使用者收起來的聊天室打開）
                            newCanvasItems = keepChatsCollapsed(state.canvasItems, newCanvasItems, getCanvasAspect());
                        }
                    }

                    // Auto Layout for Non-Canvas
                    const newLayout = autoSelectLayout(newStreams.length);

                    set({
                        streams: newStreams,
                        canvasItems: newCanvasItems,
                        layout: state.userLayout ? state.layout : newLayout
                    });

                    // GA4: 追蹤串流開啟（含「是否本次工作階段第一個」flag）
                    if (isTrackingEnabled()) {
                        track.streamStart(newStream.platform, state.streams.length === 0);
                    }

                    return { success: true, streamId: newId };
                } catch (error) {
                    console.error('[addStream] Error:', error);
                    return { success: false, message: 'Failed to add stream' };
                }
            },

            addEmptyGroup: () => set(state => {
                let newCanvasItems = [...state.canvasItems];
                const uniqueId = uuidv4().slice(0, 8);

                // Always use "Infinite Flow Mode" logic (User Request: No Auto-Grid on Add)


                // Add Stream (Default 6x6)
                // user request: "1.串流: 6x6" "2.聊天: 4x6"
                const streamPos = findAvailablePosition(newCanvasItems, 6, 6);
                newCanvasItems.push({
                    i: `empty-stream-${uniqueId}`,
                    type: 'stream',
                    contentId: null,
                    layout: { x: streamPos.x, y: streamPos.y, w: 6, h: 6 }
                });

                // Add Chat (Default 4x6)
                // user request: "2.聊天: 4x6"
                const chatPos = findAvailablePosition(newCanvasItems, 4, 6);
                newCanvasItems.push({
                    i: `empty-chat-${uniqueId}`,
                    type: 'chat',
                    contentId: null,
                    layout: { x: chatPos.x, y: chatPos.y, w: 4, h: 6 }
                });

                // 新增後依目前組成重排、填滿畫布（原本固定小尺寸塞在空位，常常很小或在畫面下方）
                return { canvasItems: relayoutItems(newCanvasItems, getCanvasAspect(), [`empty-stream-${uniqueId}`, `empty-chat-${uniqueId}`], state.chatColumnWidth) };
            }),

            clearCanvasItems: () => set({ canvasItems: [], streams: [] }),

            // 短暫播放回復:記錄最後觀看活動時間 / 還原上次工作階段
            touchLastActive: () => set({ lastActiveAt: Date.now() }),
            restoreSession: (data) => set({
                streams: data.streams,
                canvasItems: data.canvasItems,
                layoutMode: data.layoutMode,
            }),

            updateCanvasItem: (itemId, updates) => set(state => ({
                canvasItems: state.canvasItems.map(item =>
                    item.i === itemId ? { ...item, ...updates } : item
                )
            })),

            swapCanvasItems: (aId, bId) => set(state => {
                const next = swapItemLayouts(state.canvasItems, aId, bId);
                return next === state.canvasItems ? {} : { canvasItems: next };
            }),

            setMainCanvasItem: (itemId) => set(state => {
                const mainId = selectMainStreamItemId(state.canvasItems);
                if (!mainId || mainId === itemId) return {};
                return { canvasItems: swapItemLayouts(state.canvasItems, itemId, mainId) };
            }),

            syncCanvasWithStreams: () => set(state => {
                let newCanvasItems = [...state.canvasItems];
                const streams = state.streams;

                // Sync logic... (simplified for brevity, ensuring reflow)
                // 1. Add missing
                streams.forEach(s => {
                    const hasStreamItem = newCanvasItems.some(i => i.type === 'stream' && i.contentId === s.id);
                    if (!hasStreamItem) {
                        newCanvasItems.push({
                            i: `stream-${s.id}-${uuidv4()}`,
                            type: 'stream',
                            contentId: s.id,
                            layout: { x: 0, y: Infinity, w: 6, h: 6 }
                        });
                        // Add Chat?
                        newCanvasItems.push({
                            i: `chat-${s.id}-${uuidv4()}`,
                            type: 'chat',
                            contentId: s.id,
                            layout: { x: 0, y: Infinity, w: 4, h: 6 }
                        });
                    }
                });

                // RGL Handles reflow by default due to layout logic
                return { canvasItems: newCanvasItems };
            }),

            // Updated removeStream to support Close Window Mode
            removeStream: (id: number, forceRemove = false) => {
                set(state => {
                    const { closeWindowMode } = useUIStore.getState();
                    const shouldKeepEmpty = !forceRemove && closeWindowMode === 'empty';

                    // 1. Remove Stream Data (Always happens)
                    const newStreams = state.streams.filter(s => s.id !== id);
                    const currentCount = newStreams.length;

                    // 2. Handle Canvas Items
                    // 共用聊天室正在顯示被移除的這一路時，先改指向另一路（否則下面會把聊天室一起刪掉）
                    const sharedBefore = isSharedChatLayout(state.canvasItems);
                    let retargeted = retargetChatsOf(state.canvasItems, id);
                    // 兩個聊天室各管一種平台：少掉某一平台的最後一路時併回一個
                    if (!shouldKeepEmpty) retargeted = repairSplitChats(retargeted.filter(i => !(i.type === 'stream' && i.contentId === id)), isTwitchIn(newStreams));
                    let newCanvasItems = retargeted;

                    if (shouldKeepEmpty) {
                        // "Empty" Mode: Keep windows but clear contentId
                        newCanvasItems = retargeted.map(item => {
                            if (item.contentId === id) {
                                return { ...item, contentId: null };
                            }
                            return item;
                        });
                    } else {
                        // "Remove" Mode (or Forced): Remove windows completely
                        newCanvasItems = retargeted.filter(item => item.contentId !== id);
                    }

                    // 3. Layout Handling
                    // If we are NOT in empty mode, we must reflow the layout to matches the new count.
                    //
                    // canvas 模式例外：使用者在畫布上自己排的版面不該因為關掉一個視窗就被模板整個推翻。
                    // 那裡改由 NewCanvasPage 的 resolveHoleFill 只讓緊鄰的視窗補上空洞，其餘維持原狀。
                    if (!shouldKeepEmpty && state.layoutMode !== 'canvas') {
                        const streamCount = newStreams.length;
                        // Determine implied mode based on previous state content
                        // If we had any chat windows, we try to maintain 'with_chat' mode if possible/logical.
                        const hasChat = state.canvasItems.some(i => i.type === 'chat');
                        const mode: LayoutMode = sharedBefore ? 'shared_chat' : hasChat ? 'with_chat' : 'video_only';

                        // Select Template
                        const template = sharedBefore ? undefined : layoutTemplates.find(t => t.count === streamCount && t.type === mode);
                        let targetItems: any[] = [];
                        const streamIds = newStreams.map(s => s.id);

                        if (sharedBefore && streamIds.length > 0) {
                            // 共用聊天室版面維持同一種版面；聊天室沿用（可能剛改指向的）那一路
                            targetItems = regenerateShared(retargeted, streamIds, isTwitchIn(newStreams), state.chatColumnWidth);
                        } else if (template) {
                            targetItems = generateLayoutFromTemplate(template.id, streamIds, getCanvasAspect());
                        } else {
                            // Fallback Auto Grid
                            const specs = calculateAutoGridLayout(streamCount);
                            targetItems = specs.map((spec, index) => ({
                                type: 'stream',
                                contentId: streamIds[index],
                                layout: spec,
                                i: `stream-${uuidv4().slice(0, 8)}-${streamIds[index]}` // Temp
                            }));
                        }

                        // Diff & Patch ID Preservation
                        const availableItems = [...retargeted];
                        newCanvasItems = targetItems.map(target => {
                            const matchIndex = availableItems.findIndex(p => p.type === target.type && p.contentId === target.contentId);

                            // 模板產生的是扁平的 { x, y, w, h }，沒有 layout 屬性；
                            // 直接展開 target.layout 會得到 {}，把剩餘視窗的座標全部清空（畫布會整個壞掉）。
                            const layout = target.layout || { x: target.x, y: target.y, w: target.w, h: target.h };

                            if (matchIndex !== -1) {
                                const existing = availableItems[matchIndex];
                                availableItems.splice(matchIndex, 1);
                                return { ...withSharedFlag(existing, !!target.sharedChat, target.chatRole), layout: { ...layout } };
                            }

                            return {
                                ...target,
                                layout: layout,
                                i: target.i || `${target.type}-${uuidv4().slice(0, 8)}-${target.contentId || 'empty'}`
                            };
                        });
                        newCanvasItems = keepChatsCollapsed(state.canvasItems, newCanvasItems, getCanvasAspect());
                    }

                    // Update layout property (legacy)
                    let newLayout = state.layout;
                    if (currentCount === 0) newLayout = 1;
                    else if (!state.userLayout) newLayout = autoSelectLayout(currentCount);

                    return { streams: newStreams, layout: newLayout, canvasItems: newCanvasItems };
                });
            },
            moveStream: (fromIndex, toIndex) => {
                set(state => {
                    const newStreams = [...state.streams];
                    const [moved] = newStreams.splice(fromIndex, 1);
                    newStreams.splice(toIndex, 0, moved);
                    return { streams: newStreams };
                });
            },

            updateStream: (id, updates) => {
                set(state => {
                    const newStreams = state.streams.map(s => {
                        if (s.id !== id) return s;

                        // Apply updates
                        const updatedStream = { ...s, ...updates };

                        // Special Logic: If user manually changes `isMuted`, 
                        // and we have a stored `_restoreMuteState` (implying we are in a Master Mute session),
                        // we must update the _restoreMuteState to match the new user preference.
                        // This ensures that when Master Mute is released, we don't revert to an old state
                        // that the user has explicitly overridden.
                        if (updates.isMuted !== undefined && s._restoreMuteState !== undefined) {
                            updatedStream._restoreMuteState = updates.isMuted;
                        }
                        return updatedStream;
                    });

                    return { streams: newStreams };
                });
            },

            setAllMuted: (muted: boolean) => {
                set(state => ({
                    streams: state.streams.map(s => {
                        if (muted) {
                            // Enable Master Mute
                            // Save current state (if not already saved - though usually it's cleared on unmute)
                            // If _restoreMuteState exists, maybe we are re-applying? checking s.isMuted is safer.
                            return {
                                ...s,
                                isMuted: true,
                                // Save current 'isMuted' as the restore target. 
                                // CAUTION: If we toggle True -> True, we shouldn't overwrite if already saved?
                                // But UI safeguards usually Toggle. 
                                // Let's assume we save the state 'just before' muting.
                                _restoreMuteState: s.isMuted
                            };
                        } else {
                            // Disable Master Mute (Unmute All / Restore)
                            // Restore to saved state, or default to false (unmuted)
                            // If _restoreMuteState is undefined, it means stream was added during mute or some other edge case.
                            // Defaulting to false (unmuted) is safe for "Unmute All" semantics.
                            const restoreState = s._restoreMuteState !== undefined ? s._restoreMuteState : false;

                            // Remove the temporary state
                            const { _restoreMuteState, ...rest } = s;
                            return { ...rest, isMuted: restoreState };
                        }
                    })
                }));
            },

            setChatLayout: (layout) => {
                // 僅在實際變更時送 GA4 事件,避免重複選同一布局也計入
                if (layout !== get().chatLayout) {
                    track.changeChatLayout(layout);
                }
                set({ chatLayout: layout });
            },

            setLayout: (layout, isUserAction = true) => {
                // 僅追蹤使用者主動切換;系統自動套用(isUserAction=false)不計入
                if (isUserAction) {
                    track.changeLayout(String(layout), get().streams.length);
                }
                set((state) => {
                    const changes: Partial<StreamStoreState> = isUserAction ? { layout, userLayout: layout } : { layout };

                    // 畫布模式：Alt+數字與動態島布局清單走同一條路——套用對應路數的版型（依螢幕方向）。
                    // 版型產生的是 24×24 網格單位；別再用像素算寬高（舊 generateStandardLayout 曾把 2×2 算成 720 格寬）
                    if (state.layoutMode === 'canvas') {
                        for (const id of hotkeyCandidates(layout, state.canvasItems, getCanvasAspect())) {
                            const preset = catalogPreset(id);
                            if (preset) {
                                const items = buildPresetCanvasItems(state, preset);
                                // 直式共用聊天室按 Alt+1：版型是「每路一聊」的 1 路版，仍要記得是共用
                                changes.canvasItems = preset.id === 'PE1a' && isSharedChatLayout(state.canvasItems)
                                    ? items.map(i => (i.type === 'chat' ? { ...i, sharedChat: true } : i))
                                    : items;
                                break;
                            }
                            const template = layoutTemplates.find(t => t.id === id);
                            if (!template) continue;
                            // 共用聊天室狀態按 Alt+1：版型雖是 1-chat，仍以共用聊天室產生，保留欄寬偏好與 sharedChat
                            // （布局清單明確選單一直播＋聊天室則照字面套用）
                            const keepShared = template.id === 'template-1-chat' && isSharedChatLayout(state.canvasItems);
                            changes.canvasItems = buildTemplateCanvasItems(state, template, keepShared || template.type === 'shared_chat');
                            break;
                        }
                    }

                    return changes;
                });
            },

            setStreams: (streams) => set(state => {
                // Rebuild items from scratch for clean reflow?
                let newCanvasItems: CanvasItem[] = [];
                streams.forEach(s => {
                    const uniqueId = uuidv4().slice(0, 8);
                    newCanvasItems.push({
                        i: `stream-${uniqueId}-${s.id}`,
                        type: 'stream',
                        contentId: s.id,
                        layout: { x: 0, y: 0, w: 6, h: 6 }
                    });
                    newCanvasItems.push({
                        i: `chat-${uniqueId}-${s.id}`,
                        type: 'chat',
                        contentId: s.id,
                        layout: { x: 8, y: 0, w: 4, h: 6 }
                    });
                });

                // AUTO REFLOW
                if (state.layoutMode === 'canvas') {
                    newCanvasItems = normalizeCanvasItems(newCanvasItems);
                }

                const count = streams.length;
                const newLayout = state.userLayout && !isLayoutOverCapacity(state.userLayout, count)
                    ? state.userLayout
                    : autoSelectLayout(count);

                return { streams: streams, layout: newLayout, canvasItems: newCanvasItems };
            }),

            // Canvas Actions
            setLayoutMode: (mode) => set({ layoutMode: mode }),

            addCanvasItem: (type, streamId) => set(state => {
                const id = uuidv4();

                let newItems: CanvasItem[] = [];

                // Always use "Find Empty Slot" logic (User Request: No Auto-Grid on Add)
                if (type === 'stream') {
                    // Use findAvailablePosition directly to enforce 6x6
                    const pos = findAvailablePosition(state.canvasItems, 6, 6);
                    newItems = [...state.canvasItems, {
                        i: id,
                        type,
                        contentId: streamId,
                        layout: { x: pos.x, y: pos.y, w: 6, h: 6 }
                    }];
                } else {
                    // Chat or others
                    const width = type === 'chat' ? 4 : 6;
                    const height = 6;
                    const pos = findAvailablePosition(state.canvasItems, width, height);
                    newItems = [...state.canvasItems, {
                        i: id,
                        type,
                        contentId: streamId,
                        layout: { x: pos.x, y: pos.y, w: width, h: height }
                    }];
                }

                // 新增後依目前組成重排、填滿畫布（其他視窗只改 layout，i 不變，播放器不重建）
                return {
                    canvasItems: relayoutItems(newItems, getCanvasAspect(), [id], state.chatColumnWidth)
                };
            }),

            setChatColumnWidth: (cols) => set(state => {
                const chatColumnWidth = clampChatCols(cols);
                const canvasItems = expandChats(state.canvasItems, getCanvasAspect(), chatColumnWidth);
                // 選到目前已是的寬度：回傳原 state，zustand 不通知訂閱者、畫布不重繪。
                // （persist middleware 每次 set 都會寫一次 localStorage，回傳原 state 也一樣；那是同值覆寫，成本可忽略）
                if (chatColumnWidth === state.chatColumnWidth && canvasItems === state.canvasItems) return state;
                return { chatColumnWidth, canvasItems };
            }),

            collapseChats: () => set(state => {
                const next = collapseChats(state.canvasItems, getCanvasAspect());
                return next === state.canvasItems ? state : { canvasItems: next };
            }),

            expandChats: () => set(state => {
                const next = expandChats(state.canvasItems, getCanvasAspect(), state.chatColumnWidth);
                return next === state.canvasItems ? state : { canvasItems: next };
            }),

            removeCanvasItem: (id) => {
                const { closeWindowMode } = useUIStore.getState();
                const state = get(); // Access current state
                const itemToRemove = state.canvasItems.find(item => item.i === id);

                if (!itemToRemove) return;

                // 1. If ALREADY Empty Window (no contentId), ALWAYS Remove
                if (!itemToRemove.contentId) {
                    set(state => ({
                        canvasItems: state.canvasItems.filter(item => item.i !== id)
                    }));
                    return;
                }

                // 2. If has content, check Mode
                if (closeWindowMode === 'empty') {
                    // "Keep Empty Window" Mode
                    if (itemToRemove.type === 'stream' && itemToRemove.contentId) {
                        const streamId = itemToRemove.contentId;

                        // Clear content ID (make it empty)
                        set(state => ({
                            canvasItems: state.canvasItems.map(item =>
                                item.i === id ? { ...item, contentId: null } : item
                            )
                        }));

                        // Remove Stream Data but DO NOT force remove the canvas item
                        // (WE just handled the canvas item update above)
                        get().removeStream(streamId, false);
                        return;
                    } else {
                        // Chat Window: Just clear contentId
                        set(state => ({
                            canvasItems: state.canvasItems.map(item =>
                                item.i === id ? { ...item, contentId: null } : item
                            )
                        }));
                        return;
                    }
                }

                // "Remove" Mode (Default): Completely remove item
                set(state => {
                    const filtered = state.canvasItems.filter(item => item.i !== id);
                    return { canvasItems: filtered };
                });

                // Cleanup Stream Data if needed (for Remove mode)
                if (itemToRemove.type === 'stream' && itemToRemove.contentId) {
                    get().removeStream(itemToRemove.contentId, true);
                }
            },

            // Modified for RGL Layout Callback
            updateCanvasLayout: (items: any[]) => set(state => {
                // Map RGL Layout objects back to our CanvasItem structure
                // RGL Item: { i, x, y, w, h }
                // Our Item: CanvasItem
                const newItems = state.canvasItems.map(item => {
                    const layoutUpdate = items.find((l: any) => l.i === item.i);
                    if (layoutUpdate) {
                        return {
                            ...item,
                            layout: {
                                x: layoutUpdate.x,
                                y: layoutUpdate.y,
                                w: layoutUpdate.w,
                                h: layoutUpdate.h
                            }
                        };
                    }
                    return item;
                });
                return { canvasItems: newItems };
            }),

            saveCurrentLayout: (name) => set(state => {
                const newPreset: LayoutPreset = {
                    id: uuidv4(),
                    name,
                    type: 'user',
                    // 聊天室收合時先以偏好寬度展開再存（與自訂版面的 slotsOf 一致）：套用 preset 是原樣還原，
                    // 存成寬 0 的聊天室會讓套用後聊天室看不到
                    items: (() => {
                        const base = savableItems(state.canvasItems, state.chatColumnWidth);
                        return chatsCollapsed(base) ? expandChats(base, getCanvasAspect(), state.chatColumnWidth) : base;
                    })().map(item => ({ ...item, layout: { ...item.layout } }))
                };
                return { presets: [...state.presets, newPreset] };
            }),

            deleteLayout: (id) => set(state => ({
                presets: state.presets.filter(p => p.id !== id)
            })),

            applyLayout: (id) => set(state => {
                const preset = state.presets.find(p => p.id === id);
                if (preset) {
                    // GA4 追蹤：套用預設布局，stream_count 為布局裡有指定 contentId 的 stream slot 數
                    if (isTrackingEnabled()) {
                        const streamCount = preset.items.filter(i => i.type === 'stream' && i.contentId !== null).length;
                        track.applyPreset(preset.name || id, streamCount);
                        userSegmentationManager.recordFeatureUsage(FEATURE_FLAGS.LAYOUT_SWITCH);
                    }
                    return { canvasItems: preset.items };
                }
                return {};
            }),

            applyAutoLayout: (mode: LayoutMode) => set(state => {
                const streamIds = state.streams.map(s => s.id);
                const count = streamIds.length;

                const template = layoutTemplates.find(t => t.count === count && t.type === mode);
                let targetItems: any[] = [];

                if (template) {
                    targetItems = generateLayoutFromTemplate(template.id, streamIds, getCanvasAspect());
                } else {
                    const specs = calculateAutoGridLayout(count);
                    targetItems = specs.map((spec, index) => ({
                        type: 'stream',
                        contentId: streamIds[index],
                        layout: spec,
                    }));
                }

                const availableItems = [...state.canvasItems];
                const newItems = targetItems.map(target => {
                    const matchIndex = availableItems.findIndex(p => p.type === target.type && p.contentId === target.contentId);

                    if (matchIndex !== -1) {
                        const existing = availableItems[matchIndex];
                        availableItems.splice(matchIndex, 1);

                        // Handle potential simple x,y vs layout object
                        const newLayout = target.layout || { x: target.x, y: target.y, w: target.w, h: target.h };
                        return { ...withSharedFlag(existing, !!target.sharedChat), layout: newLayout };
                    }

                    const layout = target.layout || { x: target.x, y: target.y, w: target.w, h: target.h };
                    return {
                        ...target,
                        layout,
                        i: target.i || `${target.type}-${uuidv4().slice(0, 8)}-${target.contentId || 'empty'}`
                    };
                });

                return { canvasItems: newItems };
            }),

            applyTemplateLayout: (templateId) => set(state => {
                const template = layoutTemplates.find(t => t.id === templateId);
                if (!template) return {};

                // GA4 追蹤：套用模板布局，stream_count 取模板的 slot 容量
                if (isTrackingEnabled()) {
                    track.applyPreset(templateId, template.count);
                    userSegmentationManager.recordFeatureUsage(FEATURE_FLAGS.LAYOUT_SWITCH);
                }

                return { canvasItems: buildTemplateCanvasItems(state, template) };
            }),

            applyPresetLayout: (presetId) => set(state => {
                const preset = catalogPreset(presetId);
                if (!preset) return {};

                if (isTrackingEnabled()) {
                    track.applyPreset(presetId, preset.count);
                    userSegmentationManager.recordFeatureUsage(FEATURE_FLAGS.LAYOUT_SWITCH);
                }

                return { canvasItems: buildPresetCanvasItems(state, preset) };
            }),

            showMergedInSharedChats: () => set(state => {
                if (!isSharedChatLayout(state.canvasItems)) return state;
                const isTwitch = isTwitchIn(state.streams);
                const first = streamContentIdsByPosition(state.canvasItems).find(id => isTwitch(id));
                if (first === undefined) return state;
                let changed = false;
                const canvasItems = state.canvasItems.map(i => {
                    if (i.type !== 'chat' || i.chatRole === 'other' || (i.contentId != null && isTwitch(i.contentId))) return i;
                    changed = true;
                    return { ...i, contentId: first };
                });
                return changed ? { canvasItems } : state;
            }),

            saveCustomLayout: async (name: string) => {
                const state = get();
                const slots = slotsOf(state.canvasItems, state.chatColumnWidth);

                const newLayout: CustomLayout = {
                    id: uuidv4(),
                    name,
                    slots,
                    createdAt: Date.now()
                };

                const updatedLayouts = [...state.customLayouts, newLayout];
                set({ customLayouts: updatedLayouts });

                // GA4 追蹤：儲存自訂布局
                if (isTrackingEnabled()) {
                    logEvent('Layout', 'create_custom', name);
                    userSegmentationManager.recordFeatureUsage(FEATURE_FLAGS.CUSTOM_LAYOUT);
                }

                // Sync to backup
                await layoutStorage.saveToBackup(updatedLayouts);
            },

            deleteCustomLayout: async (id: string) => {
                const state = get();
                const updatedLayouts = state.customLayouts.filter(l => l.id !== id);
                set({ customLayouts: updatedLayouts });
                await layoutStorage.saveToBackup(updatedLayouts);
            },

            renameCustomLayout: async (id: string, newName: string) => {
                const state = get();
                const updatedLayouts = state.customLayouts.map(l =>
                    l.id === id ? { ...l, name: newName } : l
                );
                set({ customLayouts: updatedLayouts });
                await layoutStorage.saveToBackup(updatedLayouts);
            },

            updateCustomLayoutFromCurrent: async (id: string) => {
                const state = get();
                // 1. Get current items and transform to slots
                const currentSlots = slotsOf(state.canvasItems, state.chatColumnWidth);

                // 2. Update the target layout
                const updatedLayouts = state.customLayouts.map(l =>
                    l.id === id ? { ...l, slots: currentSlots } : l
                );

                set({ customLayouts: updatedLayouts });
                await layoutStorage.saveToBackup(updatedLayouts);
            },

            loadCustomLayoutsFromBackup: async () => {
                const layouts = await layoutStorage.loadFromBackup();
                if (layouts && layouts.length > 0) {
                    // Merge strategy: Unique by ID, or prefer backup?
                    // For now, let's just use what's in local storage as truth, 
                    // but if local is empty, restore from backup.
                    const current = get().customLayouts;
                    if (current.length === 0) {
                        set({ customLayouts: layouts });
                    }
                }
            },

            applyCustomLayout: (id: string) => {
                const state = get();
                const layout = state.customLayouts.find(l => l.id === id);
                if (!layout) return;

                // GA4 追蹤：套用自訂布局
                if (isTrackingEnabled()) {
                    logEvent('Layout', 'apply_custom', layout.name || id);
                    userSegmentationManager.recordFeatureUsage(FEATURE_FLAGS.LAYOUT_SWITCH);
                }

                // 1. Harvest current content
                // Streams: We use state.streams as the source of truth for active streams.
                const streamIds = state.streams.map(s => s.id);

                // Chats: We use existing canvasItems to find active chat windows.
                // We sort them by position to respect visual order "first one fills first slot".
                const currentChatItems = state.canvasItems
                    .filter(i => i.type === 'chat' && i.contentId)
                    .sort((a, b) => {
                        if (a.layout.y !== b.layout.y) return a.layout.y - b.layout.y;
                        return a.layout.x - b.layout.x;
                    });

                const chatIds = currentChatItems.map(i => i.contentId!);

                const newItems: CanvasItem[] = [];
                const placedStreamIds = new Set<number>();

                // 重用既有視窗 ID：ID 是畫布的 React key，一變播放器 iframe 就整個卸載重建，
                // 直播中斷重連、重建期間 player registry 錯位 → 切換自訂佈局後靜音救不回（2026-09 修）。
                // 取出即移除，避免兩個槽拿到同一個 ID。
                // 只重用有內容的視窗：空視窗沒有 iframe，而空槽 ID 帶有 empty-stream-X ↔ empty-chat-X 的配對語意
                // （addStream 依此把聊天室填進「同組」槽位），重用會把舊版面的配對帶到新版面不相鄰的位置。
                const idPool = state.canvasItems.filter(item => item.contentId != null);
                const reuseId = (type: CanvasItem['type'], contentId: number, fallback: string) => {
                    const idx = idPool.findIndex(item => item.type === type && item.contentId === contentId);
                    return idx === -1 ? fallback : idPool.splice(idx, 1)[0].i;
                };

                // Queues for distribution
                const streamQueue = [...streamIds];
                const chatQueue = [...chatIds];

                // 2. Fill Slots from Layout Template
                layout.slots.forEach((slot) => {
                    const itemLayout = { x: slot.x, y: slot.y, w: slot.w, h: slot.h };
                    const slotType = slot.type || 'stream'; // Default to stream if undefined

                    if (slotType === 'stream') {
                        const sId = streamQueue.shift();
                        if (sId !== undefined) {
                            newItems.push({
                                i: reuseId('stream', sId, `stream-${uuidv4()}-${sId}`),
                                type: 'stream',
                                contentId: sId,
                                layout: itemLayout
                            });
                            placedStreamIds.add(sId);
                        } else {
                            // Create Empty Stream Window
                            newItems.push({
                                i: `empty-stream-${uuidv4()}`,
                                type: 'stream',
                                contentId: null, // Empty
                                layout: itemLayout
                            });
                        }
                    } else if (slotType === 'chat') {
                        const cId = chatQueue.shift();
                        if (cId !== undefined) {
                            newItems.push({
                                i: reuseId('chat', cId, `chat-${uuidv4()}-${cId}`),
                                type: 'chat',
                                contentId: cId,
                                layout: itemLayout,
                                ...(slot.sharedChat ? { sharedChat: true } : {}),
                                ...(slot.chatRole ? { chatRole: slot.chatRole } : {}),
                            });
                        } else {
                            // Create Empty Chat Window
                            newItems.push({
                                i: `empty-chat-${uuidv4()}`,
                                type: 'chat',
                                contentId: null, // Empty
                                layout: itemLayout,
                                ...(slot.sharedChat ? { sharedChat: true } : {}),
                                ...(slot.chatRole ? { chatRole: slot.chatRole } : {}),
                            });
                        }
                    }
                });

                // 3. Handle Overflow
                // Rule: "Prioritize showing streams" -> overflow streams should be added.
                // Rule: "Multiple chat rooms then do not join" -> overflow chats are IGNORED.

                while (streamQueue.length > 0) {
                    const sId = streamQueue.shift()!;
                    // Find position for overflow stream
                    const pos = findAvailablePosition(newItems, 12, 12, 24);
                    newItems.push({
                        i: reuseId('stream', sId, `stream-${uuidv4()}-${sId}`),
                        type: 'stream',
                        contentId: sId,
                        layout: { x: pos.x, y: pos.y, w: 12, h: 12 }
                    });
                }

                set({ canvasItems: repairSplitChats(newItems, isTwitchIn(state.streams)), layoutMode: 'canvas' });
            },
        }),

        {
            name: 'stream-storage',
            // 讀回的聊天室欄寬要正規化：舊資料或被改過的 localStorage 可能是 0／非數字，
            // 0 會被 generateColumnLayout 當成「收合」。其餘欄位沿用 persist 預設的淺層合併
            merge: (persisted, current) => {
                const saved: Partial<StreamStoreState> = persisted && typeof persisted === 'object' ? persisted : {};
                // 舊格式的每路音量（推桿值）用目前總音量換算成實際音量，聽起來跟改版前一樣（useUIStore 先載入，總音量已就緒）
                const master = useUIStore.getState().masterVolume;
                return {
                    ...current,
                    ...saved,
                    ...(Array.isArray(saved.streams) ? { streams: saved.streams.map(s => materializeLevel(s, master) as StreamData) } : {}),
                    chatColumnWidth: 'chatColumnWidth' in saved ? clampChatCols(Number(saved.chatColumnWidth)) : current.chatColumnWidth,
                };
            },
            partialize: (state) => ({
                streams: state.streams,
                layoutMode: state.layoutMode,
                presets: state.presets,
                canvasItems: state.canvasItems,
                chatColumnWidth: state.chatColumnWidth,
                customLayouts: state.customLayouts,
                lastActiveAt: state.lastActiveAt
            })
        }
    )
);

// 不變式「每路 ≤ 總音量」：套用別台裝置存的布局、從備份還原等，可能帶進比目前總音量還大聲的一路 →
// 把總音量升到它（不縮放各路）。總音量 0（全部靜音中）不動，等使用者拉回來時再等比例處理
useStreamStore.subscribe((state, prev) => {
    if (state.streams === prev.streams) return;
    const ui = useUIStore.getState();
    const master = ui.masterVolume;
    if (!(master > 0)) return;
    let max = 0;
    for (const s of state.streams) max = Math.max(max, streamLevel(s, master));
    if (max > master + 1e-3) ui.setMasterVolume(Math.min(100, Math.ceil(max)));
});

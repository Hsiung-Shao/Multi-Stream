import { create } from 'zustand';
import { pathToPage } from '../config/routes';
import type { GuidePage } from '../config/guides';
import type { SchedulePersonPage } from '../config/schedulePerson';
import type { FeedbackArea, FeedbackKind } from '../features/feedback/feedbackFields';

/** 從特定入口打開意見回饋時預選的類型與區域 */
export interface FeedbackPreset { kind: FeedbackKind; area?: FeedbackArea }

interface ModalState {
    history: boolean;
    tutorial: boolean;
    favorites: boolean;
    feedback: boolean;
    ytRisk: boolean;
}

// 'instructions:<slug>' 為教學文章頁（見 src/config/guides.ts），slug 內嵌在 page 字串
export type PageType = 'home' | 'about' | 'creator' | 'compare' | 'schedule' | 'scheduleSubmit' | 'vtubers' | 'status' | 'songs' | 'songsSubmit' | 'reports' | 'reportStreamHours' | 'reportDebutTrends' | 'reportSubscriberGrowth' | 'settings' | 'login' | 'canvas' | 'instructions' | 'privacy' | 'terms' | 'faq' | 'support' | 'admin' | 'not-found' | GuidePage | SchedulePersonPage;

export type IslandStyle = 'original' | 'edgeDock' | 'room';

interface UIState {
    theme: 'light' | 'dark' | 'system';
    page: PageType;
    isSearchFocused: boolean;
    modals: ModalState;
    favoritesTab: string; // 'favorites' | 'layouts' | 'twitch_import' etc.
    masterVolume: number;
    masterMuted: boolean;
    showPerformanceOverlay: boolean;
    // Actions
    setTheme: (theme: 'light' | 'dark' | 'system') => void;
    toggleTheme: () => void;
    openModal: (name: keyof ModalState, tab?: string) => void;
    feedbackPreset: FeedbackPreset | null;
    /** 打開意見回饋並預選類型（狀態頁、歌單頁、操作說明的「回報」） */
    openFeedback: (preset: FeedbackPreset) => void;
    closeModal: (name: keyof ModalState) => void;
    toggleModal: (name: keyof ModalState) => void;
    setFavoritesTab: (tab: string) => void;
    setMasterVolume: (volume: number | ((prev: number) => number)) => void;
    setMasterMuted: (muted: boolean | ((prev: boolean) => boolean)) => void;
    setPage: (page: PageType) => void;
    setSearchFocused: (focused: boolean) => void;
    togglePerformanceOverlay: () => void;
    // Playback / detection settings
    autoMuteNewStream: boolean;
    setAutoMuteNewStream: (v: boolean) => void;
    youtubeRiskWarning: boolean;
    setYoutubeRiskWarning: (v: boolean) => void;
    bgLiveDetect: boolean;
    setBgLiveDetect: (v: boolean) => void;
    // Window functionality
    closeWindowMode: 'remove' | 'empty';
    setCloseWindowMode: (mode: 'remove' | 'empty') => void;
    // 畫布外殼(桌面限定):original = 現行下緣浮現型態;edgeDock = 邊緣停靠型態;room = 房間模式(閒置零介面＋頂部指令列)
    islandStyle: IslandStyle;
    setIslandStyle: (style: IslandStyle) => void;
    /** 房間模式：舞台(一台鋪滿、其餘以候場小窗浮在右緣)或平分畫面 */
    roomMode: 'stage' | 'grid';
    setRoomMode: (mode: 'stage' | 'grid') => void;
    /** 房間模式：滑鼠閒置（RoomShell 判定），候場小窗與每格資訊淡出；不保存 */
    roomIdle: boolean;
    setRoomIdle: (v: boolean) => void;
    /** 房間模式：換舞台時只留舞台那一路有聲音 */
    audioFollowsFocus: boolean;
    setAudioFollowsFocus: (v: boolean) => void;
    /** 房間模式聊天欄顯示合併 Twitch 聊天室(否則顯示聊天室 item 那一路的原生聊天室);跟著舞台平台切換,不保存 */
    roomChatMerged: boolean;
    setRoomChatMerged: (v: boolean) => void;
    /** 畫布共用聊天室：把 Twitch 訊息合併在同一個視窗（布局清單與聊天視窗上方是同一個開關） */
    chatMerge: boolean;
    setChatMerge: (v: boolean) => void;
    /** 合併聊天室提醒按過「不再提醒」的種類 */
    chatMergeMuted: ChatMergeMuted;
    muteChatMergeReminder: (kinds: ChatMergeMuted) => void;
    /** 已看過「試試新版畫布」提醒(按過切換或不用了) */
    roomPromptSeen: boolean;
    setRoomPromptSeen: (v: boolean) => void;
    islandEdgeSide: 'left' | 'right';
    setIslandEdgeSide: (side: 'left' | 'right') => void;
    islandEdgeSize: 'sm' | 'md' | 'lg';
    setIslandEdgeSize: (size: 'sm' | 'md' | 'lg') => void;
    islandEdgeY: number; // 凸起垂直位置,百分比 0-100
    setIslandEdgeY: (y: number) => void;
    // Hotkey & Hover State
    /** 游標所在視窗的「串流身分」：R / M / Delete / F 都用它去比對 streams */
    hoveredWindowId: string | null;
    /**
     * 游標所在視窗的「視窗身分」（canvasItems 的 i）。
     * 劇場模式必須用這個——一路串流可以同時有畫面視窗和聊天室視窗，兩者共用同一個
     * 串流 id，只靠串流身分會把兩個視窗一起放大。
     */
    hoveredCanvasItemId: string | null;
    setHoveredWindowId: (id: string | null, canvasItemId?: string | null) => void;
    theaterWindowId: string | null;
    setTheaterWindowId: (id: string | null) => void;
    isHotkeyHelpOpen: boolean;
    toggleHotkeyHelp: () => void;

    // 畫布可發現性
    /** 使用者已實際拖曳／縮放過數次：hover 時不再浮出操作說明文字（外框與換位提示保留）。持久化 */
    canvasHintsLearned: boolean;
    /** 拖曳或縮放落地一次（SimpleCanvas 呼叫）；累計到門檻就設 canvasHintsLearned */
    recordCanvasManipulation: () => void;
    /** 畫布首次導覽是否開啟 */
    isCanvasTourOpen: boolean;
    setCanvasTourOpen: (open: boolean) => void;
    /** 目前頁面有掛導覽（在畫布頁）：快捷鍵說明裡的「重看導覽」只在這時顯示 */
    canvasTourAvailable: boolean;
    setCanvasTourAvailable: (available: boolean) => void;
    setHotkeyHelpOpen: (open: boolean) => void;
}

export interface ChatMergeMuted { login?: boolean; youtube?: boolean }

// 把單一設定寫進 localStorage 的 userSettings(所有 persist 類 setter 共用)
function persistUserSetting(key: string, value: unknown) {
    try {
        const saved = localStorage.getItem('userSettings');
        const settings = saved ? JSON.parse(saved) : {};
        settings[key] = value;
        localStorage.setItem('userSettings', JSON.stringify(settings));
    } catch (e) { }
}

// 拖曳／縮放落地幾次之後，視為已學會畫布操作（hover 說明文字收起）。計數只存在本次工作階段，達標才持久化
const HINT_LEARNED_AFTER = 5;
let canvasManipulations = 0;

export const useUIStore = create<UIState>((set, get) => ({
    theme: 'dark',
    // 初值直接由 URL 推導：避免首次 mount 時 page='home' 與 URL 不符而 pushState('/')，
    // 把 deep-link 的 query 砍掉、多塞一筆 history（routes.ts 對本檔只有 type import，無執行期循環）
    page: typeof window !== 'undefined' ? pathToPage(window.location.pathname) : 'home',
    isSearchFocused: false,
    modals: {
        history: false,
        tutorial: false,
        favorites: false,
        feedback: false,
        ytRisk: false,
    },
    favoritesTab: 'favorites',
    masterVolume: 100,
    masterMuted: false,
    showPerformanceOverlay: false,

    setTheme: (theme) => {
        set({ theme });
        persistUserSetting('theme', theme);
    },
    toggleTheme: () => set((state) => {
        const newTheme = state.theme === 'light' ? 'dark' : 'light';
        persistUserSetting('theme', newTheme);
        return { theme: newTheme };
    }),

    openModal: (name, tab) => set((state) => ({
        modals: { ...state.modals, [name]: true },
        favoritesTab: (name === 'favorites' && tab) ? tab : state.favoritesTab
    })),
    feedbackPreset: null,
    openFeedback: (preset) => set((state) => ({ modals: { ...state.modals, feedback: true }, feedbackPreset: preset })),
    closeModal: (name) => set((state) => ({
        modals: { ...state.modals, [name]: false },
        feedbackPreset: name === 'feedback' ? null : state.feedbackPreset,
    })),
    toggleModal: (name) => set((state) => ({ modals: { ...state.modals, [name]: !state.modals[name] } })),
    setFavoritesTab: (tab) => set({ favoritesTab: tab }),

    setMasterVolume: (volume) => set((state) => {
        const newVolume = typeof volume === 'function' ? volume(state.masterVolume) : volume;
        persistUserSetting('masterVolume', newVolume);
        return { masterVolume: newVolume };
    }),
    setMasterMuted: (muted) => set((state) => {
        const newMuted = typeof muted === 'function' ? muted(state.masterMuted) : muted;

        // Persist/Logic for mute (saving previous volume logic handled in App currently, but we can do basic persistence here if needed)
        // Note: App.tsx's handleMasterMuteChange was complex (restoring previous volume). 
        // We will keep simple state update here and let App.tsx or a service handle the complex logic if we don't fully move it yet.
        // However, the plan said "Refactor Volume Management to useUIStore".
        // Let's at least persist the muted state if we want, but userSettings in App.tsx didn't seem to persist 'masterMuted' explicitly, 
        // only 'masterVolume' and 'previousMasterVolume'.
        // So for now, we just update state. 

        return { masterMuted: newMuted };
    }),
    setPage: (page) => set({ page }),
    setSearchFocused: (focused) => set({ isSearchFocused: focused }),
    togglePerformanceOverlay: () => set((state) => ({ showPerformanceOverlay: !state.showPerformanceOverlay })),

    // Playback / detection settings(persist 到 userSettings)
    autoMuteNewStream: true,
    setAutoMuteNewStream: (v) => {
        set({ autoMuteNewStream: v });
        persistUserSetting('autoMuteNewStream', v);
    },
    youtubeRiskWarning: true,
    setYoutubeRiskWarning: (v) => {
        set({ youtubeRiskWarning: v });
        persistUserSetting('youtubeRiskWarning', v);
    },
    bgLiveDetect: false,
    setBgLiveDetect: (v) => {
        set({ bgLiveDetect: v });
        persistUserSetting('bgLiveDetect', v);
    },

    // Window functionality
    closeWindowMode: 'remove',
    setCloseWindowMode: (mode) => {
        set({ closeWindowMode: mode });
        persistUserSetting('closeWindowMode', mode);
    },

    // 動態島樣式與邊緣停靠設定
    islandStyle: 'original',
    setIslandStyle: (style) => {
        set({ islandStyle: style });
        persistUserSetting('islandStyle', style);
    },
    roomMode: 'stage',
    setRoomMode: (mode) => {
        set({ roomMode: mode });
        persistUserSetting('roomMode', mode);
    },
    roomIdle: false,
    setRoomIdle: (v) => set({ roomIdle: v }),
    audioFollowsFocus: true,
    setAudioFollowsFocus: (v) => {
        set({ audioFollowsFocus: v });
        persistUserSetting('audioFollowsFocus', v);
    },
    roomChatMerged: true,
    setRoomChatMerged: (v) => set({ roomChatMerged: v }),
    chatMerge: true,
    setChatMerge: (v) => {
        set({ chatMerge: v });
        persistUserSetting('chatMerge', v);
    },
    chatMergeMuted: {},
    muteChatMergeReminder: (kinds) => {
        const next = { ...get().chatMergeMuted, ...kinds };
        set({ chatMergeMuted: next });
        persistUserSetting('chatMergeMuted', next);
    },
    roomPromptSeen: false,
    setRoomPromptSeen: (v) => {
        set({ roomPromptSeen: v });
        persistUserSetting('roomPromptSeen', v);
    },
    islandEdgeSide: 'left',
    setIslandEdgeSide: (side) => {
        set({ islandEdgeSide: side });
        persistUserSetting('islandEdgeSide', side);
    },
    islandEdgeSize: 'md',
    setIslandEdgeSize: (size) => {
        set({ islandEdgeSize: size });
        persistUserSetting('islandEdgeSize', size);
    },
    islandEdgeY: 50,
    setIslandEdgeY: (y) => {
        set({ islandEdgeY: y });
        persistUserSetting('islandEdgeY', y);
    },

    // Hotkey & Hover State
    hoveredWindowId: null,
    hoveredCanvasItemId: null,
    setHoveredWindowId: (id, canvasItemId = null) => set({ hoveredWindowId: id, hoveredCanvasItemId: canvasItemId }),
    theaterWindowId: null,
    setTheaterWindowId: (id) => set({ theaterWindowId: id }),
    isHotkeyHelpOpen: false,
    toggleHotkeyHelp: () => set((state) => ({ isHotkeyHelpOpen: !state.isHotkeyHelpOpen })),
    setHotkeyHelpOpen: (open) => set({ isHotkeyHelpOpen: open }),

    canvasHintsLearned: false,
    recordCanvasManipulation: () => {
        if (get().canvasHintsLearned) return;
        canvasManipulations++;
        if (canvasManipulations >= HINT_LEARNED_AFTER) {
            set({ canvasHintsLearned: true });
            persistUserSetting('canvasHintsLearned', true);
        }
    },
    isCanvasTourOpen: false,
    setCanvasTourOpen: (open) => set({ isCanvasTourOpen: open }),
    canvasTourAvailable: false,
    setCanvasTourAvailable: (available) => set({ canvasTourAvailable: available }),
}));

// Initialize state from localStorage
try {
    const saved = localStorage.getItem('userSettings');
    if (saved) {
        const settings = JSON.parse(saved);
        if (settings.masterVolume !== undefined) {
            useUIStore.setState({ masterVolume: settings.masterVolume });
        }
        if (settings.theme) {
            useUIStore.setState({ theme: settings.theme });
        }
        if (settings.closeWindowMode) {
            useUIStore.setState({ closeWindowMode: settings.closeWindowMode });
        }
        if (settings.autoMuteNewStream !== undefined) {
            useUIStore.setState({ autoMuteNewStream: settings.autoMuteNewStream });
        }
        if (settings.youtubeRiskWarning !== undefined) {
            useUIStore.setState({ youtubeRiskWarning: settings.youtubeRiskWarning });
        }
        if (settings.bgLiveDetect !== undefined) {
            useUIStore.setState({ bgLiveDetect: settings.bgLiveDetect });
        }
        if (settings.islandStyle) {
            useUIStore.setState({ islandStyle: settings.islandStyle });
        }
        if (settings.roomMode === 'stage' || settings.roomMode === 'grid') {
            useUIStore.setState({ roomMode: settings.roomMode });
        }
        if (settings.audioFollowsFocus !== undefined) {
            useUIStore.setState({ audioFollowsFocus: settings.audioFollowsFocus });
        }
        if (settings.roomPromptSeen === true) {
            useUIStore.setState({ roomPromptSeen: true });
        }
        if (settings.islandEdgeSide) {
            useUIStore.setState({ islandEdgeSide: settings.islandEdgeSide });
        }
        if (settings.islandEdgeSize) {
            useUIStore.setState({ islandEdgeSize: settings.islandEdgeSize });
        }
        if (settings.islandEdgeY !== undefined) {
            useUIStore.setState({ islandEdgeY: settings.islandEdgeY });
        }
        if (settings.canvasHintsLearned === true) {
            useUIStore.setState({ canvasHintsLearned: true });
        }
        if (settings.chatMerge === false) {
            useUIStore.setState({ chatMerge: false });
        }
        if (settings.chatMergeMuted && typeof settings.chatMergeMuted === 'object') {
            useUIStore.setState({ chatMergeMuted: { login: settings.chatMergeMuted.login === true, youtube: settings.chatMergeMuted.youtube === true } });
        }
    }
} catch (e) { }


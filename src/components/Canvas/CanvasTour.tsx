/**
 * CanvasTour —— 畫布首次導覽（聚光燈）：先教畫布視窗（拖曳、換位、縮放、放大），再教下方動態島。
 *
 * 畫布的拖曳、換位、縮放、放大原本都藏在 hover 或快捷鍵後面，使用者回報「不知道怎麼調整」；
 * 動態島平常收起，滑鼠移到底部才出現，新使用者也不知道它在哪、每顆按鈕做什麼。
 * 導覽期間 DynamicIsland 把 isCanvasTourOpen 納入 pinned，島會保持展開。
 * 第一次進畫布自動跑一次；看完或略過就寫入 localStorage，之後可從快捷鍵說明重看。
 * 空畫布時分兩段（使用者回報：沒有視窗可以框，視窗操作那段看不懂）：
 *   第一段 intro：歡迎 → 在空畫布中央的大搜尋框逐步教兩種加入方式：貼連結 → 搜尋頻道（實際打出範例字讓結果展開）
 *   → 切換搜尋平台（Twitch／YouTube）→ 動態島也有同一個搜尋框（邊緣停靠型改指停靠標籤）→ 有可加入的收藏時介紹「你的收藏」。
 *   第二段 windows：第一路直播加入後自動接著跑，這時有真實視窗可以框（拖曳、縮放、放大…），再介紹動態島其他功能。
 * 一進來就有直播（例如分享網址）則直接跑完整版 full。
 *
 * 不碰畫布的 React 狀態：目標用 DOM 屬性定位（data-canvas-window-id / data-window-toolbar /
 * data-corner / data-tour），平常 hover 才出現的工具列與縮放角靠在目標視窗掛 data-tour-active
 * 由 CSS 強制顯示（見 index.css），所以導覽開關時畫布與播放器都不會重繪。
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { cn } from '../ui/utils';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useStreamStore } from '../../store/useStreamStore';
import { useUIStore } from '../../store/useUIStore';
import { mainStreamItemIdOf, isCollapsedChat } from '../../utils/canvasItemOps';
import { hasConsentRecord, CONSENT_CHANGE_EVENT } from '../../utils/analytics';
import { useFavorites } from '../../hooks/useFavorites';
import { isLiveFavorite } from '../../features/canvasHome/watchHome';

export const CANVAS_TOUR_DONE_KEY = 'canvas_tour_done';
/** 空畫布的第一段（教加直播）已看過：之後第一路直播加入時接著跑第二段 */
export const CANVAS_TOUR_INTRO_DONE_KEY = 'canvas_tour_intro_done';
/** 進畫布後稍等，讓播放器、工具列與動態島掛好，避免聚光燈指到還沒出現的元素 */
const START_DELAY_MS = 1500;
const PAD = 6;
/** 聚光框離螢幕邊緣至少留這麼多，框線才不會被裁掉 */
const EDGE = 3;
/** 「搜尋頻道」那一步在動態島搜尋框示範輸入的字（中英日韓都搜得到結果的通用詞） */
export const TOUR_SEARCH_DEMO = 'lofi';
/** 示範輸入每個字的間隔：看得出是在打字；搜尋框有 0.5 秒防抖，打完只會發一次搜尋 */
const DEMO_TYPE_MS = 120;

type StepId =
    | 'welcome' | 'windows_intro' | 'start' | 'windows_ready' | 'paste' | 'platform' | 'favorites' | 'island_search'
    | 'drag' | 'swap' | 'resize' | 'theater' | 'controls' | 'chat' | 'empty'
    | 'island' | 'search' | 'add' | 'layout' | 'media' | 'collect' | 'more' | 'help'
    | 'dock' | 'room' | 'summary';

/** 一般型態動態島的介紹步驟；邊緣停靠型只有一步（dock） */
const ISLAND_STEPS: StepId[] = ['island', 'search', 'platform', 'add', 'layout', 'media', 'collect', 'more', 'help'];
/** 第一段教過、第二段不再重複的步驟 */
const TAUGHT_IN_INTRO: StepId[] = ['search', 'platform'];
/** 需要強制顯示主畫面視窗工具列與縮放角的步驟 */
const WINDOW_STEPS: StepId[] = ['drag', 'swap', 'resize', 'theater', 'controls'];
/** 沒有目標、置中顯示的說明頁（歡迎、空畫布時的視窗說明、第二段開頭、總整） */
const PAGE_STEPS: StepId[] = ['welcome', 'windows_intro', 'windows_ready', 'summary'];

/** full：完整版；intro：空畫布的第一段（教加直播）；windows：加入第一路直播後的第二段 */
type TourMode = 'full' | 'intro' | 'windows';
/** 動態島從收起到展開有 0.5 秒動畫；切到島的步驟後等動畫結束再量一次位置 */
const ISLAND_SETTLE_MS = 600;

const qs = (sel: string) => document.querySelector<HTMLElement>(sel);

/**
 * 「搜尋頻道／切換平台」兩步要框的搜尋框：第一段在空畫布中央的大搜尋框，完整版在動態島。
 * 查詢一律「範圍＋內部屬性」：同頁可能有好幾個搜尋框（空視窗裡也有一個），不限定範圍會框錯。
 */
const SEARCH_SCOPE_CENTER = '[data-tour="quick-add"]';
const SEARCH_SCOPE_ISLAND = '[data-tour="island-search"]';
const islandBtn = (fn: string) => qs(`[data-island-fn="${fn}"]`);

/** 各步驟要框住的元素（可以多個，聚光框取聯集） */
function stepTargets(step: StepId, win: HTMLElement | null, searchScope: string): (HTMLElement | null)[] {
    switch (step) {
        case 'drag': return [win?.querySelector<HTMLElement>('[data-window-toolbar="stream"]') ?? null];
        case 'theater': return [win?.querySelector<HTMLElement>('[data-tour="theater"]') ?? null];
        case 'controls': return [
            win?.querySelector<HTMLElement>('[data-tour="reload"]') ?? null,
            win?.querySelector<HTMLElement>('[data-tour="remove"]') ?? null,
        ];
        case 'chat': return [qs('[data-window-toolbar="chat"]')];
        case 'empty': return [qs('[data-empty-window]')];
        // 縮放：框住整個視窗、四個角各加角框（任一角都能拖，不是只有右下）
        case 'swap':
        case 'resize': return [win];
        case 'island': return [qs('[data-tour="island"]')];
        // 搜尋框＋示範輸入後展開的結果清單（清單出現前只框搜尋框）
        case 'search': return [qs(`${searchScope} form`) ?? qs(searchScope), qs(`${searchScope} [data-search-results]`)];
        case 'platform': return [qs(`${searchScope} [data-search-platform]`)];
        case 'island_search': return [qs(SEARCH_SCOPE_ISLAND)];
        // 框輸入框本身（外層 div 是整列寬，框起來會比輸入框寬很多）
        case 'paste': return [qs('[data-tour="quick-add"] form') ?? qs('[data-tour="quick-add"]')];
        case 'favorites': return [qs('[data-tour="empty-favorites"]')];
        // 邊緣停靠型：搜尋框收在停靠標籤裡，第一段改指標籤
        case 'start': return [qs('[data-tour="island-dock"]')];
        case 'add': return [islandBtn('add')];
        case 'layout': return [islandBtn('layout')];
        case 'media': return [islandBtn('media')];
        case 'collect': return [islandBtn('fav'), islandBtn('save'), islandBtn('share')];
        case 'more': return [islandBtn('screen'), islandBtn('clear'), islandBtn('home'), islandBtn('settings')];
        case 'help': return [islandBtn('help')];
        case 'dock': return [qs('[data-tour="island-dock"]')];
        case 'room': return [qs('[data-tour="island"]')];
        default: return [];
    }
}

interface Rect { top: number; left: number; width: number; height: number }

const CORNERS = ['nw', 'ne', 'sw', 'se'] as const;
/** 聚光框四個角的 L 形角框：貼齊框線、往內 3px 粗 */
function cornerStyle(c: typeof CORNERS[number], r: Rect): React.CSSProperties {
    const S = 28, B = 3;
    const top = c[0] === 'n' ? r.top : r.top + r.height - S;
    const left = c[1] === 'w' ? r.left : r.left + r.width - S;
    return {
        top: 0, left: 0,
        transform: `translate(${left}px, ${top}px)`,
        borderTopWidth: c[0] === 'n' ? B : 0,
        borderBottomWidth: c[0] === 's' ? B : 0,
        borderLeftWidth: c[1] === 'w' ? B : 0,
        borderRightWidth: c[1] === 'e' ? B : 0,
        borderStyle: 'solid',
    };
}

/** 總整頁：全部操作與快捷鍵（標籤走 i18n，按鍵字串各語言相同） */
function summaryRows(t: TFunction<'common'>, room: boolean): [string, string][] {
    // 房間模式沒有視窗工具列、拖曳角框與 Alt 版型快捷鍵，改列房間自己的按鍵
    if (room) return [
        [t('hotkeys.room_view'), 'G'],
        [t('hotkeys.room_focus'), '1 - 9'],
        [t('hotkeys.search'), 'Ctrl + K'],
        [t('hotkeys.window_mute'), 'M'],
        [t('hotkeys.window_reload'), 'R'],
        [t('hotkeys.help'), 'Ctrl + /'],
    ];
    return [
        [t('canvas.tour_sum_move'), '⠿'],
        [t('canvas.tour_sum_swap'), '⠿ → ▣'],
        [t('canvas.tour_sum_resize'), '◰'],
        [t('hotkeys.window_theater'), 'T / Esc'],
        [t('hotkeys.window_fullscreen'), 'F'],
        [t('hotkeys.window_mute'), 'M'],
        [t('hotkeys.window_reload'), 'R'],
        [t('canvas.tour_sum_layouts'), 'Alt + 1-6, 9'],
        [t('hotkeys.search'), 'Ctrl + K'],
        [t('hotkeys.help'), 'Ctrl + /  ·  ?'],
    ];
}

/** 內文 key：空畫布第一段的歡迎頁講「先加直播」；start 只有邊緣停靠型會用到（要先展開停靠標籤） */
function bodyKey(step: StepId, mode: TourMode, room: boolean): string {
    if (room) {
        if (step === 'welcome') return mode === 'intro' ? 'canvas.tour_welcome_empty_room_body' : 'canvas.tour_welcome_room_body';
        if (step === 'windows_ready') return 'canvas.tour_windows_ready_room_body';
        if (step === 'summary') return 'canvas.tour_summary_room_body';
    }
    if (step === 'welcome' && mode === 'intro') return 'canvas.tour_welcome_empty_body';
    if (step === 'start') return 'canvas.tour_start_body_dock';
    return `canvas.tour_${step}_body`;
}

const findWindow = (id: string) =>
    Array.from(document.querySelectorAll<HTMLElement>('[data-canvas-window-id]')).find(el => el.dataset.canvasWindowId === id) ?? null;

// localStorage 讀寫失敗（封鎖網站資料等）時，靠這個集合確保本次工作階段內不會一關掉又自動重開
const doneThisSession = new Set<string>();

function readFlag(key: string): boolean {
    if (doneThisSession.has(key)) return true;
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
}
function writeFlag(key: string) {
    doneThisSession.add(key);
    try { localStorage.setItem(key, '1'); } catch { /* 寫不進去：上面的集合擋住本次工作階段 */ }
}

/** 測試用：重設工作階段旗標 */
export function resetCanvasTourSessionForTest() { doneThisSession.clear(); }

export function CanvasTour() {
    const { t } = useTranslation('common');
    const open = useUIStore(s => s.isCanvasTourOpen);
    const setOpen = useUIStore(s => s.setCanvasTourOpen);
    // 主畫面視窗（第一步、縮放、放大都指它）與另一個有內容的串流視窗（交換那步）
    // selector 都回傳字串：畫布其他變動（音量、拖曳）不會讓導覽重繪
    const mainId = useStreamStore(s => mainStreamItemIdOf(s.canvasItems));
    const islandStyle = useUIStore(s => s.islandStyle);
    const otherId = useStreamStore(s => {
        const main = mainStreamItemIdOf(s.canvasItems);
        return s.canvasItems.find(i => i.type === 'stream' && i.contentId != null && i.i !== main)?.i ?? null;
    });
    // 有聊天室／空視窗時才介紹對應的操作（沒有可以框的東西）
    // 收合的聊天室不在畫面上，框不到
    const hasChat = useStreamStore(s => s.canvasItems.some(i => i.type === 'chat' && i.contentId != null && !isCollapsedChat(i)));
    const hasEmpty = useStreamStore(s => s.canvasItems.some(i => i.contentId == null && !isCollapsedChat(i)));
    // 空畫布有收藏時會顯示「你的收藏」，第一段多介紹這一區
    // 條件與 CanvasEmptyState 顯示收藏區一致：至少一個收藏正在直播
    const hasFavorites = useFavorites().favorites.some(isLiveFavorite);

    const [stepIdx, setStepIdx] = useState(0);
    // 自動開啟時決定跑哪一段；從快捷鍵說明「重看導覽」（store 直接設 open）一律是完整版，關閉時會重設回 full
    const [mode, setMode] = useState<TourMode>('full');
    // 第一次造訪的訪客會同時看到 Cookie 橫幅（z-9999、在畫面底部），它正好蓋住要介紹的動態島；
    // 自動開啟等使用者回應橫幅之後才開始。手動「重看導覽」不受影響
    const [consentReady, setConsentReady] = useState(hasConsentRecord);
    useEffect(() => {
        if (consentReady) return;
        const onConsent = () => setConsentReady(true);
        window.addEventListener(CONSENT_CHANGE_EVENT, onConsent);
        return () => window.removeEventListener(CONSENT_CHANGE_EVENT, onConsent);
    }, [consentReady]);
    const [rect, setRect] = useState<Rect | null>(null);
    const primaryRef = useRef<HTMLButtonElement>(null);
    // 卡片實際高度：文案長短差很多，用估計值放在目標上方時會蓋住目標（例：平台切換那步蓋到搜尋框）
    const cardRef = useRef<HTMLDivElement>(null);
    const [cardH, setCardH] = useState(0);
    useLayoutEffect(() => {
        const h = cardRef.current?.offsetHeight ?? 0;
        if (h && h !== cardH) setCardH(h);
    });

    // 快捷鍵說明裡的「重看導覽」只在畫布頁（本元件有掛）時顯示
    useEffect(() => {
        useUIStore.getState().setCanvasTourAvailable(true);
        return () => {
            useUIStore.getState().setCanvasTourAvailable(false);
            useUIStore.getState().setCanvasTourOpen(false);
        };
    }, []);

    // 自動開啟：有直播 → 完整版（第一段看過就只跑第二段）；空畫布 → 第一段；第一段看過但還沒加直播 → 等
    // mainId 在依賴裡：空畫布看完第一段後，第一路直播加入的那一刻就會排程第二段
    useEffect(() => {
        if (open || !consentReady || readFlag(CANVAS_TOUR_DONE_KEY)) return;
        const introDone = readFlag(CANVAS_TOUR_INTRO_DONE_KEY);
        let nextMode: TourMode;
        if (mainId) nextMode = introDone ? 'windows' : 'full';
        else if (!introDone) nextMode = 'intro';
        else return;
        const timer = setTimeout(() => { setMode(nextMode); setStepIdx(0); setOpen(true); }, START_DELAY_MS);
        return () => clearTimeout(timer);
    }, [open, consentReady, mainId, setOpen]);

    const steps = useMemo<StepId[]>(() => {
        if (mode === 'intro') {
            const list: StepId[] = islandStyle === 'room'
                ? ['welcome', 'paste', 'search', 'platform', 'room']
                : islandStyle === 'edgeDock'
                    ? ['welcome', 'paste', 'search', 'platform', 'start']
                    : ['welcome', 'paste', 'search', 'platform', 'island_search'];
            if (hasFavorites) list.push('favorites');
            return list;
        }
        const list: StepId[] = mode === 'windows' ? ['windows_ready'] : ['welcome'];
        // 房間模式：視窗操作那幾步在畫面上沒有可框的東西，只介紹指令列與按鍵
        // 指令列在第一段（intro）已介紹過，第二段不再重複
        if (islandStyle === 'room') return mode === 'windows' ? [...list, 'summary'] : [...list, 'room', 'summary'];
        if (mainId) list.push(...(otherId ? ['drag', 'swap', 'resize', 'theater', 'controls'] as StepId[] : ['drag', 'resize', 'theater', 'controls'] as StepId[]));
        else list.push('windows_intro');
        if (hasChat) list.push('chat');
        if (hasEmpty) list.push('empty');
        // 第二段不再重複第一段教過的搜尋框與平台切換
        // 邊緣停靠型只有一步（停靠標籤）
        const island = islandStyle === 'edgeDock' ? ['dock'] as StepId[] : ISLAND_STEPS;
        list.push(...(mode === 'windows' ? island.filter(s => !TAUGHT_IN_INTRO.includes(s)) : island));
        list.push('summary');
        return list;
    }, [mode, mainId, otherId, hasChat, hasEmpty, hasFavorites, islandStyle]);
    const step = steps[Math.min(stepIdx, steps.length - 1)];
    const searchScope = mode === 'intro' ? SEARCH_SCOPE_CENTER : SEARCH_SCOPE_ISLAND;

    // 略過／Esc：整個導覽都不再自動跑（包括空畫布的第二段）
    const close = useCallback(() => {
        writeFlag(CANVAS_TOUR_DONE_KEY);
        setOpen(false);
        setStepIdx(0);
        setMode('full');
    }, [setOpen]);

    const next = useCallback(() => {
        if (stepIdx < steps.length - 1) { setStepIdx(i => i + 1); return; }
        if (mode === 'intro') {
            // 看完第一段：只記第一段，等第一路直播加入再接第二段
            writeFlag(CANVAS_TOUR_INTRO_DONE_KEY);
            setOpen(false);
            setStepIdx(0);
            setMode('full');
            return;
        }
        close();
    }, [stepIdx, steps.length, mode, close, setOpen]);

    const back = useCallback(() => setStepIdx(i => Math.max(0, i - 1)), []);

    // 找出目標元素、掛 data-tour-active 讓工具列與縮放角顯示，並量位置
    useLayoutEffect(() => {
        if (!open) return;
        const targetWindowId = step === 'swap' ? otherId : mainId;
        const win = targetWindowId ? findWindow(targetWindowId) : null;
        const main = mainId ? findWindow(mainId) : null;
        // 只有視窗步驟需要強制顯示工具列與縮放角；其他時候畫面保持乾淨
        if (WINDOW_STEPS.includes(step)) main?.setAttribute('data-tour-active', '');

        const measure = () => {
            const els = stepTargets(step, win, searchScope).filter((el): el is HTMLElement => !!el);
            if (els.length === 0) { setRect(null); return; }
            const rs = els.map(el => el.getBoundingClientRect());
            // 往外留 PAD，但夾在可視範圍內：版面填滿畫布，視窗常貼著螢幕邊，超出去的框線與角框會被裁掉看不到
            const top = Math.max(EDGE, Math.min(...rs.map(r => r.top)) - PAD);
            const left = Math.max(EDGE, Math.min(...rs.map(r => r.left)) - PAD);
            const bottom = Math.min(window.innerHeight - EDGE, Math.max(...rs.map(r => r.bottom)) + PAD);
            const right = Math.min(window.innerWidth - EDGE, Math.max(...rs.map(r => r.right)) + PAD);
            setRect({ top, left, width: Math.max(0, right - left), height: Math.max(0, bottom - top) });
        };
        measure();
        // 島剛被釘住展開時還在動畫中，量到的是收起時的位置
        const settle = setTimeout(measure, ISLAND_SETTLE_MS);
        window.addEventListener('resize', measure);
        // 動畫被延後（分頁在背景時轉場會暫停）也要跟上：任何轉場結束都重量一次
        document.addEventListener('transitionend', measure, true);
        // 搜尋那一步：示範輸入後結果清單才出現，監看搜尋框範圍內的 DOM 變化重量（只在這一步掛）
        const scopeEl = step === 'search' ? qs(searchScope) : null;
        const mo = scopeEl ? new MutationObserver(measure) : null;
        if (scopeEl) mo!.observe(scopeEl, { childList: true, subtree: true });
        return () => {
            clearTimeout(settle);
            mo?.disconnect();
            window.removeEventListener('resize', measure);
            document.removeEventListener('transitionend', measure, true);
            main?.removeAttribute('data-tour-active');
        };
    }, [open, step, mainId, otherId, searchScope]);

    // 「搜尋頻道」那一步：在動態島搜尋框一個字一個字打出範例字，讓真的搜尋結果展開給使用者看。
    // 用原生 value setter＋input 事件，React 的 onChange 照常觸發（不碰 IslandSearch 的內部狀態）；
    // 離開這一步（下一步、上一步、略過、Esc、關閉）一律清空，結果清單跟著收起。
    useEffect(() => {
        if (!open || step !== 'search') return;
        const input = qs(`${searchScope} input`) as HTMLInputElement | null;
        if (!input) return;
        const typeInto = (value: string) => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
        };
        const timers = Array.from(TOUR_SEARCH_DEMO, (_, i) =>
            setTimeout(() => typeInto(TOUR_SEARCH_DEMO.slice(0, i + 1)), DEMO_TYPE_MS * (i + 1)));
        return () => {
            timers.forEach(clearTimeout);
            typeInto('');
        };
    }, [open, step, searchScope]);

    // Esc 略過、Enter／→ 下一步；焦點放在主要按鈕
    useEffect(() => {
        if (!open) return;
        primaryRef.current?.focus();
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
            else if (e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); next(); }
            else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
        };
        // capture：先於全域快捷鍵（Esc 平常用來離開劇院模式）
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [open, next, back, close, stepIdx]);

    if (!open) return null;

    const vw = window.innerWidth, vh = window.innerHeight;
    const isPage = PAGE_STEPS.includes(step);
    // 第一次繪製前還量不到，先用估計值；量到之後以實際高度決定放上方或下方
    const CARD_W = isPage ? 400 : 300, CARD_H = cardH || (step === 'summary' ? 420 : isPage ? 220 : 170);
    // 卡片放在目標下方，放不下就放上方；說明頁與找不到目標時置中
    const centerCard = step === 'resize' && rect;
    const cardTop = centerCard
        ? rect.top + rect.height / 2 - CARD_H / 2
        : rect
        ? (rect.top + rect.height + 12 + CARD_H < vh ? rect.top + rect.height + 12 : Math.max(12, rect.top - CARD_H - 12))
        : vh / 2 - CARD_H / 2;
    const cardLeft = centerCard
        ? rect.left + rect.width / 2 - CARD_W / 2
        : rect
        ? Math.min(Math.max(12, rect.left + rect.width / 2 - CARD_W / 2), vw - CARD_W - 12)
        : vw / 2 - CARD_W / 2;
    const last = stepIdx >= steps.length - 1;

    return createPortal(
        <div className="fixed inset-0 z-[200]" data-canvas-tour>
            {/* 聚光燈：大範圍陰影挖出目標；沒有目標就整片半透明
                卡片、聚光框、角框一律 top/left 0＋transform 移動：點擊 0.5 秒後才重量（搜尋結果展開、
                動態島動畫結束）時改 top/left 會被算成 layout shift，GA4 量到 CLS 0.3；transform 不計入 */}
            {rect ? (
                <div
                    aria-hidden
                    className="pointer-events-none fixed rounded-lg border-2 border-indigo-300 transition-[transform,width,height] duration-200"
                    style={{
                        top: 0, left: 0, width: rect.width, height: rect.height,
                        transform: `translate(${rect.left}px, ${rect.top}px)`,
                        boxShadow: '0 0 0 9999px rgba(2,6,23,0.62)',
                    }}
                />
            ) : (
                <div aria-hidden className="fixed inset-0 bg-slate-950/60" />
            )}
            {step === 'resize' && rect && CORNERS.map(c => (
                <div
                    key={c}
                    aria-hidden
                    data-tour-corner={c}
                    className="pointer-events-none fixed h-7 w-7 border-amber-300 transition-transform duration-200"
                    style={cornerStyle(c, rect)}
                />
            ))}
            <div
                ref={cardRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="canvas-tour-title"
                aria-describedby="canvas-tour-body"
                className="fixed rounded-xl border border-indigo-400/60 bg-indigo-950/95 p-4 text-white shadow-2xl"
                style={{ top: 0, left: 0, transform: `translate(${Math.max(12, cardLeft)}px, ${Math.max(12, cardTop)}px)`, width: CARD_W, maxWidth: 'calc(100vw - 24px)' }}
            >
                <h2 id="canvas-tour-title" className={cn('mb-1.5 font-semibold', isPage ? 'text-base' : 'text-sm')}>{t(`canvas.tour_${step}_title` as any)}</h2>
                <p id="canvas-tour-body" className="mb-4 whitespace-pre-line text-xs leading-relaxed text-indigo-100/90">{t(bodyKey(step, mode, islandStyle === 'room') as any)}</p>
                {step === 'summary' && (
                    <dl className="mb-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 text-xs" data-tour-summary>
                        {summaryRows(t, islandStyle === 'room').map(([label, keys]) => (
                            <Fragment key={label}>
                                <dt className="text-indigo-100/90">{label}</dt>
                                <dd className="text-right">
                                    <kbd className="rounded border border-white/15 bg-black/40 px-1.5 py-0.5 font-mono text-[10px] text-white/90">{keys}</kbd>
                                </dd>
                            </Fragment>
                        ))}
                    </dl>
                )}
                <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-indigo-200/70">
                        {t('canvas.tour_progress', { current: stepIdx + 1, total: steps.length })}
                    </span>
                    <div className="flex gap-2">
                        {!last && (
                            <button
                                type="button"
                                onClick={close}
                                className="rounded-md px-2 py-1 text-xs text-white/60 hover:text-white"
                            >
                                {t('canvas.tour_skip')}
                            </button>
                        )}
                        {stepIdx > 0 && (
                            <button
                                type="button"
                                onClick={back}
                                className="rounded-md border border-white/20 px-3 py-1 text-xs text-white/80 hover:bg-white/10"
                            >
                                {t('canvas.tour_back')}
                            </button>
                        )}
                        <button
                            ref={primaryRef}
                            type="button"
                            onClick={next}
                            className="rounded-md bg-indigo-500 px-3 py-1 text-xs font-medium hover:bg-indigo-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-200"
                        >
                            {last ? t(mode === 'intro' ? 'canvas.tour_start_done' : 'canvas.tour_done') : t('canvas.tour_next')}
                        </button>
                    </div>
                </div>
            </div>
        </div>,
        document.body,
    );
}

/**
 * 畫布共用聊天室的「合併 Twitch 聊天室」：開關、聊天視窗的分頁規則，以及打開時的提醒。
 * 布局清單與聊天視窗上方是同一個開關（useUIStore.chatMerge，存在 userSettings）。
 * 看合併聊天室不用登入；發言要 Twitch 登入。其他平台的聊天室不能併入。
 */
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import type { CanvasItem, ChatRole } from '../../types/canvas';
import { isSharedChatLayout, isSplitChat, streamContentIdsByPosition } from '../../utils/canvasItemOps';
import { useStreamStore } from '../../store/useStreamStore';
import { useUIStore, type ChatMergeMuted } from '../../store/useUIStore';
import { useAuthStore } from '../auth/authStore';
import { goToLogin } from '../auth/loginReturn';

type PlatformOf = (id: number) => string | undefined;

export interface SharedChatView {
    /** 這個視窗是共用聊天室（上方顯示分頁列、取代下拉選單） */
    shared: boolean;
    /** 有合併開關（沒有 Twitch、只有 1 路、或「其他平台」那個視窗時沒有） */
    canMerge: boolean;
    /** 目前顯示合併聊天室 */
    merged: boolean;
    /** 分頁：'merged' 或直播 id */
    tabs: ('merged' | number)[];
    selected: 'merged' | number | null;
}

const NOT_SHARED: SharedChatView = { shared: false, canMerge: false, merged: false, tabs: [], selected: null };

/** 聊天視窗該顯示哪些分頁、選中哪一個。contentId 就是選中的分頁：指到 Twitch 時（合併開著）就是「合併」 */
export function sharedChatView(items: readonly CanvasItem[], itemId: string, merge: boolean, platformOf: PlatformOf): SharedChatView {
    const item = items.find(i => i.i === itemId);
    if (!item || item.type !== 'chat' || !isSharedChatLayout(items)) return NOT_SHARED;
    const role: ChatRole | undefined = isSplitChat(items) ? item.chatRole : undefined;
    const onCanvas = streamContentIdsByPosition(items);
    const isTwitch = (id: number) => platformOf(id) === 'twitch';
    const mine = role ? onCanvas.filter(id => isTwitch(id) === (role === 'twitch')) : onCanvas;
    const canMerge = role !== 'other' && onCanvas.length >= 2 && mine.some(isTwitch);
    const showingTwitch = item.contentId != null && isTwitch(item.contentId);
    const merged = canMerge && merge && (role === 'twitch' || showingTwitch);
    const streamTabs = canMerge && merge ? mine.filter(id => !isTwitch(id)) : mine;
    return {
        shared: true,
        canMerge,
        merged,
        tabs: canMerge && merge ? ['merged', ...streamTabs] : streamTabs,
        selected: merged ? 'merged' : item.contentId ?? null,
    };
}

/** 開關合併聊天室；打開時停在其他平台分頁的視窗切回 Twitch，並視情況跳提醒 */
export function toggleChatMerge(on: boolean): void {
    useUIStore.getState().setChatMerge(on);
    if (on) useStreamStore.getState().showMergedInSharedChats();
    showMergeReminder();
}

export interface ReminderReasons { login: boolean; youtube: boolean }

/** 要提醒哪些事；沒有可提醒的回 null */
export function mergeReminderReasons(input: {
    merge: boolean;
    items: readonly CanvasItem[];
    platformOf: PlatformOf;
    twitchSignedIn: boolean;
    /** 登入狀態還沒確定：先不提醒登入，免得已登入的人被誤提醒 */
    authUnknown: boolean;
    muted: ChatMergeMuted;
}): ReminderReasons | null {
    const { merge, items, platformOf, twitchSignedIn, authUnknown, muted } = input;
    if (!merge || !isSharedChatLayout(items)) return null;
    const onCanvas = streamContentIdsByPosition(items);
    const platforms = onCanvas.map(platformOf);
    if (onCanvas.length < 2 || !platforms.includes('twitch')) return null;
    const login = !twitchSignedIn && !authUnknown && !muted.login;
    const youtube = platforms.includes('youtube') && !muted.youtube;
    return login || youtube ? { login, youtube } : null;
}

const TOAST_ID = 'chat-merge-reminder';

/** 套用含共用聊天室的版型、或打開開關之後呼叫；條件不成立時收掉舊提醒 */
export function showMergeReminder(): void {
    const { chatMerge, chatMergeMuted } = useUIStore.getState();
    const { canvasItems, streams } = useStreamStore.getState();
    const auth = useAuthStore.getState();
    const reasons = mergeReminderReasons({
        merge: chatMerge,
        items: canvasItems,
        platformOf: id => streams.find(s => s.id === id)?.platform,
        twitchSignedIn: auth.status === 'authed' && !!auth.user?.providers.includes('twitch'),
        authUnknown: auth.status === 'unknown',
        muted: chatMergeMuted,
    });
    // sonner 動態載入：理由同 useStreamSearch 檔頭
    void import('sonner').then(({ toast }) => {
        if (!reasons) { toast.dismiss(TOAST_ID); return; }
        toast.custom(
            () => <MergeReminderCard reasons={reasons} split={isSplitChat(canvasItems)} onDone={() => toast.dismiss(TOAST_ID)} />,
            // 放上方：版型裡聊天室不是靠右就是靠下，放右下角會蓋住輸入框 20 秒
            { id: TOAST_ID, duration: 20_000, position: 'top-center' },
        );
    }).catch(() => { /* 模組載入失敗就不提醒 */ });
}

const primaryBtn = 'h-7 rounded-md bg-purple-600 px-3 text-xs font-medium text-white hover:bg-purple-500';
const plainBtn = 'h-7 rounded-md border border-white/15 px-3 text-xs text-white hover:bg-white/10';

export function MergeReminderCard({ reasons, split, onDone }: { reasons: ReminderReasons; split: boolean; onDone: () => void }) {
    const { t } = useTranslation('common');
    const status = useAuthStore(s => s.status);
    const login = () => {
        onDone();
        // 與合併聊天室輸入區同一條路：已登入但不是 Twitch 帳號時到設定綁定，其餘到登入頁
        if (status === 'authed') useUIStore.getState().openModal('favorites', 'global_settings');
        else goToLogin();
    };
    return (
        <div role="status" className="w-[340px] max-w-[calc(100vw-2rem)] rounded-xl border border-purple-500/60 bg-slate-900 py-3 pl-4 pr-3 text-white shadow-2xl">
            <div className="flex items-center justify-between gap-2">
                <b className="text-[13px] leading-5">{t(reasons.login ? 'chat.reminder_login_title' : 'chat.reminder_youtube_title')}</b>
                <button type="button" onClick={onDone} aria-label={t('chat.reminder_close')} className="flex size-6 shrink-0 items-center justify-center rounded-md text-white/60 hover:bg-white/10 hover:text-white">
                    <X className="size-3.5" />
                </button>
            </div>
            {reasons.login && <p className="mt-1 text-xs leading-[18px] text-white/70">{t(status === 'authed' ? 'chat.reminder_other_account' : 'chat.reminder_login')}</p>}
            {reasons.youtube && <p className="mt-1 text-xs leading-[18px] text-white/70">{t(split ? 'chat.reminder_youtube_window' : 'chat.reminder_youtube_tab')}</p>}
            <div className="flex flex-wrap items-center gap-2 pt-2">
                {reasons.login ? (
                    <>
                        <button type="button" className={primaryBtn} onClick={login}>{t(status === 'authed' ? 'chat.reminder_switch_login' : 'chat.reminder_do_login')}</button>
                        <button type="button" className={plainBtn} onClick={() => { onDone(); useUIStore.getState().setChatMerge(false); }}>{t('chat.reminder_turn_off')}</button>
                    </>
                ) : (
                    <button type="button" className={primaryBtn} onClick={onDone}>{t('chat.reminder_ok')}</button>
                )}
                <button type="button" className="ml-auto h-7 px-1 text-xs text-white/60 underline hover:text-white" onClick={() => {
                    // 只送要靜音的那幾種：送 false 會把之前按過的另一種解除
                    useUIStore.getState().muteChatMergeReminder({ ...(reasons.login ? { login: true } : {}), ...(reasons.youtube ? { youtube: true } : {}) });
                    onDone();
                }}>
                    {t('chat.reminder_mute')}
                </button>
            </div>
        </div>
    );
}

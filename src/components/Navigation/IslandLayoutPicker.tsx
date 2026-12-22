import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useStreamStore } from '../../store/useStreamStore';
import { useUIStore } from '../../store/useUIStore';
import { useAuthStore } from '../../features/auth/authStore';
import { goToLogin } from '../../features/auth/loginReturn';
import { showMergeReminder, toggleChatMerge } from '../../features/chat/chatMerge';
import { Button } from '../../components/ui/button';
import { ScrollArea } from '../../components/ui/scroll-area';
import { LayoutGrid, Settings, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SaveLayoutDialog } from '../../components/Layout/SaveLayoutDialog';
import { cn } from '../ui/utils';
import { getCanvasAspect } from '../../utils/layoutPresets';
import { isSplitChat } from '../../utils/canvasItemOps';
import { catalogPreset, orientationOf, presetsFor, type LayoutPresetSpec, type ScreenOrientation } from '../../utils/layoutCatalog';
import {
    MANY_COUNTS, countOptions, defaultCount, geometryKey, presetGeometryKey, statusOf, summarizeSlots, thumbCells,
    type PickerTab, type ThumbCell,
} from './layoutPickerModel';
import { FN, ISLAND_PANEL_STYLE, islandHeaderChipStyle } from './islandTokens';
import { PLATFORM_STYLE, platformStyle } from '../../utils/platforms';

// Layout 面板主題色(對齊設計 FN.layout = violet)
const LAYOUT_ACCENT = FN.layout.c;

interface IslandLayoutPickerProps {
    isExpanded: boolean;
    onMouseLeave?: () => void;
    onOpenSettings: () => void;
    // SaveLayoutDialog 是 portal(不在島子樹),其 open 需上拋給動態島釘住,避免操作時島被誤隱藏
    onSaveDialogOpenChange?: (open: boolean) => void;
    // 'popover'(預設):彈出在觸發按鈕正上方置中,對齊原本動態島的呈現方式。
    // 'inline':拿掉彈出定位與 hover 自動收合,以一般文件流渲染,供邊緣停靠型態的詳細畫面直接嵌入。
    variant?: 'popover' | 'inline';
}

const currentOrientation = () => orientationOf(getCanvasAspect());

/** 目前螢幕方向（視窗寬高比），清單預設顯示它 */
function useScreenOrientation(): ScreenOrientation {
    const [orientation, setOrientation] = useState(currentOrientation);
    useEffect(() => {
        const onResize = () => setOrientation(currentOrientation());
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);
    return orientation;
}

const segClass = (on: boolean) => cn(
    'flex h-8 flex-1 items-center justify-center gap-2 rounded-md text-xs transition-colors',
    on ? 'bg-white/12 text-white' : 'text-white/60 hover:text-white',
);

/** 色線平分給在場的平台 */
const stripeGradient = (platforms: NonNullable<ThumbCell['stripe']>) => {
    const share = 100 / platforms.length;
    const stops = platforms.map((p, i) => `${PLATFORM_STYLE[p].stripe} ${i * share}% ${(i + 1) * share}%`);
    return `linear-gradient(90deg, ${stops.join(', ')})`;
};

/** 版型縮圖：24×24 格照比例擺；直播格依平台分色，聊天格是條紋加上緣的平台色線 */
function LayoutThumb({ cells, className }: { cells: ThumbCell[]; className: string }) {
    return (
        <span aria-hidden className={cn('relative block shrink-0 overflow-hidden rounded bg-black/50', className)}>
            {cells.map((c, i) => (
                <i
                    key={i}
                    data-thumb={c.kind}
                    data-platform={c.platform ?? c.stripe?.join(' ')}
                    className={cn(
                        'absolute flex items-center justify-center overflow-hidden rounded-[2px] border text-[10px] not-italic leading-3 tabular-nums text-white',
                        c.kind === 'live' && platformStyle(c.platform)?.thumbCell,
                        c.kind === 'empty' && 'border-dashed border-white/30 text-white/50',
                        c.kind === 'chat' && 'border-slate-400/45 [text-shadow:0_0_2px_#000]',
                    )}
                    style={{
                        left: `calc(${(c.rect.x / 24) * 100}% + 1px)`,
                        top: `calc(${(c.rect.y / 24) * 100}% + 1px)`,
                        width: `calc(${(c.rect.w / 24) * 100}% - 2px)`,
                        height: `calc(${(c.rect.h / 24) * 100}% - 2px)`,
                        ...(c.kind === 'chat' ? {
                            background: `${c.stripe ? `${stripeGradient(c.stripe)} top / 100% 3px no-repeat, ` : ''}repeating-linear-gradient(180deg, transparent 0 3px, rgba(148,163,184,0.28) 3px 4px), rgba(148,163,184,0.12)`,
                        } : {}),
                    }}
                >
                    {c.label}
                </i>
            ))}
        </span>
    );
}

export const IslandLayoutPicker = ({ isExpanded, onMouseLeave, onOpenSettings, onSaveDialogOpenChange, variant = 'popover' }: IslandLayoutPickerProps) => {
    const { t: typedT } = useTranslation(['common', 'favorites'] as const);
    const t = typedT as unknown as (key: string, options?: Record<string, unknown>) => string;
    const customLayouts = useStreamStore(state => state.customLayouts);
    const canvasItems = useStreamStore(state => state.canvasItems);
    const chatCols = useStreamStore(state => state.chatColumnWidth);
    // 只訂閱平台序列：音量、直播狀態的更新不重畫清單
    const platforms = useStreamStore(useShallow(state => state.streams.map(s => s.platform as string)));
    const merge = useUIStore(state => state.chatMerge);
    const authStatus = useAuthStore(state => state.status);
    const twitchSignedIn = useAuthStore(state => state.status === 'authed' && !!state.user?.providers.includes('twitch'));
    const screen = useScreenOrientation();

    const [saveDialogOpen, setSaveDialogOpen] = useState(false);
    // 以下三個 null＝跟著目前畫布／螢幕
    const [pickedTab, setPickedTab] = useState<PickerTab | null>(null);
    const [pickedOrientation, setPickedOrientation] = useState<ScreenOrientation | null>(null);
    const [pickedCount, setPickedCount] = useState<number | null>(null);
    const [pickedSplit, setPickedSplit] = useState<boolean | null>(null);
    const [hover, setHover] = useState<{ slots: number; custom: boolean } | null>(null);

    const live = platforms.length;
    const tab: PickerTab = pickedTab ?? (canvasItems.some(i => i.type === 'chat') ? 'chat' : 'video');
    const orientation = pickedOrientation ?? screen;
    const count = Math.min(pickedCount ?? defaultCount(tab, live), tab === 'video' ? 7 : 6);
    const hasTwitch = platforms.includes('twitch');
    const hasYouTube = platforms.includes('youtube');
    const hasKick = platforms.includes('kick');
    // Twitch 以外的平台（聊天室併不進合併聊天室）都算另一邊
    const mixed = hasTwitch && (hasYouTube || hasKick);
    const split = mixed && (pickedSplit ?? isSplitChat(canvasItems));

    const canvasKey = useMemo(() => geometryKey(canvasItems), [canvasItems]);
    const isApplied = (preset: LayoutPresetSpec) => presetGeometryKey(preset, chatCols) === canvasKey;

    const groups = useMemo(() => {
        if (tab === 'video') {
            return count === 7
                ? [{ id: 'many', presets: MANY_COUNTS.flatMap(n => presetsFor(orientation, 'v', n)) }]
                : [{ id: 'video', presets: presetsFor(orientation, 'v', count) }];
        }
        if (tab === 'chat') {
            return [
                ...(count >= 2 ? [{ id: 'shared', presets: presetsFor(orientation, split ? 'm' : 's', count) }] : []),
                { id: 'per_stream', presets: presetsFor(orientation, 'e', count) },
            ];
        }
        return [];
    }, [tab, orientation, count, split]);

    const customs = useMemo(() => customLayouts.map(layout => ({ layout, summary: summarizeSlots(layout.slots) })), [customLayouts]);

    const appliedPreset = groups.flatMap(g => g.presets).find(isApplied);
    const appliedCustom = tab === 'custom' ? customs.find(c => c.summary.key === canvasKey) : undefined;
    const focus = hover ?? (appliedCustom
        ? { slots: appliedCustom.summary.streams.length, custom: true }
        : appliedPreset ? { slots: appliedPreset.count, custom: false } : null);
    const status = statusOf(live, focus?.slots ?? null, !!focus?.custom);

    // 同步內部狀態並上拋,讓動態島在 dialog 開啟期間維持釘住
    const handleSaveDialogChange = (open: boolean) => {
        setSaveDialogOpen(open);
        onSaveDialogOpenChange?.(open);
    };

    const applyPreset = (id: string) => {
        useStreamStore.getState().applyPresetLayout(id);
        showMergeReminder();
    };
    const applyCustom = (id: string) => {
        useStreamStore.getState().applyCustomLayout(id);
        showMergeReminder();
    };
    const chooseSplit = (on: boolean) => {
        setPickedSplit(on);
        // 畫布上正是這一款的另一種聊天室排法時，直接換過去
        if (appliedPreset && (appliedPreset.mode === 's' || appliedPreset.mode === 'm')) {
            const other = catalogPreset(appliedPreset.id.replace(on ? /^(.)S/ : /^(.)M/, on ? '$1M' : '$1S'));
            if (other && other.id !== appliedPreset.id) applyPreset(other.id);
        }
    };
    const chooseTab = (next: PickerTab) => { setPickedTab(next); setHover(null); };

    const canMerge = hasTwitch && count >= 2;
    const mergeOn = canMerge && merge;
    const needsTwitch = mergeOn && !twitchSignedIn && authStatus !== 'unknown';
    const mergeHint = !hasTwitch ? 'layout.merge_no_twitch'
        : count < 2 ? 'layout.merge_one_stream'
            : !merge ? 'layout.merge_off'
                : needsTwitch ? (authStatus === 'authed' ? 'layout.merge_read_only' : 'layout.merge_need_login')
                    : hasKick ? 'layout.merge_twitch_only_other' : hasYouTube ? 'layout.merge_twitch_only' : 'layout.merge_all';
    const login = () => {
        if (authStatus === 'authed') useUIStore.getState().openModal('favorites', 'global_settings');
        else goToLogin();
    };

    const groupTitle = (id: string) => (id === 'many' ? t('layout.group_many')
        : id === 'per_stream' ? t('layout.group_per_stream_chat')
            : id === 'shared' ? t(!hasTwitch || !merge ? 'layout.group_chat_tabs' : mixed ? 'layout.group_chat_merged' : 'layout.group_chat_merged_one')
                : null);

    const thumbSize = orientation === 'P' ? 'h-24 w-[54px]' : 'h-[52px] w-[92px]';

    return (
        <>
            <div
                onMouseLeave={variant === 'popover' ? onMouseLeave : undefined}
                className={variant === 'inline'
                    ? "relative w-full overflow-hidden text-white"
                    : cn(
                        "absolute bottom-full left-1/2 -translate-x-1/2 mb-3.5 w-[340px] overflow-hidden transition-all duration-300 ease-out origin-bottom text-white",
                        isExpanded
                            ? "opacity-100 scale-100 translate-y-0"
                            : "opacity-0 scale-95 translate-y-3.5 pointer-events-none"
                    )}
                style={variant === 'inline' ? undefined : ISLAND_PANEL_STYLE}
            >
                {/* Panel header(violet icon chip) */}
                <div
                    className="flex items-center justify-between"
                    style={{ padding: '10px 16px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}
                >
                    <div className="flex items-center gap-2.5">
                        <span
                            className="flex items-center justify-center"
                            style={islandHeaderChipStyle(LAYOUT_ACCENT)}
                        >
                            <LayoutGrid className="size-4" />
                        </span>
                        <span className="text-sm font-semibold">{t('common.layout_list')}</span>
                    </div>

                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs hover:bg-white/10"
                        style={{ color: LAYOUT_ACCENT }}
                        onClick={onOpenSettings}
                    >
                        <Settings className="size-3.5 mr-1" />
                        {t('common.manage')}
                    </Button>
                </div>

                <div className="flex flex-col gap-2 p-3">
                    <div role="group" aria-label={t('layout.orientation_label')} className="flex gap-0.5 rounded-lg bg-white/5 p-0.5">
                        {(['L', 'P'] as const).map(o => (
                            <button key={o} type="button" aria-pressed={orientation === o} className={segClass(orientation === o)} onClick={() => { setPickedOrientation(o); setHover(null); }}>
                                <span aria-hidden className={cn('inline-block rounded-[2px] border-[1.5px] border-current', o === 'L' ? 'h-2.5 w-4' : 'h-4 w-2.5')} />
                                {t(o === 'L' ? 'layout.screen_landscape' : 'layout.screen_portrait')}
                                {screen === o && <span className="rounded-full bg-purple-500/20 px-1.5 text-[11px] leading-4 text-purple-200">{t('layout.screen_current')}</span>}
                            </button>
                        ))}
                    </div>

                    <div role="group" aria-label={t('layout.tabs_label')} className="flex border-b border-white/10">
                        {([
                            { id: 'video', label: t('layout.tab_video') },
                            { id: 'chat', label: t('layout.tab_chat') },
                            { id: 'custom', label: t('layout.tab_custom') },
                        ] as const).map(item => (
                            <button
                                key={item.id}
                                type="button"
                                aria-pressed={tab === item.id}
                                onClick={() => chooseTab(item.id)}
                                className={cn('-mb-px h-8 flex-1 border-b-2 text-[13px] transition-colors', tab === item.id ? 'border-purple-500 text-white' : 'border-transparent text-white/55 hover:text-white')}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>

                    {tab !== 'custom' ? (
                        <div role="group" aria-label={t('layout.stream_count')} className="flex h-8 items-center gap-1">
                            <span className="mr-auto text-xs text-white/60">{t('layout.stream_count')}</span>
                            {countOptions(tab).map(n => (
                                <button
                                    key={n}
                                    type="button"
                                    aria-pressed={count === n}
                                    aria-label={t(n === 7 ? 'layout.streams_n_or_more' : 'layout.streams_n', { n })}
                                    onClick={() => { setPickedCount(n); setHover(null); }}
                                    className={cn('h-7 w-8 rounded-lg border text-[13px] tabular-nums transition-colors', count === n ? 'border-purple-500 bg-purple-500/20 text-white' : 'border-white/10 text-white/60 hover:text-white')}
                                >
                                    {n === 7 ? '7+' : n}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div className="flex h-8 items-center justify-between gap-2">
                            <span className="text-xs text-white/60">{t('layout.my_layouts')}</span>
                            <span className="rounded-full bg-white/5 px-2 text-[11px] leading-5 text-white/60">{customLayouts.length}</span>
                        </div>
                    )}

                    {tab === 'chat' && (
                        <div className={cn('flex min-h-[52px] items-center gap-2 rounded-lg border px-2', needsTwitch ? 'border-purple-500/45 bg-purple-500/10' : 'border-white/10 bg-black/30')}>
                            <button
                                type="button"
                                role="switch"
                                aria-checked={mergeOn}
                                aria-disabled={!canMerge}
                                onClick={() => { if (canMerge) toggleChatMerge(!merge); }}
                                className={cn('flex min-w-0 flex-1 items-center justify-between gap-2 py-2 text-left', !canMerge && 'cursor-default')}
                            >
                                <span className="flex min-w-0 flex-col">
                                    <b className={cn('text-[13px] font-medium leading-[18px]', !canMerge && 'opacity-45')}>{t('chat.merge_switch')}</b>
                                    <span className="text-[11px] leading-4 text-white/60">{t(mergeHint)}</span>
                                </span>
                                <span aria-hidden className={cn('relative inline-block h-4 w-7 shrink-0 rounded-full transition-colors', mergeOn ? 'bg-purple-600' : 'bg-white/20', !canMerge && 'opacity-45')}>
                                    <span className={cn('absolute top-0.5 size-3 rounded-full bg-white transition-[left]', mergeOn ? 'left-3.5' : 'left-0.5')} />
                                </span>
                            </button>
                            {needsTwitch && (
                                <button type="button" onClick={login} className="h-7 shrink-0 rounded-md bg-purple-600 px-2 text-xs font-medium text-white hover:bg-purple-500">
                                    {t(authStatus === 'authed' ? 'chat.reminder_switch_login' : 'chat.reminder_do_login')}
                                </button>
                            )}
                        </div>
                    )}

                    {/* 高度跟著螢幕：矮螢幕（768px）時清單縮短，面板才不會超出上緣 */}
                    <ScrollArea
                        onMouseLeave={() => setHover(null)}
                        className="-mr-2 h-[clamp(160px,calc(100dvh-440px),320px)] pr-2 [&>[data-radix-scroll-area-viewport]>div]:!block"
                    >
                        {tab !== 'custom' ? (
                            <div className="flex flex-col gap-3 pb-1">
                                {groups.map(group => (
                                    <div key={group.id} className="flex flex-col gap-1">
                                        {groupTitle(group.id) && (
                                            <div className="flex min-h-6 items-center justify-between gap-2">
                                                <h4 className="text-xs text-white/60">{groupTitle(group.id)}</h4>
                                                {group.id === 'shared' && mixed && (
                                                    <span role="group" aria-label={t(hasKick ? 'layout.other_chat' : 'layout.youtube_chat')} className="flex shrink-0 gap-0.5 rounded-lg border border-white/10 bg-black/30 p-0.5">
                                                        {[false, true].map(on => (
                                                            <button key={String(on)} type="button" aria-pressed={split === on} onClick={() => chooseSplit(on)} className={cn('h-5 rounded-md px-2 text-[11px]', split === on ? 'bg-white/15 text-white' : 'text-white/55 hover:text-white')}>
                                                                {t(hasKick
                                                                    ? (on ? 'layout.other_separate' : 'layout.other_in_tabs')
                                                                    : (on ? 'layout.youtube_separate' : 'layout.youtube_in_tabs'))}
                                                            </button>
                                                        ))}
                                                    </span>
                                                )}
                                            </div>
                                        )}
                                        <div className={cn('grid gap-1', orientation === 'P' ? 'grid-cols-4' : 'grid-cols-3')}>
                                            {group.presets.map(preset => {
                                                const label = group.id === 'many' ? t('layout.streams_n', { n: preset.count }) : t(`layout.preset_${preset.nameKey}`);
                                                const on = preset === appliedPreset;
                                                return (
                                                    <button
                                                        key={preset.id}
                                                        type="button"
                                                        data-preset={preset.id}
                                                        aria-pressed={on}
                                                        title={label}
                                                        onClick={() => applyPreset(preset.id)}
                                                        onMouseEnter={() => setHover({ slots: preset.count, custom: false })}
                                                        onFocus={() => setHover({ slots: preset.count, custom: false })}
                                                        onBlur={() => setHover(null)}
                                                        className={cn('flex min-w-0 flex-col items-center gap-1 rounded-lg border py-1 transition-colors', on ? 'border-purple-500 bg-purple-500/10' : 'border-transparent hover:bg-white/10')}
                                                    >
                                                        <LayoutThumb className={thumbSize} cells={thumbCells(preset.streams, preset.chats, preset.mode, platforms)} />
                                                        <span className={cn('max-w-full truncate text-[11px] leading-4', on ? 'text-white' : 'text-white/60')}>{label}</span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : customs.length === 0 ? (
                            <div className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-white/10 px-4 py-10 text-center">
                                <LayoutGrid className="size-5 opacity-30" aria-hidden />
                                <b className="text-sm font-medium">{t('favorites:layout_manager.no_layouts')}</b>
                                <span className="text-xs text-white/55">{t('favorites:layout_manager.no_layouts_desc')}</span>
                            </div>
                        ) : (
                            <div className="flex flex-col gap-1 pb-1">
                                {customs.map(({ layout, summary }) => {
                                    const n = summary.streams.length;
                                    const meta = summary.chats.length === 0 ? t('layout.custom_meta_video', { n })
                                        : summary.shared ? t('layout.custom_meta_shared', { n })
                                            : t('layout.custom_meta_chats', { n, chats: summary.chats.length });
                                    const on = appliedCustom?.layout.id === layout.id;
                                    return (
                                        <button
                                            key={layout.id}
                                            type="button"
                                            aria-pressed={on}
                                            onClick={() => applyCustom(layout.id)}
                                            onMouseEnter={() => setHover({ slots: n, custom: true })}
                                            onFocus={() => setHover({ slots: n, custom: true })}
                                            onBlur={() => setHover(null)}
                                            className={cn('flex w-full items-center gap-3 rounded-lg border bg-black/30 p-2 text-left transition-colors hover:bg-white/10', on ? 'border-purple-500' : 'border-white/10')}
                                        >
                                            <LayoutThumb className="h-9 w-16 [&>i]:text-[0px]" cells={thumbCells(summary.streams, summary.chats, summary.shared ? 's' : 'e', platforms)} />
                                            <span className="flex min-w-0 flex-col">
                                                <b className="truncate text-sm font-medium">{layout.name}</b>
                                                <span className="truncate text-xs text-white/55">{meta}</span>
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </ScrollArea>

                    {tab === 'custom' && (
                        <Button
                            className="w-full bg-purple-600 hover:bg-purple-700 text-white shadow-lg shadow-purple-900/20"
                            onClick={() => handleSaveDialogChange(true)}
                        >
                            <Plus className="size-4 mr-2" />
                            {t('common.save_layout')}
                        </Button>
                    )}
                </div>

                <div aria-live="polite" className="border-t border-white/10 px-4 py-2 text-xs leading-[18px] text-white/60">
                    {t(status.key, { ...status })}
                </div>
            </div>

            <SaveLayoutDialog
                open={saveDialogOpen}
                onOpenChange={handleSaveDialogChange}
            />
        </>
    );
};

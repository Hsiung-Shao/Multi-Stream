import { useState } from 'react';
import {
    DndContext,
    closestCenter,
    PointerSensor,
    useSensor,
    useSensors,
    DragEndEvent
} from '@dnd-kit/core';
import {
    SortableContext,
    horizontalListSortingStrategy,
    useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronLeft, ChevronRight, RefreshCw, X } from 'lucide-react';
import { Slider } from '../ui/slider';
import { ScrollArea } from '../ui/scroll-area';
import { StreamListItem, faderClass, muteBtnClass, streamDisplayName } from './StreamListItem';
import { KickVolumeHint } from '../KickHints';
import { VolumeNumberInput } from './VolumeNumberInput';
import { useUIStore } from '../../store/useUIStore';
import { useStreamStore } from '../../store/useStreamStore';
import { track } from '../../utils/analytics';
import { cn } from '../ui/utils';
import { useTranslation } from 'react-i18next';
import { SOLID_PANEL_STYLE } from './islandTokens';
import { setMasterLevel, setStreamLevel } from '../../store/audioLevelActions';
import { supportsVolume } from '../../utils/audioLevels';

// 一路一條推桿；拖曳把手是名稱鈕（點一下＝選取，拖超過 4px＝排序）
const SortableStrip = (props: Omit<React.ComponentProps<typeof StreamListItem>, 'dragHandleProps' | 'isDragging'> & { id: string }) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: props.id });
    return (
        <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, zIndex: isDragging ? 10 : 1, position: 'relative' }}>
            {/* 不帶 aria-roledescription／aria-describedby：dnd-kit 預設說明是「按空白鍵拿起」，這裡空白鍵是選取、鍵盤排序走底列左移/右移 */}
            <StreamListItem {...props} isDragging={isDragging} dragHandleProps={{ tabIndex: attributes.tabIndex, ...listeners }} />
        </div>
    );
};

const footerBtnClass = 'inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-[#a1a1a6] hover:bg-[#232325] hover:text-[#ededed] disabled:pointer-events-none disabled:opacity-40';

interface MediaControlPanelProps {
    isExpanded: boolean;
    onMouseLeave?: () => void;
    // 'popover'(預設):彈出在觸發按鈕正上方置中,對齊原本動態島的呈現方式。
    // 'inline':拿掉彈出定位與 hover 自動收合,以一般文件流渲染,供邊緣停靠與房間模式直接嵌入（推桿較短）。
    variant?: 'popover' | 'inline';
}

export const MediaControlPanel = ({ isExpanded, onMouseLeave, variant = 'popover' }: MediaControlPanelProps) => {
    const { t } = useTranslation(['common', 'controlPanel']);
    const compact = variant === 'inline';

    const masterVolume = useUIStore(s => s.masterVolume);
    const masterMuted = useUIStore(s => s.masterMuted);
    const setMasterMuted = useUIStore(s => s.setMasterMuted);

    const streams = useStreamStore(s => s.streams);
    const moveStream = useStreamStore(s => s.moveStream);
    const removeStream = useStreamStore(s => s.removeStream);
    const updateStream = useStreamStore(s => s.updateStream);

    // Kick 調不了音量，不列在面板上；編號、路數與左移右移都照列出來的這幾路算
    const listed = streams.filter(s => supportsVolume(s.platform));

    // 選取的那一路（底列對它做左移、右移、重新整理、移除）；被移除後自動失效
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const selectedIndex = listed.findIndex(s => s.id === selectedId);
    const selected = selectedIndex === -1 ? null : listed[selectedIndex];
    const moveSelected = (step: -1 | 1) => moveStream(streams.indexOf(listed[selectedIndex]), streams.indexOf(listed[selectedIndex + step]));

    // 只用指標感測：名稱鈕的 Enter/Space 要留給「選取」，鍵盤排序改用底列的左移/右移
    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event;
        if (active.id !== over?.id) {
            const oldIndex = streams.findIndex((s) => s.id.toString() === active.id);
            const newIndex = streams.findIndex((s) => s.id.toString() === over?.id);
            if (oldIndex !== -1 && newIndex !== -1) moveStream(oldIndex, newIndex);
        }
    };

    // 切換全體靜音(標題列按鈕 + 總音量的 M 共用):同步 UI 狀態、批次靜音、送 GA4 事件。
    // 注意:雙擊「解除個別靜音」與音量歸零的自動靜音屬不同語意,不走此函式。
    const applyMasterMute = (next: boolean) => {
        setMasterMuted(next);
        useStreamStore.getState().setAllMuted(next);
        track.toggleMuteAll(next);
    };

    // 總音量（推桿與數字輸入共用）：所有路等比例一起變（setMasterLevel）；拉到 0 自動全部靜音，從靜音拉回大於 0 自動解除
    const applyMasterVolume = (newVal: number) => {
        setMasterLevel(newVal);
        if (newVal === 0 && !masterMuted) {
            setMasterMuted(true);
            useStreamStore.getState().setAllMuted(true);
        } else if (newVal > 0 && masterMuted) {
            setMasterMuted(false);
            useStreamStore.getState().setAllMuted(false);
        }
    };

    // 雙擊「總音量」：只解除所有單獨靜音，不動總靜音本身（單獨靜音歸單獨靜音）
    const handleMasterMuteDoubleClick = () => {
        useStreamStore.getState().setAllMuted(false);
    };

    const handleRefreshStream = (streamId: number) => {
        const stream = streams.find(s => s.id === streamId);
        if (stream) {
            updateStream(streamId, {
                _reloadKey: ((stream as any)._reloadKey || 0) + 1
            } as any);
        }
    };

    // 單獨靜音不解除總靜音
    const handleToggleMute = (streamId: number) => {
        updateStream(streamId, { isMuted: !streams.find(s => s.id === streamId)?.isMuted });
    };

    // 音量 > 0 且目前靜音 → 自動取消這一路的靜音（不動總靜音）
    const handleVolumeChange = (streamId: number, volume: number) => {
        setStreamLevel(streamId, volume);
        const stream = streams.find(s => s.id === streamId);
        if (stream && stream.isMuted && volume > 0) {
            updateStream(streamId, { isMuted: false });
        }
    };

    const masterLabel = t('controlPanel:masterVolume') || '總音量';

    return (
        <div
            onMouseLeave={variant === 'popover' ? onMouseLeave : undefined}
            className={variant === 'inline'
                ? 'relative w-full overflow-hidden text-[#ededed]'
                : cn(
                    'absolute bottom-full left-1/2 -translate-x-1/2 mb-3.5 w-[440px] overflow-hidden transition-all duration-300 ease-out origin-bottom text-[#ededed]',
                    isExpanded
                        ? 'opacity-100 scale-100 translate-y-0'
                        : 'opacity-0 scale-95 translate-y-3.5 pointer-events-none'
                )}
            style={variant === 'inline'
                ? undefined
                : SOLID_PANEL_STYLE}
        >
            <div className={cn('flex items-center justify-between border-b border-[rgba(237,237,237,0.06)]', compact ? 'h-12 pl-4 pr-3' : 'h-[52px] px-4')}>
                <h2 className={cn('m-0 font-medium', compact ? 'text-sm' : 'text-[15px]')}>{t('common.media') || '媒體控制'}</h2>
                <button
                    type="button"
                    onClick={() => applyMasterMute(!masterMuted)}
                    className="h-7 rounded-md border border-[rgba(237,237,237,0.08)] bg-[#232325] px-2.5 text-[13px] text-[#ededed] hover:bg-[#2c2c2f]"
                >
                    {masterMuted ? (t('controlPanel:unmuteAll') || '解除靜音') : (t('controlPanel:muteAll') || '全部靜音')}
                </button>
            </div>

            <div className={cn('flex gap-1', compact ? 'p-2' : 'p-3')}>
                {/* 總音量條 */}
                <div role="group" aria-label={masterLabel} className={cn('flex shrink-0 flex-col items-center gap-2.5 rounded-[10px] bg-[#141415] py-3', compact ? 'w-14' : 'w-20')}>
                    <span
                        className={cn('cursor-default select-none text-[#a1a1a6]', compact ? 'text-[11px]' : 'text-xs')}
                        onDoubleClick={handleMasterMuteDoubleClick}
                        title={t('controlPanel:masterVolumeDoubleClickHint')}
                    >
                        {masterLabel}
                    </span>
                    <Slider
                        orientation="vertical"
                        thumbLabel={masterLabel}
                        value={[masterVolume]}
                        min={0}
                        max={100}
                        step={1}
                        onValueChange={(value) => applyMasterVolume(value[0])}
                        className={cn(faderClass(compact ? 'short' : 'tall', '[&_[data-slot=slider-range]]:bg-[#7c3aed]'), masterMuted && 'opacity-40')}
                    />
                    <VolumeNumberInput
                        value={masterVolume}
                        dimmed={masterMuted}
                        label={t('controlPanel:masterVolumeValue')}
                        onCommit={applyMasterVolume}
                    />
                    <button
                        type="button"
                        aria-pressed={masterMuted}
                        aria-label={masterMuted ? t('media.unmute_stream') : t('media.mute_stream')}
                        title={masterMuted ? (t('controlPanel:unmuteAll') || '解除靜音') : (t('controlPanel:muteAll') || '全部靜音')}
                        onClick={() => applyMasterMute(!masterMuted)}
                        className={muteBtnClass(masterMuted)}
                    >
                        M
                    </button>
                </div>

                <div aria-hidden="true" className="mx-1 my-2 w-px shrink-0 bg-[rgba(237,237,237,0.06)]" />

                {listed.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center px-4 text-center text-[13px] text-[#85858b]">
                        {streams.length === 0 ? (t('controlPanel:noStreams') || '目前沒有串流') : t('media.kick_volume_hint')}
                    </div>
                ) : (
                    <ScrollArea orientation="horizontal" className="min-w-0 flex-1">
                        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                            <SortableContext items={listed.map(s => s.id.toString())} strategy={horizontalListSortingStrategy}>
                                <div className="flex w-max gap-1 pb-1">
                                    {listed.map((stream, index) => (
                                        <SortableStrip
                                            key={stream.id}
                                            id={stream.id.toString()}
                                            stream={stream}
                                            index={index}
                                            compact={compact}
                                            selected={stream.id === selectedId}
                                            masterMuted={masterMuted}
                                            masterVolume={masterVolume}
                                            onSelect={(id) => setSelectedId(prev => (prev === id ? null : id))}
                                            onToggleMute={handleToggleMute}
                                            onVolumeChange={handleVolumeChange}
                                            t={t}
                                        />
                                    ))}
                                </div>
                            </SortableContext>
                        </DndContext>
                    </ScrollArea>
                )}
            </div>

            {streams.some(s => s.platform === 'kick') && <KickVolumeHint scope="master" />}

            <div className="flex min-h-10 items-center justify-between gap-2 border-t border-[rgba(237,237,237,0.06)] px-4 py-1.5">
                {selected ? (
                    <>
                        <span className="min-w-0 truncate text-xs text-[#a1a1a6]">
                            <span className="font-mono tabular-nums">#{selectedIndex + 1}</span> {streamDisplayName(selected, t)}
                        </span>
                        <div className="flex shrink-0 items-center">
                            <button type="button" className={footerBtnClass} aria-label={t('controlPanel:moveLeft')} title={t('controlPanel:moveLeft')} disabled={selectedIndex === 0} onClick={() => moveSelected(-1)}>
                                <ChevronLeft className="size-4" strokeWidth={1.5} />
                            </button>
                            <button type="button" className={footerBtnClass} aria-label={t('controlPanel:moveRight')} title={t('controlPanel:moveRight')} disabled={selectedIndex === listed.length - 1} onClick={() => moveSelected(1)}>
                                <ChevronRight className="size-4" strokeWidth={1.5} />
                            </button>
                            <button type="button" className={footerBtnClass} aria-label={t('common.refresh')} title={t('common.refresh')} onClick={() => handleRefreshStream(selected.id)}>
                                <RefreshCw className="size-3.5" strokeWidth={1.5} />
                            </button>
                            <button type="button" className={cn(footerBtnClass, 'hover:text-[#f08a8d]')} aria-label={t('controlPanel:remove')} title={t('controlPanel:remove')} onClick={() => removeStream(selected.id)}>
                                <X className="size-4" strokeWidth={1.5} />
                            </button>
                        </div>
                    </>
                ) : (
                    <>
                        <span className="truncate text-xs text-[#85858b]">{t('controlPanel:faderHint')}</span>
                        <span className="shrink-0 font-mono text-xs tabular-nums text-[#85858b]">{t('controlPanel:streamCount', { count: listed.length })}</span>
                    </>
                )}
            </div>
        </div>
    );
};

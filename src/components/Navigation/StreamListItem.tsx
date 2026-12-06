import type { HTMLAttributes } from 'react';
import { Slider } from '../ui/slider';
import { VolumeNumberInput } from './VolumeNumberInput';
import { cn } from '../ui/utils';
import { StreamData } from '../../utils/streamUtils';
import { TFunction } from 'i18next';

/** 推桿共用樣式：灰色軌道、圓角方塊推頭；填色由各條自己給 */
export const faderClass = (height: 'tall' | 'short', fill: string) => cn(
    // Slider 預設的直式高度帶 data-[orientation=vertical] 變體（權重較高），這裡要用同一變體才蓋得過
    'data-[orientation=vertical]:min-h-0 [&_[data-slot=slider-track]]:w-1.5 [&_[data-slot=slider-track]]:bg-[#2c2c2f]',
    '[&_[data-slot=slider-thumb]]:h-3 [&_[data-slot=slider-thumb]]:w-7 [&_[data-slot=slider-thumb]]:rounded-[4px] [&_[data-slot=slider-thumb]]:border-0 [&_[data-slot=slider-thumb]]:bg-[#ededed] [&_[data-slot=slider-thumb]]:shadow-[0_1px_2px_rgba(0,0,0,0.5)]',
    height === 'tall' ? 'data-[orientation=vertical]:h-[180px]' : 'data-[orientation=vertical]:h-[120px]',
    fill,
);

/** M 鈕：亮起（白底黑字）＝已靜音 */
export const muteBtnClass = (muted: boolean) => cn(
    'h-6 w-8 rounded-md border text-[11px] transition-colors',
    muted ? 'border-transparent bg-[#ededed] font-medium text-[#141415]' : 'border-[rgba(237,237,237,0.08)] bg-[#232325] text-[#a1a1a6] hover:text-[#ededed]',
);

const PLATFORM_DOT: Record<string, string> = { twitch: '#a78bfa', youtube: '#f2555a' };

export const streamDisplayName = (stream: StreamData, t: TFunction<['common', 'controlPanel']>) =>
    stream.displayName || (stream as { name?: string }).name || stream.videoId || t('media.stream_fallback_name', { id: stream.id });

interface StreamListItemProps {
    stream: StreamData;
    index: number;
    compact: boolean;
    selected: boolean;
    isDragging?: boolean;
    masterMuted: boolean;
    /** 總音量：小於 100 時在數字框下顯示這一路壓制後的實際音量（＝播放器上看到的值） */
    masterVolume: number;
    onSelect: (id: number) => void;
    onToggleMute: (id: number) => void;
    onVolumeChange: (id: number, volume: number) => void;
    t: TFunction<['common', 'controlPanel']>;
    /** dnd-kit 的拖曳把手屬性（掛在名稱上：點一下＝選取，拖動＝排序） */
    dragHandleProps?: HTMLAttributes<HTMLButtonElement>;
}

/** 媒體面板的一路推桿：名稱、直式音量推桿、數字框、M（靜音） */
export const StreamListItem = ({
    stream,
    index,
    compact,
    selected,
    isDragging,
    masterMuted,
    masterVolume,
    onSelect,
    onToggleMute,
    onVolumeChange,
    t,
    dragHandleProps,
}: StreamListItemProps) => {
    const name = streamDisplayName(stream, t);
    const muted = !!stream.isMuted;
    const volume = stream.volume ?? 100;
    // 實際音量＝每路 × 總音量（2026-12 用戶回報「推桿 38、播放器 11%」看不懂）；總音量 100 時兩者相同就不重複顯示
    const actual = Math.round((volume * masterVolume) / 100);
    const showActual = masterVolume < 100;

    return (
        <div
            role="group"
            aria-label={name}
            className={cn(
                'flex flex-col items-center gap-2.5 rounded-[10px] py-3 transition-colors',
                compact ? 'w-14' : 'w-16',
                selected ? 'bg-[#232325]' : 'hover:bg-[#1f1f21]',
                isDragging && 'bg-[#2c2c2f] shadow-[0_8px_24px_rgba(0,0,0,0.5)]',
            )}
        >
            <button
                type="button"
                {...dragHandleProps}
                aria-pressed={selected}
                title={name}
                onClick={() => onSelect(stream.id)}
                className={cn(
                    'flex w-full cursor-grab items-center justify-center gap-1 px-1 active:cursor-grabbing touch-none',
                    compact ? 'text-[11px]' : 'text-xs',
                    selected ? 'text-[#ededed]' : muted ? 'text-[#85858b]' : 'text-[#a1a1a6]',
                )}
            >
                <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ background: PLATFORM_DOT[stream.platform] ?? '#85858b' }} />
                <span className="truncate">{name}</span>
            </button>
            <Slider
                orientation="vertical"
                thumbLabel={`${name} ${t('controlPanel:volume')}`}
                value={[volume]}
                onValueChange={(vals) => onVolumeChange(stream.id, vals[0])}
                min={0}
                max={100}
                step={1}
                className={cn(
                    faderClass(compact ? 'short' : 'tall', selected ? '[&_[data-slot=slider-range]]:bg-[#ededed]' : '[&_[data-slot=slider-range]]:bg-[#a1a1a6]'),
                    (muted || masterMuted) && 'opacity-40',
                )}
            />
            {/* 總靜音時仍顯示這一路自己的音量，以變暗表示目前聽不到 */}
            <VolumeNumberInput
                value={volume}
                dimmed={masterMuted || muted}
                label={t('controlPanel:streamVolumeValue', { index: index + 1, name })}
                onCommit={(v) => onVolumeChange(stream.id, v)}
                className={selected ? 'border-[#7c3aed]' : undefined}
            />
            {/* 總音量 100 時保留空位（invisible），拖總音量時面板高度才不會跳 */}
            <span
                aria-hidden={!showActual}
                title={showActual ? t('controlPanel:actualVolumeHint', { volume, master: masterVolume, actual }) : undefined}
                className={cn(
                    '-mt-1.5 whitespace-nowrap text-[10px] leading-none tabular-nums text-[#85858b]',
                    !showActual && 'invisible',
                    (masterMuted || muted) && 'opacity-40',
                )}
            >
                {t('controlPanel:actualVolume', { value: actual })}
            </span>
            <button
                type="button"
                aria-pressed={muted}
                aria-label={muted ? t('media.unmute_stream') : t('media.mute_stream')}
                title={muted ? t('media.unmute_stream') : t('media.mute_stream')}
                onClick={() => onToggleMute(stream.id)}
                className={muteBtnClass(muted)}
            >
                M
            </button>
        </div>
    );
};

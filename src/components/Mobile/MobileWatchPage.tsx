import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStreamStore } from '../../store/useStreamStore';
import { useUIStore } from '../../store/useUIStore';
import { Volume2, VolumeX, X, Tv, ChevronDown, ChevronUp } from 'lucide-react';
import { Slider } from '../ui/slider';
import { KickVolumeHint } from '../KickHints';
import { StreamIframe } from '../Canvas/WindowParts/StreamIframe';
import { streamLevel } from '../../utils/audioLevels';
import { PLATFORM_STYLE } from '../../utils/platforms';
import { setMasterLevel } from '../../store/audioLevelActions';

interface MobileWatchPageProps {
    isLandscape?: boolean;
}

export function MobileWatchPage({ isLandscape = false }: MobileWatchPageProps) {
    const { t } = useTranslation();
    const streams = useStreamStore(s => s.streams);
    const removeStream = useStreamStore(s => s.removeStream);
    const masterVolume = useUIStore(s => s.masterVolume);
    const masterMuted = useUIStore(s => s.masterMuted);
    const setMasterMuted = useUIStore(s => s.setMasterMuted);

    const [expandedStream, setExpandedStream] = useState<number | null>(null);

    const activeStreams = streams.filter(s => s.channelId);

    // 每路音量就是實際音量（utils/audioLevels），對齊桌機版 CanvasStreamContent 的 effectiveVolume / effectiveMuted；
    // 總音量拉動時各路等比例一起變（setMasterLevel）。改用 StreamIframe 之後這個值才真的會傳到播放器。
    const resolveAudio = (stream: { level?: number; volume?: number; isMuted?: boolean }) => {
        const volume = masterMuted ? 0 : streamLevel(stream, masterVolume);
        return { volume, muted: masterMuted || (stream.isMuted ?? false) || volume === 0 };
    };

    // 拉到 0 等於總靜音（各路的數字會保留，光看數字仍是有聲），與桌機的媒體控制一致
    const applyMasterVolume = (level: number) => {
        setMasterLevel(level);
        if (masterMuted !== (level === 0)) setMasterMuted(level === 0);
    };

    const hasKick = activeStreams.some(s => s.platform === 'kick');

    if (activeStreams.length === 0) {
        return (
            <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
                <div className="w-20 h-20 rounded-2xl bg-gray-900 border border-white/10 flex items-center justify-center mb-6">
                    <Tv className="w-10 h-10 text-muted-foreground/50" />
                </div>
                <h2 className="text-xl font-bold text-foreground mb-2">
                    {t('mobile.watch.empty_title', '尚未新增串流')}
                </h2>
                <p className="text-sm text-muted-foreground max-w-[280px]">
                    {t('mobile.watch.empty_desc', '點擊下方 + 按鈕來新增 Twitch、YouTube 或 Kick 串流')}
                </p>
            </div>
        );
    }

    // Landscape: streams side-by-side in a scrollable row
    if (isLandscape) {
        return (
            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                {/* Volume bar — compact in landscape */}
                <div className="flex items-center gap-2 px-3 py-1 bg-gray-900/50 border-b border-white/5 shrink-0">
                    <button
                        onClick={() => setMasterMuted(!masterMuted)}
                        className="text-muted-foreground hover:text-white transition-colors"
                    >
                        {masterMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                    <Slider
                        value={[masterMuted ? 0 : masterVolume]}
                        onValueChange={([level]) => applyMasterVolume(level)}
                        max={100}
                        step={1}
                        className="w-32"
                    />
                    <span className="text-[10px] text-muted-foreground w-6 text-right tabular-nums">
                        {masterMuted ? 0 : masterVolume}
                    </span>
                </div>
                {hasKick && <KickVolumeHint scope="master" />}

                {/* Horizontal stream grid */}
                <div className="flex-1 min-h-0 flex gap-1 p-1 overflow-x-auto">
                    {activeStreams.map((stream) => {
                        const audio = resolveAudio(stream);
                        return (
                            <div
                                key={stream.id}
                                className="h-full shrink-0 flex flex-col rounded-lg overflow-hidden border border-white/5 bg-gray-900/40"
                                style={{
                                    width: activeStreams.length === 1
                                        ? '100%'
                                        : activeStreams.length === 2
                                            ? 'calc(50% - 2px)'
                                            : 'calc(50% - 2px)',
                                    minWidth: '280px',
                                }}
                            >
                                {/* Stream Embed — fills available height */}
                                <div className="flex-1 min-h-0 relative">
                                    <StreamIframe
                                        streamData={stream}
                                        volume={audio.volume}
                                        isMuted={audio.muted}
                                    />
                                </div>

                                {/* Compact control bar */}
                                <div className="flex items-center gap-1.5 px-2 py-1 shrink-0">
                                    <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: PLATFORM_STYLE[stream.platform].brand }} />
                                    <span className="text-xs font-medium text-foreground flex-1 truncate">
                                        {stream.displayName || stream.channelId}
                                    </span>
                                    <button
                                        onClick={() => removeStream(stream.id)}
                                        className="p-1 text-muted-foreground hover:text-red-400 transition-colors"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                                {stream.platform === 'kick' && <KickVolumeHint scope="stream" />}
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    }

    // Portrait: vertical stack
    return (
        <div className="flex-1 flex flex-col gap-2 px-2 pt-2 pb-2 overflow-y-auto">
            {/* Global Volume Control */}
            <div className="overflow-hidden rounded-xl border border-white/5 bg-gray-900/50 shrink-0">
                <div className="flex items-center gap-3 px-3 py-2">
                    <button
                        onClick={() => setMasterMuted(!masterMuted)}
                        className="text-muted-foreground hover:text-white transition-colors"
                    >
                        {masterMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    </button>
                    <Slider
                        value={[masterMuted ? 0 : masterVolume]}
                        onValueChange={([level]) => applyMasterVolume(level)}
                        max={100}
                        step={1}
                        className="flex-1"
                    />
                    <span className="text-xs text-muted-foreground w-8 text-right tabular-nums">
                        {masterMuted ? 0 : masterVolume}
                    </span>
                </div>
                {hasKick && <KickVolumeHint scope="master" />}
            </div>

            {/* Stream List */}
            {activeStreams.map((stream) => {
                const isExpanded = expandedStream === stream.id;
                const audio = resolveAudio(stream);

                return (
                    <div
                        key={stream.id}
                        className="rounded-xl overflow-hidden border border-white/5 bg-gray-900/40 shrink-0"
                    >
                        {/* Stream Embed */}
                        <div className="relative w-full aspect-video">
                            <StreamIframe
                                streamData={stream}
                                volume={audio.volume}
                                isMuted={audio.muted}
                            />
                        </div>

                        {/* Stream Controls Bar */}
                        <div className="flex items-center gap-2 px-3 py-2">
                            <div className="w-2 h-2 rounded-full" style={{ background: PLATFORM_STYLE[stream.platform].brand }} />
                            <span className="text-sm font-medium text-foreground flex-1 truncate">
                                {stream.displayName || stream.channelId}
                            </span>

                            <button
                                onClick={() => setExpandedStream(isExpanded ? null : stream.id)}
                                className="p-1.5 text-muted-foreground hover:text-white transition-colors"
                            >
                                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                            </button>
                            <button
                                onClick={() => removeStream(stream.id)}
                                className="p-1.5 text-muted-foreground hover:text-red-400 transition-colors"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        {stream.platform === 'kick' && <KickVolumeHint scope="stream" />}
                    </div>
                );
            })}
        </div>
    );
}

/**
 * Kick 官方播放器：只是一個 iframe，沒有 postMessage 或 JS API。
 *
 * - 靜音只能寫在網址上，所以切換靜音＝換一個新的 iframe 元素（React key）。不可改既有 iframe 的 src：
 *   那會在瀏覽器歷史多留一筆，使用者按上一頁會先倒退播放器。音量調不了，也不進 key。
 * - iframe 寬度從寬縮過 768px 時播放器會自己解除靜音，所以內部寬度固定至少 800px，窄的視窗用 CSS 縮放。
 *   尺寸直接寫進 style，拖曳調整大小時不重繪。
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { useUIStore } from '../../../store/useUIStore';
import type { StreamData } from '../../../utils/streamUtils';
import { cn } from '../../ui/utils';
import { hasUserActivation, useFirstInteraction } from './useFirstInteraction';

const MIN_FRAME_WIDTH = 800;

interface KickPlayerProps {
    streamData: StreamData;
    isMuted: boolean;
    className?: string;
}

export function KickPlayer({ streamData, isMuted, className }: KickPlayerProps) {
    const boxRef = useRef<HTMLDivElement>(null);
    const frameRef = useRef<HTMLIFrameElement | null>(null);
    const [activated, setActivated] = useState(hasUserActivation);
    useFirstInteraction(!activated, () => setActivated(true));

    // 頁面還沒被互動過時要求有聲會被瀏覽器退回靜音，且之後不會自己恢復：先靜音載入，第一次互動後換新的
    const muted = isMuted || !activated;
    const slug = streamData.channelId;

    // 使用者可能在播放器裡自己開了聲音，本站看不到：每次進入總靜音都換一個新的，已標成靜音的那幾路也一樣
    const masterMuted = useUIStore(s => s.masterMuted);
    const [silence, setSilence] = useState({ on: masterMuted, count: 0 });
    if (silence.on !== masterMuted) setSilence({ on: masterMuted, count: silence.count + (masterMuted ? 1 : 0) });

    const fit = useCallback(() => {
        const box = boxRef.current;
        const frame = frameRef.current;
        // 寬 0＝視窗暫時隱藏：維持原尺寸，免得縮過 768px
        if (!box || !frame || box.clientWidth === 0) return;
        const inner = Math.max(MIN_FRAME_WIDTH, box.clientWidth);
        const scale = box.clientWidth / inner;
        frame.style.width = `${inner}px`;
        frame.style.height = `${box.clientHeight / scale}px`;
        frame.style.transform = `scale(${scale})`;
    }, []);

    // 換新的 iframe 時視窗大小沒變、ResizeObserver 不會通知，掛上的當下就套一次
    const attachFrame = useCallback((frame: HTMLIFrameElement | null) => {
        frameRef.current = frame;
        fit();
    }, [fit]);

    useLayoutEffect(() => {
        fit();
        const box = boxRef.current;
        if (!box) return;
        const observer = new ResizeObserver(fit);
        observer.observe(box);
        return () => observer.disconnect();
    }, [fit]);

    return (
        <div ref={boxRef} className={cn('relative h-full w-full overflow-hidden bg-black', className)}>
            <iframe
                key={`${slug}:${muted}:${silence.count}:${streamData._reloadKey ?? 0}`}
                ref={attachFrame}
                src={`https://player.kick.com/${encodeURIComponent(slug)}?autoplay=true&muted=${muted}`}
                title={`Kick: ${streamData.displayName || slug}`}
                allow="autoplay; fullscreen"
                // min-w：還沒量到尺寸時也不能窄於 800px
                className="absolute left-0 top-0 h-full w-full min-w-[800px] origin-top-left border-0"
            />
        </div>
    );
}

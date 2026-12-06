import { useEffect, useRef } from 'react';
import { usePlayerStore } from '../../../store/playerStore';
import { apiLoader } from '../../../utils/apiLoader';
import { StreamData } from '../../../utils/streamUtils';
import { detectAudioDrift, isUserDrift, type AudioState, type DriftState } from './audioDrift';

interface StreamIframeProps {
    streamData: StreamData;
    volume: number;
    isMuted: boolean;
    onReady?: () => void;
    onError?: (error: string) => void;
    className?: string; // Allow styling from parent
    /** 使用者在播放器裡自己按了靜音或調音量（store 不知道）時回報實際值；有傳才輪詢。回 false 表示 store 沒變但播放器不是設定值（超過總音量且每路已是 100），會把播放器套回目前設定 */
    onAudioDrift?: (actual: AudioState) => boolean;
}

// 讀播放器實際狀態的頻率：讀的是嵌入 API 的快取，不送網路請求
const DRIFT_POLL_MS = 1000;

declare global {
    interface Window {
        Twitch?: any;
        YT?: any;
    }
}

export function StreamIframe({
    streamData,
    volume,
    isMuted,
    onReady,
    onError,
    className,
    onAudioDrift,
}: StreamIframeProps) {
    const registerPlayer = usePlayerStore(s => s.registerPlayer);
    const unregisterPlayer = usePlayerStore(s => s.unregisterPlayer);
    const containerRef = useRef<HTMLDivElement>(null);
    const playerRef = useRef<any>(null); // Hold direct reference to player instance
    // READY / onReady 是非同步回呼，閉包裡的 volume/isMuted 是建立當下的舊值；
    // 使用者在播放器就緒前就按了取消靜音，READY 會拿舊值把它蓋回靜音。一律讀最新值。
    const latestAudioRef = useRef({ volume, isMuted });
    latestAudioRef.current = { volume, isMuted };
    // 上次套用給播放器的值與時間：輪詢讀到的實際值跟它比，才知道是不是使用者在播放器裡改的
    const driftRef = useRef<DriftState>({ applied: { volume, muted: isMuted }, appliedAt: 0, pending: null });
    const readyRef = useRef(false);
    // 上次套用時頁面是否已被使用者互動過：還沒互動時瀏覽器會擋開聲音，那之後讀到的靜音不是使用者按的
    const appliedActivatedRef = useRef(true);
    const onAudioDriftRef = useRef(onAudioDrift);
    onAudioDriftRef.current = onAudioDrift;
    const apply = (player: any, v: number, m: boolean) => {
        applyVolume(player, v, m, streamData.platform);
        driftRef.current = { applied: { volume: v, muted: m }, appliedAt: Date.now(), pending: null };
        appliedActivatedRef.current = navigator.userActivation?.hasBeenActive ?? true;
    };

    // Track initialization state to prevent double creation
    const isInitializingRef = useRef(false);
    const currentStreamIdRef = useRef(streamData.id);

    // Effect to handle player creation and lifecycle
    useEffect(() => {
        // If stream ID changes, we need to reset
        if (currentStreamIdRef.current !== streamData.id) {
            currentStreamIdRef.current = streamData.id;
        }

        // 播放器建立是 async（要先載入 Twitch/YouTube API），cleanup 卻是同步的：
        // 若 await 期間元件已卸載，沒有這個旗標就會把孤兒 player 註冊進 registry，
        // 還會覆蓋同一串流新實例的註冊 → 音量/靜音按鈕操作到已失聯的 player（2026-09）。
        let cancelled = false;
        const isCancelled = () => cancelled;

        const loadPlayer = async () => {
            if (!containerRef.current) return;
            if (isInitializingRef.current) return;

            // 一律建立新的 player，不沿用 registry 裡同一串流的舊實例：player 綁定它自己的 iframe，
            // iframe 不在了 player 就是死的。也不可把別人的 player 放進 playerRef——cleanup 以
            // playerRef 判斷 registry 註冊是不是自己的，指錯人會刪掉並停掉別的實例（2026-09 code review）。
            isInitializingRef.current = true;

            try {
                // Clear container first
                containerRef.current.innerHTML = '';

                // Create a dedicated child element for the player to replace/embed into
                // This isolates the third-party DOM manipulation from React's VDOM
                const playerTarget = document.createElement('div');
                playerTarget.id = `player-target-${streamData.id}`;
                playerTarget.style.width = '100%';
                playerTarget.style.height = '100%';
                containerRef.current.appendChild(playerTarget);

                if (streamData.platform === 'twitch') {
                    // Twitch embeds INSIDE the target
                    await createTwitchPlayer(playerTarget, isCancelled);
                } else if (streamData.platform === 'youtube') {
                    // YouTube REPLACES the target
                    await createYouTubePlayer(playerTarget, isCancelled);
                }
            } catch (err) {
                console.error('[StreamIframe] Error creating player:', err);
                onError?.('Player creation failed');
            } finally {
                isInitializingRef.current = false;
            }
        };

        loadPlayer();

        return () => {
            cancelled = true;

            // 只註銷「自己」的註冊：registry 以 stream id 為 key，同一串流可能已有新實例註冊
            const entry = usePlayerStore.getState().getPlayer(streamData.id);
            if (!entry || entry.player === playerRef.current) {
                unregisterPlayer(streamData.id);
            }
            readyRef.current = false;

            // Cleanup Player Instance
            if (playerRef.current) {
                safeDestroy();
            }
            playerRef.current = null;

            // Manual DOM cleanup of the wrapper's children to be safe, 
            // though React will remove the wrapper itself.
            if (containerRef.current) {
                containerRef.current.innerHTML = '';
            }

            isInitializingRef.current = false;
        };
    }, [streamData.id, streamData.platform, streamData.channelId, streamData.videoId, (streamData as any)._reloadKey]);

    // Fix: Add useEffect for volume and mute updates
    useEffect(() => {
        if (playerRef.current) {
            apply(playerRef.current, volume, isMuted);
        }
    }, [volume, isMuted, streamData.platform]);

    // 播放器內部改了靜音或音量 → 回報給父層寫回 store（媒體控制面板才不會顯示錯的狀態）
    const pollDrift = !!onAudioDrift;
    useEffect(() => {
        if (!pollDrift) return;
        const timer = setInterval(() => {
            const player = playerRef.current;
            if (!player || !readyRef.current || document.visibilityState === 'hidden') return;
            const actual = readAudio(player, streamData.platform);
            if (!actual) return;
            // 兩邊都靜音時音量不比：我們靜音時不設音量，播放器的音量可能是舊值
            const state = driftRef.current;
            const read = actual.muted && state.applied.muted ? { ...actual, volume: state.applied.volume } : actual;
            const { report, next } = detectAudioDrift(state, read, Date.now());
            driftRef.current = next;
            if (!report) return;
            // 套用時頁面還沒被互動過（瀏覽器擋開聲音）：這個靜音不是使用者按的，不寫回；等第一次互動時重新套用（下方 effect）
            if (!isUserDrift(report, state.applied, appliedActivatedRef.current, navigator.userActivation?.hasBeenActive ?? true)) return;
            // store 沒變但播放器超過總音量（每路已是 100）：套回目前設定，也就是壓回總音量
            if (onAudioDriftRef.current?.(report) === false) {
                const { volume: v, isMuted: m } = latestAudioRef.current;
                apply(player, v, m);
            }
        }, DRIFT_POLL_MS);
        return () => clearInterval(timer);
    }, [pollDrift, streamData.platform]);

    // 頁面第一次被使用者點擊或按鍵時重新套用一次：載入時被瀏覽器擋下的開聲音，這時才會成功（不用定時重試）
    useEffect(() => {
        if (!pollDrift || (navigator.userActivation?.hasBeenActive ?? true)) return;
        // 觸控的 pointerdown、Esc 這類事件瀏覽器不算互動：還沒被標成已互動就繼續等（用 pointerup，觸控放開才算）
        const onFirst = () => {
            if (!(navigator.userActivation?.hasBeenActive ?? true)) return;
            remove();
            const player = playerRef.current;
            if (!player || !readyRef.current) return;
            const { volume: v, isMuted: m } = latestAudioRef.current;
            apply(player, v, m);
        };
        const remove = () => {
            window.removeEventListener('pointerup', onFirst, true);
            window.removeEventListener('keydown', onFirst, true);
        };
        window.addEventListener('pointerup', onFirst, true);
        window.addEventListener('keydown', onFirst, true);
        return remove;
    }, [pollDrift]);

    // Fix: Handle Page Visibility (Twitch Background Throttling & Resource Spike)
    useEffect(() => {
        if (streamData.platform !== 'twitch') return;

        let restoreTimeout: NodeJS.Timeout;

        const handleVisibilityChange = () => {
            const player = playerRef.current;
            if (!player || !window.Twitch || !window.Twitch.Player) return;

            if (document.visibilityState === 'hidden') {
                // Background Mode: Downgrade quality to save resources
                // Delayed slightly to avoid flickering on quick alt-tabs
                restoreTimeout = setTimeout(() => {
                    try {
                        // Store current quality if needed? usually 'auto' is best target for restore.
                        // Force low quality. '160p30' is standard low on Twitch.
                        // Check available qualities first? player.getQualities()
                        // Usually it's safe to just set '160p30' or '160p' if available, or just leave it if we want to be safe.
                        // But to fix the "Explosion", we MUST lower bitrate.
                        player.setQuality('160p30');
                    } catch (e) { }
                }, 30000); // Only trigger if backend for > 30s
            } else {
                // Foreground Mode: Restore Quality
                clearTimeout(restoreTimeout);

                // Debounce restoration to let browser UI settle
                setTimeout(() => {
                    try {
                        if (player.isPaused()) {
                            player.play();
                        }
                        // Restore to Auto
                        player.setQuality('auto');
                    } catch (e) {
                        console.warn('[StreamIframe] Failed to restore Twitch quality:', e);
                    }
                }, 1000);
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            clearTimeout(restoreTimeout);
        };
    }, [streamData.platform]);

    // Cleanup helper
    const safeDestroy = () => {
        if (!playerRef.current) return;

        const player = playerRef.current;
        playerRef.current = null; // Detach reference immediately to prevent race conditions

        try {
            if (streamData.platform === 'twitch') {
                // Twitch Player doesn't have a destroy() method
                // We need to manually cleanup: pause, remove listeners, and clear DOM
                try {
                    if (typeof player.pause === 'function') {
                        player.pause();
                    }
                    // Remove all event listeners (Twitch uses addEventListener)
                    if (typeof player.removeEventListener === 'function' && window.Twitch?.Player) {
                        player.removeEventListener(window.Twitch.Player.READY, () => { });
                        player.removeEventListener(window.Twitch.Player.PLAYING, () => { });
                        player.removeEventListener(window.Twitch.Player.ENDED, () => { });
                    }
                } catch (e) {
                    // Ignore cleanup errors
                }
            } else if (streamData.platform === 'youtube' && typeof player.destroy === 'function') {
                // Wrap in setTimeout to push to next tick, avoiding React render-phase collisions (Error #301)
                setTimeout(() => {
                    try { player.destroy(); } catch (e) { }
                }, 0);
            }
        } catch (e) {
            console.warn('[StreamIframe] Error during cleanup:', e);
        }
    };

    const createTwitchPlayer = async (target: HTMLElement, isCancelled: () => boolean) => {
        if (!window.Twitch || !window.Twitch.Player) {
            await apiLoader.loadTwitchPlayerApi();
        }
        if (isCancelled()) return;

        const options = {
            width: '100%',
            height: '100%',
            channel: streamData.channelId,
            parent: getTwitchParents(),
            autoplay: true,
            // 一律先靜音建立：非靜音的自動播放常被瀏覽器擋下，Twitch 會停在「點一下開始播放」。
            // READY 後再依最新設定開聲音（瀏覽器若仍不准開聲音，至少畫面照常播放）
            muted: true,
        };

        // Note: Twitch.Player constructor takes the ID or Element
        const player = new window.Twitch.Player(target, options);
        playerRef.current = player;

        registerPlayer(streamData.id, { type: 'twitch', player });

        player.addEventListener(window.Twitch.Player.READY, () => {
            if (isCancelled()) return;
            const { volume: v, isMuted: m } = latestAudioRef.current;
            apply(player, v, m);
            readyRef.current = true;
            onReady?.();
        });
    };

    const createYouTubePlayer = async (target: HTMLElement, isCancelled: () => boolean) => {
        if (!window.YT || !window.YT.Player) {
            await apiLoader.loadYouTubePlayerApi();
        }
        if (isCancelled()) return;

        // 立即存入 ref：若在 onReady 之前就卸載，safeDestroy 仍拿得到實例可清理，
        // 否則播放器會留在 DOM 外持續播放（洩漏）。onReady 會再以 event.target 覆寫。
        playerRef.current = new window.YT.Player(target, {
            videoId: streamData.videoId,
            width: '100%',
            height: '100%',
            playerVars: {
                autoplay: 1,
                mute: isMuted ? 1 : 0,
                rel: 0,
                modestbranding: 1,
                playsinline: 1,
                enablejsapi: 1,
                origin: window.location.origin
            },
            events: {
                onReady: (event: any) => {
                    if (isCancelled()) {
                        // 已卸載：不註冊，並確保不會在畫面外繼續播放
                        try { event.target.destroy(); } catch { /* 已被 cleanup 銷毀 */ }
                        return;
                    }
                    playerRef.current = event.target;
                    handleYouTubeLiveSeek(event.target);
                    const { volume: v, isMuted: m } = latestAudioRef.current;
                    apply(event.target, v, m);
                    readyRef.current = true;
                    registerPlayer(streamData.id, { type: 'youtube', player: event.target });
                    onReady?.();
                },
                onError: (event: any) => {
                    onError?.(`YouTube Error: ${event.data}`);
                }
            }
        });
    };

    // ... (helper functions) ...

    return (
        <div
            ref={containerRef}
            className={`w-full h-full ${className || ''}`}
        // React manages this div. We only mess with its children.
        />
    );
}

// --- Helper Functions ---

function applyVolume(player: any, vol: number, muted: boolean, platform: string) {
    try {
        if (platform === 'twitch') {
            if (muted) {
                if (typeof player.setMuted === 'function') player.setMuted(true);
            } else {
                if (typeof player.setMuted === 'function') player.setMuted(false);
                if (typeof player.setVolume === 'function') player.setVolume(vol / 100);
            }
        } else if (platform === 'youtube') {
            if (muted) {
                if (typeof player.mute === 'function') player.mute();
            } else {
                if (typeof player.unMute === 'function') player.unMute();
                // YouTube 只收 0～100 整數；有聲音時至少 1，免得低總音量時「沒靜音卻無聲」
                if (typeof player.setVolume === 'function') player.setVolume(vol > 0 ? Math.max(1, Math.round(vol)) : 0);
            }
        }
    } catch (e) {
        // Ignore errors if player not ready
    }
}

/** 讀播放器目前的實際靜音與音量（0–100）；播放器還沒準備好或方法不存在回 null */
function readAudio(player: any, platform: string): AudioState | null {
    try {
        if (platform === 'twitch') {
            if (typeof player.getMuted !== 'function' || typeof player.getVolume !== 'function') return null;
            return { muted: !!player.getMuted(), volume: Math.round(Number(player.getVolume()) * 100) };
        }
        if (platform === 'youtube') {
            if (typeof player.isMuted !== 'function' || typeof player.getVolume !== 'function') return null;
            return { muted: !!player.isMuted(), volume: Math.round(Number(player.getVolume())) };
        }
    } catch { /* 播放器已卸載 */ }
    return null;
}

function getTwitchParents() {
    const hostname = window.location.hostname;
    return hostname === 'localhost' ? ['localhost'] : [hostname];
}

function handleYouTubeLiveSeek(player: any) {
    // Simplified live seek logic
    try {
        const duration = player.getDuration();
        if (duration === Infinity || duration > 86400) {
            player.seekTo(Number.MAX_SAFE_INTEGER, true);
        }
    } catch (e) { }
}

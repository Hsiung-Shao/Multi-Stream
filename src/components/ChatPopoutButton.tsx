import { useCallback } from 'react';
import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from './ui/button';
import { cn } from './ui/utils';
import { getKickChatUrl, getTwitchChatPopoutUrl, getYouTubeChatPopoutUrl } from '../utils/chatUtils';
import type { StreamPlatform } from '../utils/platforms';

interface ChatPopoutButtonProps {
    platform: StreamPlatform;
    channelId: string;
    videoId?: string;
    className?: string;
}

/** 缺少組網址需要的 ID 回 null */
function popoutUrl(platform: StreamPlatform, channelId: string, videoId: string | undefined): string | null {
    switch (platform) {
        case 'twitch': return getTwitchChatPopoutUrl(channelId);
        case 'youtube': return videoId ? getYouTubeChatPopoutUrl(videoId) : null;
        case 'kick': return getKickChatUrl(channelId);
        default: {
            const unknown: never = platform;
            return unknown;
        }
    }
}

function openPopout(url: string) {
    // noopener 防止開啟的第三方頁面透過 window.opener 反向操作本站
    window.open(url, '_blank', 'noopener,noreferrer,width=420,height=640');
}

/**
 * 在新視窗開啟原生聊天室。
 *
 * 內嵌的 iframe 屬第三方情境，瀏覽器封鎖第三方 cookie 時取不到登入態，使用者就無法發言。
 * 這是瀏覽器層的限制，前端無法繞過，因此提供這顆按鈕讓使用者在遇到問題時自行脫困——
 * 新視窗是第一方情境，登入態正常，必定能發言。
 *
 * 刻意不做自動偵測、不自動彈窗：無法可靠判斷 iframe 內是否已登入，誤判會變成騷擾。
 */
export function ChatPopoutButton({ platform, channelId, videoId, className }: ChatPopoutButtonProps) {
    const { t } = useTranslation('common');

    const handleClick = useCallback((e: React.MouseEvent) => {
        e.stopPropagation();

        const url = popoutUrl(platform, channelId, videoId);
        if (!url) return;

        openPopout(url);
    }, [platform, channelId, videoId]);

    // YouTube 沒有 videoId 就無從組出聊天室網址（頻道未開台時會是這種狀態）
    if (platform === 'youtube' && !videoId) return null;

    const label = t(platform === 'kick' ? 'chat.popout_kick' : 'chat.popout');

    return (
        <Button
            variant="ghost"
            size="icon"
            className={cn(
                'h-6 w-6 rounded-full text-white/70 hover:bg-white/20 hover:text-white nodrag',
                className,
            )}
            onClick={handleClick}
            title={label}
            aria-label={label}
        >
            <ExternalLink size={12} />
        </Button>
    );
}

/**
 * Kick 聊天室下方一直看得到的提示，整列可點。
 * Kick 的登入 cookie 不允許跨網站使用，嵌入的聊天室一定不能發言，允許第三方 cookie 也沒用。
 */
export function KickChatHint({ channelId }: { channelId: string }) {
    const { t } = useTranslation('common');
    return (
        <button
            type="button"
            onClick={() => openPopout(getKickChatUrl(channelId))}
            className="nodrag flex min-h-7 w-full shrink-0 items-center justify-center gap-1.5 border-t border-white/10 bg-[#18181b] px-2 py-1 text-xs text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-400"
        >
            {t('chat.kick_popout_hint')}
            <ExternalLink size={12} className="shrink-0" aria-hidden />
        </button>
    );
}

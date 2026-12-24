import { ExternalLink, Volume2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getKickChatUrl } from '../utils/chatUtils';
import { cn } from './ui/utils';
import { openPopout } from './ChatPopoutButton';

/** Kick 做不到的事，一直看得到的一列提示。排在播放器或聊天室外面，不可疊在上面 */
const hintBar = 'flex min-h-7 w-full shrink-0 items-center justify-center gap-1.5 border-t border-white/10 bg-[#18181b] px-2 py-1 text-center text-xs text-white/80';

/**
 * Kick 聊天室下方的提示，整列可點。
 * Kick 的登入 cookie 不允許跨網站使用，嵌入的聊天室一定不能發言，允許第三方 cookie 也沒用。
 */
export function KickChatHint({ channelId }: { channelId: string }) {
    const { t } = useTranslation('common');
    return (
        <button
            type="button"
            onClick={() => openPopout(getKickChatUrl(channelId))}
            className={cn(hintBar, 'nodrag transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-400')}
        >
            {t('chat.kick_popout_hint')}
            <ExternalLink size={12} className="shrink-0" aria-hidden />
        </button>
    );
}

/** Kick 播放器沒有外部控制介面，本站調不了音量。stream＝播放器下方，master＝總音量旁 */
export function KickVolumeHint({ scope }: { scope: 'stream' | 'master' }) {
    const { t } = useTranslation('common');
    return (
        <p data-kick-volume-hint={scope} className={cn(hintBar, 'm-0')}>
            <Volume2 size={12} className="shrink-0" aria-hidden />
            {t(scope === 'stream' ? 'media.kick_volume_hint' : 'media.kick_master_hint')}
        </p>
    );
}

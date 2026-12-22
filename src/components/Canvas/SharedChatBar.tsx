/**
 * 畫布共用聊天室視窗的工具列下方：合併開關＋分頁。
 * 分頁選哪一個就是聊天室 item 的 contentId（見 sharedChatView），只重載聊天室，播放器不受影響。
 */
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useStreamStore } from '../../store/useStreamStore';
import { useUIStore } from '../../store/useUIStore';
import { streamContentIdsByPosition } from '../../utils/canvasItemOps';
import { toggleChatMerge, type SharedChatView } from '../../features/chat/chatMerge';
import { platformStyle } from '../../utils/platforms';
import { cn } from '../ui/utils';

const tabClass = (on: boolean) => cn(
    'flex h-6 max-w-full shrink-0 items-center gap-1.5 rounded-full border px-2 text-[11px] transition-colors',
    on ? 'border-white/25 bg-white/15 text-white' : 'border-transparent text-white/60 hover:bg-white/10 hover:text-white',
);

interface SharedChatBarProps {
    chatItemId: string;
    view: SharedChatView;
}

export const SharedChatBar = memo(function SharedChatBar({ chatItemId, view }: SharedChatBarProps) {
    const { t } = useTranslation('common');
    const merge = useUIStore(s => s.chatMerge);
    const ids = view.tabs.filter((tab): tab is number => tab !== 'merged');
    // 只取分頁需要的欄位，音量／靜音等變動不會讓分頁重繪
    const labels = useStreamStore(useShallow(s => ids.map(id => {
        const st = s.streams.find(x => x.id === id);
        return st ? (st.displayName || st.channelId || st.videoId) : String(id);
    })));
    const platforms = useStreamStore(useShallow(s => ids.map(id => s.streams.find(x => x.id === id)?.platform ?? '')));

    const show = (id: number) => useStreamStore.getState().updateCanvasItem(chatItemId, { contentId: id });
    const showMerged = () => {
        const { canvasItems, streams } = useStreamStore.getState();
        const first = streamContentIdsByPosition(canvasItems).find(id => streams.find(s => s.id === id)?.platform === 'twitch');
        if (first !== undefined) show(first);
    };

    // 只有「合併」一個分頁時不用畫分頁，那一列留給開關的文字
    const onlyMerged = view.tabs.length === 1 && view.tabs[0] === 'merged';

    return (
        <div className="relative z-10 mx-1 mt-1 flex min-h-7 shrink-0 flex-wrap items-center gap-x-1 rounded-md border border-white/10 bg-black/80 px-1 py-px" data-shared-chat-bar>
            {onlyMerged ? (
                <span className="min-w-0 flex-1 truncate px-1 text-[11px] text-white/70">{t('chat.merged_all')}</span>
            ) : (
                // 放不下就換行（橫向捲動沒有捲軸，滑鼠捲不到後面的分頁）；視窗太窄時開關讓到下一行，分頁拿整行寬度
                <div role="group" aria-label={t('canvas.shared_chat_tabs')} className="flex min-w-0 flex-[1_1_9rem] flex-wrap gap-x-1 gap-y-px">
                    {view.tabs.map(tab => {
                        const on = view.selected === tab;
                        if (tab === 'merged') {
                            return (
                                <button key="merged" type="button" aria-pressed={on} onClick={showMerged} className={tabClass(on)}>
                                    <span aria-hidden className="size-1.5 rounded-full bg-purple-300" />
                                    {t('room.chat_merged')}
                                </button>
                            );
                        }
                        const idx = ids.indexOf(tab);
                        return (
                            <button key={tab} type="button" aria-pressed={on} onClick={() => show(tab)} className={tabClass(on)}>
                                <span aria-hidden className="size-1.5 rounded-full" style={{ background: platformStyle(platforms[idx])?.brand ?? '#94a3b8' }} />
                                <span className="max-w-[7rem] truncate" title={labels[idx]}>{labels[idx]}</span>
                            </button>
                        );
                    })}
                </div>
            )}
            {view.canMerge && (
                <button
                    type="button"
                    role="switch"
                    aria-checked={merge}
                    aria-label={t('chat.merge_switch')}
                    title={t('chat.merge_switch')}
                    onClick={() => toggleChatMerge(!merge)}
                    className="ml-auto flex h-6 shrink-0 items-center gap-1.5 rounded px-1 text-[11px] text-white/70 hover:text-white"
                >
                    {/* 有「合併」分頁時，窄視窗省掉開關旁的同一個詞，把寬度留給分頁 */}
                    {!onlyMerged && <span aria-hidden className={cn(view.tabs.includes('merged') && '@max-[18rem]:hidden')}>{t('room.chat_merged')}</span>}
                    <span aria-hidden className={cn('relative inline-block h-3.5 w-6 rounded-full transition-colors', merge ? 'bg-purple-600' : 'bg-white/25')}>
                        <span className={cn('absolute top-0.5 size-2.5 rounded-full bg-white transition-[left]', merge ? 'left-3' : 'left-0.5')} />
                    </span>
                </button>
            )}
        </div>
    );
});

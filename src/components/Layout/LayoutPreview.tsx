import React from 'react';
import { LayoutSlot } from '../../types/canvas';
import { cn } from '../../components/ui/utils';

interface LayoutPreviewProps {
    slots: LayoutSlot[];
    className?: string;
}

/**
 * 版型縮圖（16:9）：直播格紫色底＋序號（依存檔順序，即套用時直播填入的順序），
 * 聊天格是橫線紋；拆成兩個共用聊天室時上緣加平台色線（Twitch 紫／其他紅）。
 * 舊存檔沒有 type 的槽位算直播格（同 applyCustomLayout）。
 */
export const LayoutPreview: React.FC<LayoutPreviewProps> = ({ slots, className }) => {
    const maxH = Math.max(...slots.map(s => s.y + s.h), 24);
    let streamNo = 0;

    return (
        <div aria-hidden="true" className={cn('relative aspect-video w-full overflow-hidden rounded-[10px] border border-border bg-background', className)}>
            {slots.map((slot, i) => {
                const isChat = slot.type === 'chat';
                return (
                    <div
                        key={i}
                        data-preview={isChat ? 'chat' : 'stream'}
                        data-chat-role={isChat ? slot.chatRole : undefined}
                        className="absolute p-0.5"
                        style={{
                            left: `${(slot.x / 24) * 100}%`,
                            top: `${(slot.y / maxH) * 100}%`,
                            width: `${(slot.w / 24) * 100}%`,
                            height: `${(slot.h / maxH) * 100}%`,
                        }}
                    >
                        {isChat ? (
                            <div className="relative size-full overflow-hidden rounded border border-border bg-muted/40">
                                <span className="absolute inset-x-1.5 inset-y-2 bg-[repeating-linear-gradient(180deg,currentColor_0_3px,transparent_3px_12px)] text-foreground opacity-10" />
                                {slot.chatRole && (
                                    <span className={cn('absolute inset-x-0 top-0 h-[3px]', slot.chatRole === 'twitch' ? 'bg-purple-400' : 'bg-red-400')} />
                                )}
                            </div>
                        ) : (
                            <div className="flex size-full items-center justify-center rounded border border-purple-500/40 bg-gradient-to-b from-purple-500/20 to-purple-500/10 text-xs tabular-nums text-purple-700 dark:text-purple-200">
                                {++streamNo}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
};

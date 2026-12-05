import React from 'react';
import { LayoutSlot } from '../../types/canvas';
import { cn } from '../../components/ui/utils';

interface LayoutPreviewProps {
    slots: LayoutSlot[];
    className?: string;
}

/** 版型縮圖（16:9）：串流槽紫色淡底、聊天室槽另一種底色 */
export const LayoutPreview: React.FC<LayoutPreviewProps> = ({ slots, className }) => {
    const maxH = Math.max(...slots.map(s => s.y + s.h), 24);

    return (
        <div aria-hidden="true" className={cn('relative aspect-video w-full overflow-hidden rounded-lg border border-border bg-background', className)}>
            {slots.map((slot, i) => (
                <div
                    key={i}
                    className="absolute p-px"
                    style={{
                        left: `${(slot.x / 24) * 100}%`,
                        top: `${(slot.y / maxH) * 100}%`,
                        width: `${(slot.w / 24) * 100}%`,
                        height: `${(slot.h / maxH) * 100}%`,
                    }}
                >
                    <div className={cn('size-full rounded-[3px] border', slot.type === 'chat' ? 'border-border bg-muted' : 'border-purple-500/45 bg-purple-500/25')} />
                </div>
            ))}
        </div>
    );
};

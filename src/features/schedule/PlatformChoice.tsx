// 平台未定場次的兩個共用元件：灰色「平台未定」標籤、讓觀眾選 YouTube／Twitch 的選單。
// 哪些平台可選由 streamLinks.platformOptions 決定，這裡只負責呈現。

import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '../../components/ui/dropdown-menu';
import { cn } from '../../components/ui/utils';
import type { SchedulePlatform } from './types';

export function PlatformTbdTag({ className }: { className?: string }) {
    const { t } = useTranslation('schedule');
    return (
        <span className={cn('inline-block shrink-0 rounded border border-border bg-muted px-1.5 align-middle text-[11px] font-medium leading-[18px] text-muted-foreground', className)}>
            {t('card.platformTbd')}
        </span>
    );
}

interface PlatformMenuProps {
    options: SchedulePlatform[];
    /** 選了之後做事（加入畫布、勾選） */
    onChoose?: (platform: SchedulePlatform) => void;
    /** 給了就讓選項本身是開新分頁的連結（原生連結不會被彈出視窗阻擋） */
    hrefFor?: (platform: SchedulePlatform) => string | null;
    align?: 'start' | 'end';
    /** 觸發按鈕（需能接 ref 與事件） */
    children: ReactElement;
}

export function PlatformMenu({ options, onChoose, hrefFor, align = 'start', children }: PlatformMenuProps) {
    const { t } = useTranslation('schedule');
    const [open, setOpen] = useState(false);
    return (
        <DropdownMenu open={open} onOpenChange={setOpen}>
            {/* Radix 預設在 pointerdown 就開：整列都是觸發區時，手機一滑動就會跳選單。改成放開點擊才開 */}
            <DropdownMenuTrigger
                asChild
                onPointerDown={(e) => e.preventDefault()}
                onClick={(e) => {
                    e.stopPropagation();
                    setOpen((v) => !v);
                }}
            >
                {children}
            </DropdownMenuTrigger>
            <DropdownMenuContent align={align} className="min-w-[10rem]">
                <DropdownMenuLabel className="text-xs text-muted-foreground">{t('card.choosePlatform')}</DropdownMenuLabel>
                {options.map((p) => {
                    const label = (
                        <>
                            <span className={cn('size-2 rounded-full', p === 'youtube' ? 'bg-[#ff3b3b]' : 'bg-[#a970ff]')} aria-hidden="true" />
                            {t(p === 'youtube' ? 'platform.youtube' : 'platform.twitch')}
                        </>
                    );
                    const href = hrefFor?.(p);
                    return href ? (
                        <DropdownMenuItem key={p} asChild className="min-h-10">
                            <a href={href} target="_blank" rel="noopener noreferrer">{label}</a>
                        </DropdownMenuItem>
                    ) : (
                        <DropdownMenuItem key={p} className="min-h-10" onSelect={() => onChoose?.(p)}>
                            {label}
                        </DropdownMenuItem>
                    );
                })}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

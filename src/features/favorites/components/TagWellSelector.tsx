// 單一「tag well」combobox：已選標籤以可移除的小籤顯示在框內，點開浮層搜尋／勾選。
// 浮層用 Radix Popover（portal），不會被彈窗的捲動區裁掉；Esc 只關浮層。

import { useRef, useState } from 'react';
import { ChevronDown, Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '../../../components/ui/popover';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { Input } from '../../../components/ui/input';
import { appMenuClass, appMenuItemClass } from '../../../components/ui/app-dialog';
import { cn } from '../../../components/ui/utils';
import type { Tag } from '../types';

interface TagWellSelectorProps {
    allTags: Tag[];
    selectedTagIds: string[];
    onChange: (ids: string[]) => void;
}

export function TagWellSelector({ allTags, selectedTagIds, onChange }: TagWellSelectorProps) {
    const { t } = useTranslation(['favorites', 'tags', 'common']);

    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const wellRef = useRef<HTMLDivElement>(null);

    const handleOpenChange = (next: boolean) => {
        setOpen(next);
        if (!next) setQuery('');
    };

    const toggle = (id: string) => {
        onChange(selectedTagIds.includes(id)
            ? selectedTagIds.filter(x => x !== id)
            : [...selectedTagIds, id]);
    };

    const selected = new Set(selectedTagIds);
    const selectedTags = allTags.filter(tag => selected.has(tag.id));
    const q = query.trim().toLowerCase();
    const filtered = allTags.filter(tag => !q || tag.name.toLowerCase().includes(q));
    const showSearch = allTags.length > 6;

    return (
        // modal：浮層在彈窗外（portal），要有自己的捲動鎖範圍，滾輪才捲得動
        <Popover open={open} onOpenChange={handleOpenChange} modal>
            <PopoverAnchor asChild>
                {/* modal 浮層會擋掉外面的點擊；框內的 × 要能一下就移除，所以框本身保持可點、點它不關浮層 */}
                <div ref={wellRef} className={cn('flex min-h-10 flex-wrap items-center gap-1.5 rounded-md border bg-background p-1 transition-colors', open ? 'pointer-events-auto border-primary' : 'border-border')}>
                    {selectedTags.map(tag => (
                        <span
                            key={tag.id}
                            className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border pl-2 pr-0.5 text-[13px] text-foreground"
                            style={{ backgroundColor: `${tag.color}1f`, borderColor: `${tag.color}66` }}
                        >
                            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
                            <span className="min-w-0 truncate">{tag.name}</span>
                            <button
                                type="button"
                                onClick={() => toggle(tag.id)}
                                aria-label={`${t('common:common.remove')} ${tag.name}`}
                                title={t('common:common.remove')}
                                className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                            >
                                <X className="size-3" />
                            </button>
                        </span>
                    ))}
                    <PopoverTrigger asChild>
                        <button
                            type="button"
                            aria-label={t('favorites:tagWellPlaceholder')}
                            className="flex h-7 min-w-10 flex-1 items-center gap-2 rounded px-2 text-left text-[13px] text-muted-foreground"
                        >
                            <span className="min-w-0 flex-1 truncate">{selectedTags.length === 0 && t('favorites:tagWellPlaceholder')}</span>
                            <ChevronDown aria-hidden="true" className={cn('size-4 shrink-0 transition-transform', open && 'rotate-180')} />
                        </button>
                    </PopoverTrigger>
                </div>
            </PopoverAnchor>

            <PopoverContent
                side="top"
                align="start"
                className={cn(appMenuClass, 'w-[var(--radix-popover-trigger-width)]')}
                onPointerDownOutside={(e: Event) => { if (wellRef.current?.contains(e.target as Node)) e.preventDefault(); }}
            >
                {showSearch && (
                    <Input
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        aria-label={t('tags:searchTags')}
                        placeholder={t('tags:searchTags')}
                        className="mb-1 h-8 border-border bg-background text-[13px]"
                    />
                )}
                <ScrollArea className="[&>[data-radix-scroll-area-viewport]]:max-h-56 [&>[data-radix-scroll-area-viewport]>div]:!block">
                    {filtered.length === 0 && (
                        <p className="px-2 py-4 text-center text-xs text-muted-foreground">
                            {allTags.length === 0 ? t('tags:noTags') : t('tags:noTagsFound')}
                        </p>
                    )}
                    {filtered.map(tag => {
                        const active = selected.has(tag.id);
                        return (
                            <button
                                key={tag.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => toggle(tag.id)}
                                className={cn(appMenuItemClass, 'flex w-full items-center text-left text-foreground hover:bg-muted', active && 'bg-purple-500/15')}
                            >
                                <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
                                <span className="min-w-0 flex-1 truncate">{tag.name}</span>
                                {active && <Check aria-hidden="true" className="size-4 shrink-0 text-primary-text" />}
                            </button>
                        );
                    })}
                </ScrollArea>
            </PopoverContent>
        </Popover>
    );
}

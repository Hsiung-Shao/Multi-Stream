import { useState, type ReactNode } from 'react';
import { Star, Folder, Settings, LayoutGrid, ChevronDown, ChevronRight, Plus, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../../../components/ui/collapsible';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { Button } from '../../../components/ui/button';
import { cn } from '../../../components/ui/utils';
import { ExitLagCard } from './ExitLagCard';
import type { FavoriteCategory as Category, Tag } from '../types';

/** 收藏模式下主區顯示的畫面 */
export type FavoritesView = 'list' | 'categories' | 'tags' | 'layouts';

interface FavoritesSidebarProps {
    categories: Category[];
    tags: Tag[];
    favoritesCount: number;
    activeFilter: string; // 'all' | 'live' | categoryId | 'tag:tagId'
    view: FavoritesView;
    onFilterChange: (filter: string) => void;
    onView: (view: FavoritesView) => void;
    onOpenSettings: () => void;
    className?: string;
}

function SideRow({ icon, label, tail, current, lead, muted, onClick }: {
    icon: ReactNode;
    label: string;
    tail?: ReactNode;
    current?: boolean;
    /** 主要篩選列（全部收藏、正在直播）：較高、圖示有底框 */
    lead?: boolean;
    muted?: boolean;
    onClick: () => void;
}) {
    return (
        <button
            type="button"
            aria-current={current ? 'true' : undefined}
            onClick={onClick}
            className={cn(
                'flex w-full shrink-0 items-center gap-2 rounded-[10px] px-2 text-left text-sm transition-colors',
                lead ? 'min-h-11' : 'min-h-9',
                muted ? 'text-muted-foreground' : 'text-foreground',
                current ? 'bg-purple-500/15 ring-1 ring-inset ring-purple-500/35' : 'hover:bg-muted hover:text-foreground',
            )}
        >
            <span
                aria-hidden="true"
                className={cn(
                    'flex size-7 shrink-0 items-center justify-center rounded-lg',
                    lead && current ? 'bg-primary text-white' : lead ? 'bg-muted text-muted-foreground' : 'text-muted-foreground',
                )}
            >
                {icon}
            </span>
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {tail}
        </button>
    );
}

export function FavoritesSidebar({
    categories,
    tags,
    favoritesCount,
    activeFilter,
    view,
    onFilterChange,
    onView,
    onOpenSettings,
    className,
}: FavoritesSidebarProps) {
    const { t } = useTranslation(['favorites', 'common', 'tags']);
    const [isTagsOpen, setIsTagsOpen] = useState(true);

    const isFilter = (filter: string) => view === 'list' && activeFilter === filter;
    const pick = (filter: string) => { onView('list'); onFilterChange(filter); };

    return (
        <div className={cn('flex h-full w-full shrink-0 flex-col border-border bg-background md:w-64 md:border-r', className)}>
            <div className="flex h-14 shrink-0 items-center gap-2 px-5">
                <span aria-hidden="true" className="flex size-7 items-center justify-center text-primary-text">
                    <Star className="size-4 fill-current" />
                </span>
                <h2 className="text-base font-semibold text-foreground">{t('favoritesManager')}</h2>
            </div>

            {/* [&>div>div]:!block：Radix viewport 預設 display:table 會讓長名稱撐寬、truncate 失效 */}
            <ScrollArea className="min-h-0 flex-1 [&>div>div]:!block">
                <div className="px-3 pb-3">
                    <div role="group" aria-label={t('sidebarFilter')} className="flex flex-col gap-0.5">
                        <SideRow
                            lead
                            icon={<Star className="size-4" />}
                            label={t('allFavorites')}
                            tail={<span className="pr-1 text-[13px] tabular-nums text-muted-foreground">{favoritesCount}</span>}
                            current={isFilter('all')}
                            onClick={() => pick('all')}
                        />
                        <SideRow
                            lead
                            icon={<span className="size-2 rounded-full bg-red-500" />}
                            label={t('sidebarLiveNow')}
                            current={isFilter('live')}
                            onClick={() => pick('live')}
                        />
                    </div>

                    <div className="mt-4 flex flex-col gap-0.5 border-t border-border pt-4">
                        <h3 className="mb-1 px-2 text-xs font-medium text-muted-foreground">{t('sidebarCategoryGroup')}</h3>
                        {categories.length > 0 ? (
                            <>
                                {categories.map(cat => (
                                    <SideRow
                                        key={cat.id}
                                        icon={<Folder className="size-4" />}
                                        label={cat.name}
                                        current={isFilter(cat.id)}
                                        onClick={() => pick(cat.id)}
                                    />
                                ))}
                                <SideRow
                                    muted
                                    icon={<SlidersHorizontal className="size-4" />}
                                    label={t('manageCategories')}
                                    current={view === 'categories'}
                                    onClick={() => onView('categories')}
                                />
                            </>
                        ) : (
                            <div className="flex flex-col items-center gap-2 rounded-[10px] border border-dashed border-border p-3">
                                <span className="text-xs text-muted-foreground">{t('noCategories')}</span>
                                <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => onView('categories')}>
                                    <Plus className="size-4" />
                                    {t('addCategory')}
                                </Button>
                            </div>
                        )}
                    </div>

                    <Collapsible open={isTagsOpen} onOpenChange={setIsTagsOpen} className="mt-4 flex flex-col border-t border-border pt-4">
                        <CollapsibleTrigger className="mb-1 flex h-6 items-center gap-1 self-start rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
                            {t('tags:tags')}
                            {isTagsOpen ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                            {tags.length === 0 && <p className="px-2 pb-2 text-xs text-muted-foreground">{t('tags:noTagsFound')}</p>}
                            <div className="flex flex-wrap gap-2 px-2 py-0.5">
                                {tags.map(tag => {
                                    const on = isFilter(`tag:${tag.id}`);
                                    return (
                                        <button
                                            key={tag.id}
                                            type="button"
                                            title={tag.name}
                                            aria-pressed={on}
                                            onClick={() => pick(`tag:${tag.id}`)}
                                            className={cn(
                                                'inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border px-2.5 text-[13px] text-foreground transition-colors',
                                                on ? 'border-primary bg-purple-500/20' : 'border-border bg-card hover:bg-muted',
                                            )}
                                        >
                                            <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
                                            <span className="min-w-0 truncate">{tag.name}</span>
                                        </button>
                                    );
                                })}
                                <button
                                    type="button"
                                    aria-pressed={view === 'tags'}
                                    onClick={() => onView('tags')}
                                    className={cn(
                                        'inline-flex h-7 items-center gap-1.5 rounded-md border border-dashed px-2.5 text-[13px] transition-colors hover:bg-muted hover:text-foreground',
                                        view === 'tags' ? 'border-primary bg-purple-500/20 text-foreground' : 'border-border text-muted-foreground',
                                    )}
                                >
                                    <Plus className="size-3.5" />
                                    {t('tags:addTag')}
                                </button>
                            </div>
                        </CollapsibleContent>
                    </Collapsible>
                </div>
            </ScrollArea>

            <div className="flex shrink-0 flex-col gap-1 border-t border-border p-3">
                <SideRow
                    icon={<LayoutGrid className="size-4" />}
                    label={t('common:common.manage_layouts')}
                    current={view === 'layouts'}
                    onClick={() => onView('layouts')}
                />
                <SideRow icon={<Settings className="size-4" />} label={t('settings')} onClick={onOpenSettings} />
                <div className="mt-1.5">
                    <ExitLagCard />
                </div>
            </div>
        </div>
    );
}

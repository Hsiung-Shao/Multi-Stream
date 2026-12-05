import { Play, Pencil, Trash2, Twitch, Youtube } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../components/ui/utils';
import { rowDeleteClass } from './listStyles';
import type { FavoriteStream, Tag, FavoriteCategory as Category } from '../types';

/** 表格列最多直接顯示幾個標籤，其餘收成「+N」 */
const VISIBLE_TAGS = 2;

interface FavoriteListItemProps {
    favorite: FavoriteStream;
    categories: Category[];
    tags: Tag[];
    isSelected: boolean;
    onSelect: (id: string, checked: boolean) => void;
    onStartEdit: (favorite: FavoriteStream) => void;
    onDelete: (id: string) => void;
    /** 載入到播放器。不傳則不渲染 Play 按鈕(帳號頁純管理用) */
    onLoad?: (id: string) => void;
    /** 顯示「直播中/離線」圓點。預設 true,帳號頁傳 false */
    showLiveIndicator?: boolean;
}

/** 收藏表格的一列。欄位斷點（@md／@2xl）跟著 FavoritesToolbar 的表頭 */
export function FavoriteListItem({
    favorite,
    categories,
    tags,
    isSelected,
    onSelect,
    onStartEdit,
    onDelete,
    onLoad,
    showLiveIndicator = true,
}: FavoriteListItemProps) {
    const { t } = useTranslation(['favorites', 'common']);
    const categoryName = categories.find(c => c.id === favorite.categoryId)?.name || t('uncategorized');
    // 收藏的所有標籤(含平台 tag Twitch/YouTube,使用者要求平台 tag 也要看得到)
    const itemTags = tags.filter(tag => favorite.tagIds?.includes(tag.id));
    const restTags = itemTags.slice(VISIBLE_TAGS);
    const isYouTube = favorite.platform === 'youtube';

    return (
        <div
            data-selected={isSelected || undefined}
            className={cn(
                'flex min-h-12 items-center gap-2 border-b border-border px-2 py-1 transition-colors last:border-b-0',
                isSelected ? 'bg-purple-500/10' : 'hover:bg-muted/50',
            )}
        >
            <Checkbox
                aria-label={t('selectItem', { name: favorite.name })}
                checked={isSelected}
                onCheckedChange={(checked: boolean | 'indeterminate') => onSelect(favorite.id, !!checked)}
            />

            {/* 直播中紅點、離線空心點；狀態未知時留空位，名稱才會對齊 */}
            {showLiveIndicator && (
                <span className="flex w-4 shrink-0 justify-center">
                    {favorite.isLive === true && <span role="img" aria-label={t('live')} title={t('live')} className="size-2 rounded-full bg-red-500 ring-[3px] ring-red-500/20" />}
                    {favorite.isLive === false && <span role="img" aria-label={t('offline')} title={t('offline')} className="size-2 rounded-full border-[1.5px] border-slate-500" />}
                </span>
            )}

            <span
                role="img"
                aria-label={isYouTube ? 'YouTube' : 'Twitch'}
                className={cn(
                    // 窄寬把位置讓給名稱（平台標籤仍看得到平台）
                    'hidden w-5 shrink-0 justify-center @md:flex',
                    isYouTube ? 'text-red-600 dark:text-[#ff6b6b]' : 'text-purple-600 dark:text-[#b58bff]',
                )}
            >
                {isYouTube ? <Youtube className="size-4" /> : <Twitch className="size-4" />}
            </span>

            {/* 窄：名稱下方一行放分類與標籤；寬：各自成欄 */}
            <div className="flex min-w-0 flex-1 flex-col @2xl:flex-row @2xl:items-center @2xl:gap-2">
                <span title={favorite.name} className="truncate text-sm font-medium text-foreground @2xl:flex-1">{favorite.name}</span>
                <div className="flex min-w-0 gap-2 text-xs text-muted-foreground @2xl:contents">
                    <span title={categoryName} className="max-w-24 shrink-0 truncate @2xl:w-24">{categoryName}</span>
                    <span
                        title={itemTags.map(tag => tag.name).join(', ') || undefined}
                        className="relative flex min-w-0 flex-1 items-center gap-2 overflow-hidden @2xl:w-39 @2xl:flex-none"
                    >
                        {itemTags.slice(0, VISIBLE_TAGS).map((tag, index) => (
                            // 窄寬只放得下一個標籤名稱，第二個併進「+N」（否則兩個都被擠成只剩色點）
                            <span key={tag.id} className={cn('min-w-0 max-w-18 items-center gap-1', index === 0 ? 'inline-flex' : 'sr-only left-0 top-0 @md:not-sr-only @md:inline-flex')}>
                                <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
                                <span className="truncate">{tag.name}</span>
                            </span>
                        ))}
                        {itemTags.length > 1 && (
                            <span aria-hidden="true" className="shrink-0 tabular-nums @md:hidden">+{itemTags.length - 1}</span>
                        )}
                        {restTags.length > 0 && (
                            <>
                                <span aria-hidden="true" className="hidden shrink-0 tabular-nums @md:inline">+{restTags.length}</span>
                                <span className="sr-only left-0 top-0">{restTags.map(tag => tag.name).join(', ')}</span>
                            </>
                        )}
                    </span>
                </div>
            </div>

            <div className={cn('flex shrink-0 justify-end gap-1', onLoad ? '@md:w-26' : '')}>
                {onLoad && (
                    <Button size="icon" variant="ghost" onClick={() => onLoad(favorite.id)} title={t('addToCanvas')} className="size-8 text-primary-text hover:bg-purple-500/10 hover:text-primary-text">
                        <Play className="size-4" />
                    </Button>
                )}
                <Button size="icon" variant="ghost" onClick={() => onStartEdit(favorite)} title={t('common:common.edit')} className="size-8 text-muted-foreground">
                    <Pencil className="size-4" />
                </Button>
                <Button size="icon" variant="ghost" onClick={() => onDelete(favorite.id)} title={t('common:common.delete')} className={rowDeleteClass}>
                    <Trash2 className="size-4" />
                </Button>
            </div>
        </div>
    );
}

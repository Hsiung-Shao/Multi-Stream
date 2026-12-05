import { Play, Edit2, Trash2, Youtube } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Checkbox } from '../../../components/ui/checkbox';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../components/ui/utils';
import type { FavoriteStream, Tag, FavoriteCategory as Category } from '../types';

/** Twitch 品牌實心 icon(對齊設計 FMRow 的 BrandTwitch,非 lucide 線框版) */
function BrandTwitch({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
            <path d="M2.149 0L.523 4.119v15.36h5.731V22h3.224l2.539-2.521h4.064L23.477 13.165V0H2.149zM21.176 12.067l-3.825 3.802h-3.825l-2.539 2.522v-2.522h-4.359V2.057h14.548v10.01z M19.149 5.529h-2.244v6.539h2.244V5.529z M13.298 5.529h-2.244v6.539h2.244V5.529z" />
        </svg>
    );
}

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
    /** 顯示「直播中/離線」綠/灰圓點。預設 true,帳號頁傳 false */
    showLiveIndicator?: boolean;
}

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
    const category = categories.find(c => c.id === favorite.categoryId);
    // 顯示收藏的所有標籤(含平台 tag Twitch/YouTube,使用者要求平台 tag 也要看得到)
    const itemTags = tags.filter(tag => favorite.tagIds?.includes(tag.id));
    const isYouTube = favorite.platform === 'youtube';

    return (
        <div className="flex min-h-[60px] items-center gap-2.5 rounded-xl border border-border bg-card py-2 pl-3 pr-2 transition-colors hover:border-purple-500/45">
            <Checkbox
                aria-label={t('selectItem', { name: favorite.name })}
                checked={isSelected}
                onCheckedChange={(checked: boolean | 'indeterminate') => onSelect(favorite.id, !!checked)}
            />

            <span
                role="img"
                aria-label={isYouTube ? 'YouTube' : 'Twitch'}
                className={cn(
                    // 手機寬度讓給名稱（平台標籤仍看得到平台）
                    'hidden size-7 shrink-0 items-center justify-center rounded-lg sm:flex',
                    isYouTube ? 'bg-red-500/15 text-red-400' : 'bg-[#9146ff]/15 text-[#b58bff]',
                )}
            >
                {isYouTube ? <Youtube className="size-3.5" /> : <BrandTwitch className="size-3.5" />}
            </span>

            {/* 狀態未知時留空位，名稱才會對齊 */}
            {showLiveIndicator && (
                <span className="flex w-2 shrink-0">
                    {favorite.isLive === true && <span role="img" aria-label={t('live')} title={t('live')} className="size-2 rounded-full bg-emerald-500" />}
                    {favorite.isLive === false && <span role="img" aria-label={t('offline')} title={t('offline')} className="size-2 rounded-full bg-gray-500" />}
                </span>
            )}

            <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span title={favorite.name} className="truncate text-sm font-medium text-foreground">{favorite.name}</span>
                <span className="flex flex-wrap gap-1">
                    <span className="inline-flex h-5 items-center rounded bg-muted px-1.5 text-[11px] text-muted-foreground">
                        {category?.name || t('uncategorized')}
                    </span>
                    {itemTags.map(tag => (
                        <span
                            key={tag.id}
                            className="inline-flex h-5 items-center gap-1 rounded border px-1.5 text-[11px]"
                            style={{ backgroundColor: `${tag.color}1a`, color: tag.color, borderColor: `${tag.color}33` }}
                        >
                            <span className="size-1.5 rounded-full" style={{ backgroundColor: tag.color }} />
                            {tag.name}
                        </span>
                    ))}
                </span>
            </div>

            <div className="flex shrink-0 gap-1">
                <Button size="icon" variant="ghost" onClick={() => onStartEdit(favorite)} title={t('common:common.edit')} className="size-8 text-muted-foreground">
                    <Edit2 className="size-4" />
                </Button>
                {onLoad && (
                    <Button size="icon" variant="ghost" onClick={() => onLoad(favorite.id)} title={t('addToCanvas')} className="size-8 text-primary-text hover:bg-purple-500/10 hover:text-primary-text">
                        <Play className="size-4" />
                    </Button>
                )}
                <Button size="icon" variant="ghost" onClick={() => onDelete(favorite.id)} title={t('common:common.delete')} className="size-8 text-red-400 hover:bg-red-500/10 hover:text-red-400">
                    <Trash2 className="size-4" />
                </Button>
            </div>
        </div>
    );
}

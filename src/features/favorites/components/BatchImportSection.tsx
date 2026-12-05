import { useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { Textarea } from '../../../components/ui/textarea';
import { Button } from '../../../components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import { Loader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { favoritesService } from '../FavoritesService';
import { twitchService } from '../../twitch/TwitchService';
import { tagsService } from '../TagsService';
import { logEvent } from '../../../utils/analytics';
import type { FavoriteCategory as Category } from '../types';

interface BatchImportSectionProps {
    categories: Category[];
    onSuccess: () => void;
}

interface BatchImportFormValues {
    urls: string;
    categoryId: string;
}

/** 匯入收藏的「貼上網址」來源 */
export function BatchImportSection({ categories, onSuccess }: BatchImportSectionProps) {
    const { t } = useTranslation(['favorites', 'common']);
    const [isImporting, setIsImporting] = useState(false);
    const [progress, setProgress] = useState({ current: 0, total: 0 });

    const { register, handleSubmit, control, reset } = useForm<BatchImportFormValues>({
        defaultValues: {
            urls: '',
            categoryId: 'uncategorized'
        }
    });

    const onSubmit = async (data: BatchImportFormValues) => {
        setIsImporting(true);
        const urlList = data.urls
            .split(/[,\n\r]+/)
            .map(url => url.trim())
            .filter(url => url.length > 0);

        if (urlList.length === 0) {
            setIsImporting(false);
            return;
        }

        setProgress({ current: 0, total: urlList.length });
        const categoryId = data.categoryId === 'uncategorized' ? null : data.categoryId;
        let successCount = 0;

        // 先批次解析所有 Twitch 頻道的官方顯示名(整批一次 /users,避免逐筆觸發前端 rate limit)。
        // YouTube 不在此預解析,逐筆交由 addFavorite 走零 quota 路徑。
        const twitchLogins = urlList
            .map(u => u.match(/twitch\.tv\/([^/?]+)/i)?.[1]?.toLowerCase())
            .filter((v): v is string => !!v);
        let twitchNames: Record<string, string> = {};
        if (twitchLogins.length > 0) {
            try {
                twitchNames = await twitchService.getDisplayNames(twitchLogins);
            } catch { /* 取不到就讓 addFavorite 退回 handle */ }
        }

        for (let i = 0; i < urlList.length; i++) {
            const url = urlList[i];
            try {
                const login = url.match(/twitch\.tv\/([^/?]+)/i)?.[1]?.toLowerCase();
                // Twitch → 官方顯示名;非 Twitch / 取不到 → undefined,由 addFavorite 解析官方名
                const name = login ? twitchNames[login] : undefined;
                const result = await favoritesService.addFavorite(url, name, categoryId);
                if (result.success) successCount++;
            } catch (e) {
                // Silently fails for individual URLs
            }
            setProgress(p => ({ ...p, current: i + 1 }));
        }

        setIsImporting(false);
        reset();
        tagsService.initializeDefaults();
        logEvent('Favorites', 'batch_import', 'text_input', successCount);
        onSuccess();
    };

    return (
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
            <Textarea
                {...register('urls', { required: true })}
                aria-label={t('favorites:batchImportTitle')}
                placeholder={t('favorites:batchImportPlaceholder')}
                className="min-h-36 resize-none border-border bg-background text-sm"
                disabled={isImporting}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Controller
                    name="categoryId"
                    control={control}
                    render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange} disabled={isImporting}>
                            <SelectTrigger className="w-48 border-border bg-background" aria-label={t('favorites:category')}>
                                <SelectValue placeholder={t('favorites:category')} />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="uncategorized">{t('favorites:uncategorized')}</SelectItem>
                                {categories.map(cat => (
                                    <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    )}
                />
                <Button type="submit" size="sm" disabled={isImporting} className="min-w-28">
                    {isImporting ? (
                        <>
                            <Loader2 className="size-4 animate-spin" />
                            <span className="tabular-nums">{progress.current} / {progress.total}</span>
                        </>
                    ) : (
                        t('favorites:startImport')
                    )}
                </Button>
            </div>
            {isImporting && <p role="status" className="text-xs text-muted-foreground">{t('favorites:batchImportProcessing')}</p>}
        </form>
    );
}

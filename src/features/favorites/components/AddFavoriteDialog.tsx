import { useForm, Controller } from 'react-hook-form';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { TagWellSelector } from './TagWellSelector';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { useTranslation } from 'react-i18next';
import { useEffect, useState, useRef } from 'react';
import { Clipboard, Link2, Twitch, Youtube, Folder, Trash2, X } from 'lucide-react';
import { Switch } from '../../../components/ui/switch';
import { cn } from '../../../components/ui/utils';
import type { FavoriteStream, FavoriteCategory as Category, Tag } from '../types';
import { DEFAULT_TAG_TWITCH_ID, DEFAULT_TAG_YOUTUBE_ID } from '../constants';
import { buildFavoriteUrl, detectFavoritePlatform, type FavoriteInputPlatform } from '../favoriteInput';

interface AddFavoriteDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSubmit: (data: AddFavoriteFormValues) => void;
    categories: Category[];
    allTags: Tag[];
    initialData?: FavoriteStream | null;
    /** 編輯模式的刪除處理(確認與關閉對話框由呼叫端負責)。不傳則不顯示刪除鈕 */
    onDelete?: () => void;
    /** 是否顯示「新增後立即載入畫面」開關(僅在有畫布可載入的情境,如 canvas 的 FM) */
    showAutoLoad?: boolean;
}

export interface AddFavoriteFormValues {
    url: string;
    name: string;
    categoryId: string;
    tagIds: string[];
    /** 新增後是否立即把此頻道載入到畫布(僅 add 模式 + showAutoLoad 情境有效) */
    autoLoad?: boolean;
}

// ---- Platform detection -----------------------------------------------------
// 驅動 input icon 顏色、預覽卡、何時顯示平台選擇器;只輸入名稱時送出前由 buildFavoriteUrl
// 依選擇的平台補成完整網址(否則 addFavorite 判不出平台,會存成 'other')。
type AfPlatform = FavoriteInputPlatform;

const LABEL = 'text-[13px] font-medium text-foreground';
const FIELD = 'flex flex-col gap-1.5';

export function AddFavoriteDialog({
    open,
    onOpenChange,
    onSubmit,
    categories,
    allTags,
    initialData,
    onDelete,
    showAutoLoad = false,
}: AddFavoriteDialogProps) {
    const { t } = useTranslation(['favorites', 'common', 'tags']);
    const isEdit = !!initialData;

    const { register, handleSubmit, control, reset, setValue, getValues, watch } = useForm<AddFavoriteFormValues>({
        defaultValues: {
            url: '',
            name: '',
            categoryId: 'uncategorized',
            tagIds: []
        }
    });

    const url = watch('url');

    // 只輸入名稱時使用者選的平台(送出時用來組完整網址)
    const [manualPlatform, setManualPlatform] = useState<AfPlatform | null>(null);
    // autoLoad 預設 off;開啟時新增成功後由 onSubmit 端(canvas FM)以 favoritesLoader 載入該頻道
    const [autoLoad, setAutoLoad] = useState(false);
    // 記住「上次依平台自動加入的平台 tag」,避免使用者手動移除後又被加回(只在 add 模式作用)
    const appliedPlatformTagRef = useRef<string | null>(null);

    useEffect(() => {
        if (initialData) {
            reset({
                url: initialData.url,
                name: initialData.name,
                categoryId: initialData.categoryId || 'uncategorized',
                tagIds: initialData.tagIds || []
            });
        } else {
            reset({
                url: '',
                name: '',
                categoryId: 'uncategorized',
                tagIds: []
            });
        }
        setManualPlatform(null);
        setAutoLoad(false);
        appliedPlatformTagRef.current = null;
    }, [initialData, reset, open]);

    // ---- presentational derived values ----
    const det = detectFavoritePlatform(url || '');
    const platform: AfPlatform | null = isEdit
        ? ((initialData?.platform === 'twitch' || initialData?.platform === 'youtube') ? initialData.platform : null)
        : (det.platform || manualPlatform);
    const showPlatformPicker = !isEdit && !!det.handle && !det.platform;
    // 只輸入名稱時必須先選平台才能送出
    const blockSubmitForPlatform = showPlatformPicker && !manualPlatform;

    // add 模式:依偵測到的平台自動預選平台 tag(Twitch/YouTube),讓平台 tag 在 tag well 內預先選好
    // (使用者反映「新增時沒自動帶平台標籤」)。平台切換時移除舊的、加入新的;
    // 使用者手動移除後(平台未變)不再強加(用 appliedPlatformTagRef 記錄上次自動套用的平台 tag)。
    useEffect(() => {
        if (isEdit) return;
        const platformTagId = platform === 'twitch' ? DEFAULT_TAG_TWITCH_ID
            : platform === 'youtube' ? DEFAULT_TAG_YOUTUBE_ID
                : null;
        const prev = appliedPlatformTagRef.current;
        if (platformTagId === prev) return;
        const current = getValues('tagIds') || [];
        let next = prev ? current.filter(id => id !== prev) : [...current];
        if (platformTagId && !next.includes(platformTagId)) next = [...next, platformTagId];
        appliedPlatformTagRef.current = platformTagId;
        if (next.length !== current.length || next.some((id, i) => id !== current[i])) {
            setValue('tagIds', next, { shouldDirty: true });
        }
    }, [platform, isEdit, getValues, setValue]);

    const pasteFromClipboard = async () => {
        try {
            const text = await navigator.clipboard.readText();
            if (text) setValue('url', text.trim(), { shouldDirty: true });
        } catch {
            // 剪貼簿不可用時忽略(權限/環境)
        }
    };

    const optional = <span className="ml-2 text-xs font-normal text-muted-foreground">{t('favorites:optional')}</span>;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                showCloseButton={false}
                className="flex max-h-[92vh] w-full flex-col gap-0 overflow-hidden rounded-xl border-border bg-card p-0 text-foreground sm:max-w-[520px]"
            >
                <div className="flex items-center gap-3 border-b border-border px-5 py-4">
                    <div className="min-w-0 flex-1">
                        <DialogTitle className="text-base font-semibold leading-6">
                            {isEdit ? t('favorites:editFavorite') : t('favorites:addFavorite')}
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground">
                            {isEdit ? t('favorites:editFavoriteDesc') : t('favorites:addFavoriteDesc')}
                        </DialogDescription>
                    </div>
                    <Button type="button" variant="ghost" size="icon" onClick={() => onOpenChange(false)} title={t('common:common.close')} aria-label={t('common:common.close')} className="size-8 text-muted-foreground">
                        <X className="size-4" />
                    </Button>
                </div>

                <form
                    onSubmit={handleSubmit((data) => onSubmit({
                        ...data,
                        url: isEdit ? data.url : buildFavoriteUrl(data.url, manualPlatform),
                        autoLoad: showAutoLoad && autoLoad,
                    }))}
                    className="flex min-h-0 flex-col"
                >
                    <ScrollArea className="min-h-0 [&>[data-radix-scroll-area-viewport]]:max-h-[calc(92vh-9rem)] [&>div>div]:!block">
                        <div className="flex flex-col gap-4 px-5 py-4">
                            {!isEdit && (
                                <div className={FIELD}>
                                    <label htmlFor="fav-url" className={LABEL}>{t('favorites:channelUrlOrName')}</label>
                                    <div className="flex gap-2">
                                        <div className="relative flex-1">
                                            <span aria-hidden="true" className={cn('absolute left-3 top-1/2 z-10 flex -translate-y-1/2', platform === 'twitch' ? 'text-[#b58bff]' : platform === 'youtube' ? 'text-red-400' : 'text-muted-foreground')}>
                                                {platform === 'twitch' ? <Twitch className="size-4" />
                                                    : platform === 'youtube' ? <Youtube className="size-4" />
                                                        : <Link2 className="size-4" />}
                                            </span>
                                            <Input
                                                id="fav-url"
                                                {...register('url', { required: !initialData })}
                                                placeholder={t('favorites:urlPlaceholder')}
                                                className="border-border bg-background pl-9"
                                            />
                                        </div>
                                        <Button type="button" variant="outline" onClick={pasteFromClipboard} title={t('favorites:pasteFromClipboard')} className="shrink-0">
                                            <Clipboard className="size-4" />
                                            {t('favorites:paste')}
                                        </Button>
                                    </div>
                                    <p className="text-xs text-muted-foreground">{t('favorites:urlHint')}</p>
                                </div>
                            )}

                            {showPlatformPicker && (
                                <div className={FIELD}>
                                    <span className={LABEL}>{t('favorites:whichPlatform')}</span>
                                    <div role="group" aria-label={t('favorites:whichPlatform')} className="grid grid-cols-2 gap-2">
                                        {([
                                            { id: 'twitch' as const, label: 'Twitch', Icon: Twitch },
                                            { id: 'youtube' as const, label: 'YouTube', Icon: Youtube },
                                        ]).map(({ id, label, Icon }) => (
                                            <Button
                                                key={id}
                                                type="button"
                                                variant="outline"
                                                aria-pressed={manualPlatform === id}
                                                onClick={() => setManualPlatform(id)}
                                                className={cn(manualPlatform === id && 'border-primary bg-purple-500/20')}
                                            >
                                                <Icon className="size-4" />
                                                {label}
                                            </Button>
                                        ))}
                                    </div>
                                    {blockSubmitForPlatform && <p className="text-xs text-muted-foreground">{t('favorites:pickPlatformHint')}</p>}
                                </div>
                            )}

                            <div className={FIELD}>
                                <label htmlFor="fav-name" className={LABEL}>{isEdit ? t('favorites:displayName') : t('favorites:customName')}</label>
                                <Input
                                    id="fav-name"
                                    {...register('name')}
                                    placeholder={isEdit ? t('favorites:displayNamePlaceholder') : t('favorites:customNamePlaceholder')}
                                    className="border-border bg-background"
                                />
                            </div>

                            <div className={FIELD}>
                                <span className={LABEL}>{t('favorites:category')}{optional}</span>
                                <Controller
                                    name="categoryId"
                                    control={control}
                                    render={({ field }) => (
                                        <div className="flex flex-wrap gap-2">
                                            {categories.map((c) => {
                                                const active = field.value === c.id;
                                                return (
                                                    <button
                                                        key={c.id}
                                                        type="button"
                                                        onClick={() => field.onChange(active ? 'uncategorized' : c.id)}
                                                        aria-pressed={active}
                                                        className={cn(
                                                            'inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border px-2.5 text-[13px] text-foreground transition-colors',
                                                            active ? 'border-primary bg-purple-500/20' : 'border-border bg-background hover:bg-muted',
                                                        )}
                                                    >
                                                        <Folder className="size-3.5 shrink-0" />
                                                        <span className="min-w-0 truncate">{c.name}</span>
                                                    </button>
                                                );
                                            })}
                                            {categories.length === 0 && <span className="text-xs text-muted-foreground">{t('favorites:noCategories')}</span>}
                                        </div>
                                    )}
                                />
                            </div>

                            <div className={FIELD}>
                                <span className={LABEL}>{t('tags:addTag')}<span className="ml-2 text-xs font-normal text-muted-foreground">{t('favorites:multiSelect')}</span></span>
                                <Controller
                                    name="tagIds"
                                    control={control}
                                    render={({ field }) => (
                                        <TagWellSelector allTags={allTags} selectedTagIds={field.value} onChange={field.onChange} />
                                    )}
                                />
                            </div>

                            {!isEdit && showAutoLoad && (
                                <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-background px-3 py-2.5">
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm text-foreground">{t('favorites:autoLoadTitle')}</span>
                                        <span className="block text-xs text-muted-foreground">{t('favorites:autoLoadDesc')}</span>
                                    </span>
                                    <Switch aria-label={t('favorites:autoLoadTitle')} checked={autoLoad} onCheckedChange={setAutoLoad} />
                                </label>
                            )}
                        </div>
                    </ScrollArea>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3">
                        <div>
                            {isEdit && onDelete && (
                                <Button type="button" variant="outline" onClick={onDelete} className="text-red-400 hover:bg-red-500/10 hover:text-red-400">
                                    <Trash2 className="size-4" />
                                    {t('common:common.delete')}
                                </Button>
                            )}
                        </div>
                        <div className="ml-auto flex items-center gap-2">
                            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('common:common.cancel')}</Button>
                            <Button type="submit" disabled={blockSubmitForPlatform}>
                                {isEdit ? t('common:common.save') : autoLoad ? t('favorites:addAndLoad') : t('favorites:addFavorite')}
                            </Button>
                        </div>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}

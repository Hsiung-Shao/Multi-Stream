import { useForm, Controller } from 'react-hook-form';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '../../../components/ui/dialog';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { TagWellSelector } from './TagWellSelector';
import { useTranslation } from 'react-i18next';
import { useEffect, useState, useRef } from 'react';
import {
    Star, Pencil, Clipboard, Link2, Twitch, Youtube, Folder, Check,
    Play, Plus, Trash2, X,
} from 'lucide-react';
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

// 平台主色(僅用於 input icon / 預覽 / badge 的品牌色點綴,非主題 token)
function platformColor(p: AfPlatform | null): string {
    return p === 'youtube' ? '#FF3D3D' : p === 'twitch' ? '#9146FF' : '';
}

// 共用 eyebrow label 樣式
const afLabel = 'block text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground mb-2.5';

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
    const accent = platformColor(platform);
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

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                showCloseButton={false}
                className="sm:max-w-[540px] w-full max-h-[92vh] p-0 gap-0 overflow-hidden rounded-[18px] border-border bg-card text-foreground flex flex-col"
            >
                {/* Header: gradient icon chip + title/subtitle + close */}
                <div className="flex items-center gap-3 px-5 py-[18px] border-b border-border">
                    <div className="size-9 shrink-0 rounded-[10px] flex items-center justify-center bg-gradient-to-br from-primary to-purple-400 text-white shadow-[0_6px_18px_-6px_rgba(168,85,247,0.6)]">
                        {isEdit ? <Pencil className="size-[18px]" /> : <Star className="size-[18px]" />}
                    </div>
                    <div className="flex-1 min-w-0">
                        <DialogTitle className="text-[17px] font-bold leading-tight">
                            {isEdit ? t('favorites:editFavorite') : t('favorites:addFavorite')}
                        </DialogTitle>
                        <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                            {isEdit ? t('favorites:editFavoriteDesc') : t('favorites:addFavoriteDesc')}
                        </DialogDescription>
                    </div>
                    <button
                        type="button"
                        onClick={() => onOpenChange(false)}
                        title={t('common:common.close')}
                        aria-label={t('common:common.close')}
                        className="size-8 shrink-0 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        <X className="size-[18px]" />
                    </button>
                </div>

                <form
                    onSubmit={handleSubmit((data) => onSubmit({
                        ...data,
                        url: isEdit ? data.url : buildFavoriteUrl(data.url, manualPlatform),
                        autoLoad: showAutoLoad && autoLoad,
                    }))}
                    className="flex flex-col min-h-0 flex-1"
                >
                    {/* Body */}
                    <div className="flex flex-col gap-[18px] p-5 overflow-y-auto">
                        {/* URL input + paste — add mode only */}
                        {!isEdit && (
                            <div>
                                <label className={afLabel}>{t('favorites:channelUrlOrName')}</label>
                                <div className="flex gap-2">
                                    <div className="relative flex-1">
                                        <span
                                            className="absolute left-3 top-1/2 -translate-y-1/2 flex transition-colors z-10"
                                            style={{ color: accent || 'var(--muted-foreground)' }}
                                        >
                                            {platform === 'twitch' ? <Twitch className="size-4" />
                                                : platform === 'youtube' ? <Youtube className="size-4" />
                                                    : <Link2 className="size-4" />}
                                        </span>
                                        <Input
                                            {...register('url', { required: !initialData })}
                                            placeholder="twitch.tv/shroud 或 youtube.com/@..."
                                            className={`h-11 pl-[38px] bg-background border-border ${det.handle ? 'border-primary/50' : ''}`}
                                        />
                                    </div>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={pasteFromClipboard}
                                        title={t('favorites:pasteFromClipboard')}
                                        className="h-11 px-3.5 gap-1.5 bg-muted/40 border-border text-foreground hover:bg-accent shrink-0"
                                    >
                                        <Clipboard className="size-[15px]" />
                                        {t('favorites:paste')}
                                    </Button>
                                </div>
                                <p className="text-[11.5px] text-muted-foreground mt-2 leading-relaxed">
                                    {t('favorites:urlHint')}
                                </p>
                            </div>
                        )}

                        {/* Platform picker — add mode, ambiguous input */}
                        {showPlatformPicker && (
                            <div>
                                <label className={afLabel}>{t('favorites:whichPlatform')}</label>
                                <div className="flex gap-2">
                                    {([
                                        { id: 'twitch' as const, label: 'Twitch' },
                                        { id: 'youtube' as const, label: 'YouTube' },
                                    ]).map((p) => {
                                        const active = manualPlatform === p.id;
                                        const c = platformColor(p.id);
                                        return (
                                            <button
                                                key={p.id}
                                                type="button"
                                                onClick={() => setManualPlatform(p.id)}
                                                aria-pressed={active}
                                                className="flex-1 h-11 rounded-[10px] inline-flex items-center justify-center gap-2 text-sm font-semibold border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                style={active
                                                    ? { background: `${c}1f`, borderColor: c, color: c }
                                                    : { background: 'transparent', borderColor: 'var(--border)', color: 'var(--muted-foreground)' }}
                                            >
                                                {p.id === 'twitch' ? <Twitch className="size-4" /> : <Youtube className="size-4" />}
                                                {p.label}
                                            </button>
                                        );
                                    })}
                                </div>
                                {blockSubmitForPlatform && (
                                    <p className="text-[11.5px] text-muted-foreground mt-2 leading-relaxed">
                                        {t('favorites:pickPlatformHint')}
                                    </p>
                                )}
                            </div>
                        )}

                        {/* Display name — edit mode */}
                        {isEdit && (
                            <div>
                                <label className={afLabel}>{t('favorites:displayName')}</label>
                                <Input
                                    {...register('name')}
                                    placeholder={t('favorites:displayNamePlaceholder')}
                                    className="h-11 bg-background border-border"
                                />
                            </div>
                        )}

                        {/* Custom name — add mode(選填;留空時由 addFavorite 自動帶入官方頻道名) */}
                        {!isEdit && (
                            <div>
                                <label className={afLabel}>{t('favorites:customName')}</label>
                                <Input
                                    {...register('name')}
                                    placeholder={t('favorites:customNamePlaceholder')}
                                    className="h-11 bg-background border-border"
                                />
                            </div>
                        )}

                        {/* Category pills */}
                        <div>
                            <div className="flex items-center justify-between mb-2.5">
                                <label className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">{t('favorites:category')}</label>
                                <span className="text-[11px] text-muted-foreground">{t('favorites:optional')}</span>
                            </div>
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
                                                    className={`inline-flex items-center gap-1.5 px-3 py-[7px] rounded-full text-[13px] font-medium border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                                        active
                                                            ? 'bg-primary/15 border-primary/60 text-primary'
                                                            : 'bg-muted/40 border-border text-muted-foreground hover:bg-accent'
                                                    }`}
                                                >
                                                    <Folder className="size-[13px]" />
                                                    {c.name}
                                                </button>
                                            );
                                        })}
                                        {categories.length === 0 && (
                                            <span className="text-[12.5px] text-muted-foreground">{t('favorites:noCategories')}</span>
                                        )}
                                    </div>
                                )}
                            />
                        </div>

                        {/* Tags — 單一 tag well combobox(對齊 design AFTagPicker) */}
                        <div>
                            <div className="flex items-center justify-between mb-2.5">
                                <label className="text-[11px] font-bold uppercase tracking-[0.06em] text-muted-foreground">{t('tags:addTag')}</label>
                                <span className="text-[11px] text-muted-foreground">{t('favorites:multiSelect')}</span>
                            </div>
                            <Controller
                                name="tagIds"
                                control={control}
                                render={({ field }) => (
                                    <TagWellSelector
                                        allTags={allTags}
                                        selectedTagIds={field.value}
                                        onChange={field.onChange}
                                    />
                                )}
                            />
                        </div>

                        {/* Auto-load toggle — add mode + 有畫布可載入時才顯示(接 favoritesLoader.load) */}
                        {!isEdit && showAutoLoad && (
                            <button
                                type="button"
                                onClick={() => setAutoLoad((v) => !v)}
                                aria-pressed={autoLoad}
                                className={`flex items-center gap-3 w-full text-left px-3.5 py-3 rounded-[12px] border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                    autoLoad ? 'bg-primary/10 border-primary/35' : 'bg-muted/30 border-border'
                                }`}
                            >
                                <span className="flex size-[34px] rounded-[9px] items-center justify-center bg-primary/15 text-primary shrink-0">
                                    <Play className="size-4" />
                                </span>
                                <span className="flex-1">
                                    <span className="block text-[13.5px] font-semibold text-foreground">{t('favorites:autoLoadTitle')}</span>
                                    <span className="block text-[11.5px] text-muted-foreground mt-px">{t('favorites:autoLoadDesc')}</span>
                                </span>
                                <span className={`relative w-10 h-[22px] rounded-full shrink-0 transition-colors ${autoLoad ? 'bg-primary' : 'bg-muted-foreground/35'}`}>
                                    <span className={`absolute top-0.5 size-[18px] rounded-full bg-white shadow transition-all ${autoLoad ? 'left-5' : 'left-0.5'}`} />
                                </span>
                            </button>
                        )}
                    </div>

                    {/* Footer */}
                    <div className="flex items-center justify-between gap-2.5 px-5 py-3.5 border-t border-border bg-muted/30">
                        <div>
                            {isEdit && onDelete && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={onDelete}
                                    className="h-10 gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                >
                                    <Trash2 className="size-[15px]" />
                                    {t('common:common.delete')}
                                </Button>
                            )}
                        </div>
                        <div className="flex items-center gap-2.5">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => onOpenChange(false)}
                                className="h-10 border-border hover:bg-accent"
                            >
                                {t('common:common.cancel')}
                            </Button>
                            <Button
                                type="submit"
                                disabled={blockSubmitForPlatform}
                                className="h-10 gap-1.5 bg-primary hover:bg-primary/90 text-primary-foreground"
                            >
                                {isEdit
                                    ? <><Check className="size-[15px]" />{t('common:common.save')}</>
                                    : autoLoad
                                        ? <><Play className="size-[15px]" />{t('favorites:addAndLoad')}</>
                                        : <><Plus className="size-[15px]" />{t('favorites:addFavorite')}</>}
                            </Button>
                        </div>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}

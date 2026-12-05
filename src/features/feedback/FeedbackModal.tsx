import { useEffect, useRef, useState } from 'react';
import { useForm, Controller } from 'react-hook-form';
import { AlertTriangle, Loader2, Star } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { Dialog } from '../../components/ui/dialog';
import { AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader } from '../../components/ui/app-dialog';
import { ChipCheckbox, fieldClass, fieldLabelClass, focusBodyOnOpen, NoteBox } from '../../components/ui/app-form';
import { Button } from '../../components/ui/button';
import { Slider } from '../../components/ui/slider';
import { Textarea } from '../../components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { cn } from '../../components/ui/utils';
import { SegmentedControl } from '../settings/settingsUi';

import { FeedbackFormData } from './FeedbackTypes';
import { FeedbackService, FeedbackPayload } from './FeedbackService';
import packageJson from '../../../package.json';
import { logEvent } from '../../utils/analytics';

interface FeedbackModalProps {
    theme: 'light' | 'dark';
    onClose: () => void;
}

const FEEDBACK_TYPES = ['bug', 'feature', 'ui', 'other'] as const;
const SOURCES = ['discord', 'google', 'friends', 'bahamut', 'instagram', 'threads', 'other'] as const;
const USAGE_DURATIONS = ['firstTime', 'oneWeek', 'oneMonth', 'halfYear', 'yearPlus'] as const;
const USAGE_TIMES = ['morning', 'afternoon', 'evening', 'lateNight'] as const;
const STARS = [1, 2, 3, 4, 5] as const;
const SUCCESS_CLOSE_MS = 2000;

const fieldWrapClass = 'flex min-w-0 flex-col gap-1.5';
const sectionTitleClass = cn(fieldLabelClass, 'border-t border-border pt-4');

/** 點外面不關：填到一半的內容不能因為點偏了就消失 */
const keepOpen = (e: Event) => e.preventDefault();

export function FeedbackModal({ theme, onClose }: FeedbackModalProps) {
    const { t } = useTranslation(['feedback', 'navbar']);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isSuccess, setIsSuccess] = useState(false);
    const [submitFailed, setSubmitFailed] = useState(false);
    const mounted = useRef(true);
    const onCloseRef = useRef(onClose);
    onCloseRef.current = onClose;

    useEffect(() => {
        logEvent('Feedback', 'open_modal');
    }, []);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    // 送出成功 2 秒後自動關閉；先按了關閉鈕就一併取消，免得計時器把之後重開的視窗關掉
    useEffect(() => {
        if (!isSuccess) return;
        const id = setTimeout(() => onCloseRef.current(), SUCCESS_CLOSE_MS);
        return () => clearTimeout(id);
    }, [isSuccess]);

    const { control, handleSubmit, formState: { errors } } = useForm<FeedbackFormData>({
        defaultValues: {
            source: '',
            usageTime: [],
            usageDuration: '',
            rating: 5,
            feedbackType: 'bug',
            content: '',
            npsScore: undefined,
        }
    });

    const onSubmit = async (data: FeedbackFormData) => {
        setIsSubmitting(true);
        setSubmitFailed(false);

        // Auto capture system info
        const systemInfo = {
            userAgent: navigator.userAgent,
            screenResolution: `${window.screen.width}x${window.screen.height}`,
            windowSize: `${window.innerWidth}x${window.innerHeight}`,
            theme: theme,
            version: packageJson.version,
        };

        const finalData: FeedbackPayload = {
            ...data,
            ...systemInfo,
            // 內容欄下方已顯示公開告知（publicNotice 文案），送出即代表知情
            publicNotice: true,
        };

        try {
            await FeedbackService.sendFeedback(finalData);
            setIsSuccess(true);
            logEvent('Feedback', 'submit_success', finalData.feedbackType);
        } catch (error) {
            console.error('Submission error');
            // 送出中就把視窗關掉的話，改用 toast 告知失敗
            if (mounted.current) setSubmitFailed(true);
            else toast.error(t('error'));
            logEvent('Feedback', 'submit_error', error instanceof Error ? error.message : 'unknown');
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            {isSuccess ? (
                <AppDialogContent className="sm:max-w-[400px]" onInteractOutside={keepOpen}>
                    <AppDialogHeader title={t('successTitle')} description={t('successMessage')} />
                </AppDialogContent>
            ) : (
                // 填表中只有「關閉」與「取消」能關（Esc、點外面都不關）
                <AppDialogContent
                    className="sm:max-w-[640px]"
                    aria-describedby={undefined}
                    onOpenAutoFocus={focusBodyOnOpen}
                    onEscapeKeyDown={(e) => e.preventDefault()}
                    onInteractOutside={keepOpen}
                >
                    <AppDialogHeader title={t('title')} />

                    <AppDialogBody>
                        <form id="feedback-form" onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
                            {/* Part 1: Core Feedback (Moved to Top) */}
                            <h3 className={fieldLabelClass}>{t('coreFeedback')}</h3>

                            <div className={fieldWrapClass}>
                                <span className={fieldLabelClass} aria-hidden="true">{t('feedbackTypeLabel')}</span>
                                <Controller
                                    name="feedbackType"
                                    control={control}
                                    rules={{ required: true }}
                                    render={({ field }) => (
                                        <SegmentedControl
                                            fill
                                            label={t('feedbackTypeLabel')}
                                            value={field.value}
                                            onChange={field.onChange}
                                            options={FEEDBACK_TYPES.map((id) => ({ id, label: t(`type.${id}`) }))}
                                        />
                                    )}
                                />
                            </div>

                            <div className={fieldWrapClass}>
                                <label htmlFor="feedback-content" className={fieldLabelClass}>{t('contentLabel')}</label>
                                <Controller
                                    name="content"
                                    control={control}
                                    rules={{ required: t('required') }}
                                    render={({ field }) => (
                                        <Textarea
                                            {...field}
                                            id="feedback-content"
                                            aria-invalid={!!errors.content}
                                            placeholder={t('contentPlaceholder')}
                                            className={cn(fieldClass, 'min-h-24')}
                                        />
                                    )}
                                />
                                {errors.content && <span role="alert" className="text-xs text-red-600 dark:text-red-400">{errors.content.message}</span>}
                                <p className="text-xs leading-relaxed text-muted-foreground">{t('publicNotice')}</p>
                            </div>

                            {/* Part 2: Basic Survey (Optional) */}
                            <h3 className={sectionTitleClass}>{t('basicSurvey')}</h3>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                {/* Source */}
                                <div className={fieldWrapClass}>
                                    <label htmlFor="feedback-source" className={fieldLabelClass}>{t('sourceLabel')}</label>
                                    <Controller
                                        name="source"
                                        control={control}
                                        render={({ field }) => (
                                            <Select value={field.value} onValueChange={field.onChange}>
                                                <SelectTrigger id="feedback-source" className={fieldClass}>
                                                    <SelectValue placeholder={t('select')} />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {SOURCES.map((opt) => (
                                                        <SelectItem key={opt} value={opt}>{t(`source.${opt}`)}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        )}
                                    />
                                </div>

                                {/* Usage Duration */}
                                <div className={fieldWrapClass}>
                                    <label htmlFor="feedback-duration" className={fieldLabelClass}>{t('usageDurationLabel')}</label>
                                    <Controller
                                        name="usageDuration"
                                        control={control}
                                        render={({ field }) => (
                                            <Select value={field.value} onValueChange={field.onChange}>
                                                <SelectTrigger id="feedback-duration" className={fieldClass}>
                                                    <SelectValue placeholder={t('select')} />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {USAGE_DURATIONS.map((val) => (
                                                        <SelectItem key={val} value={val}>{t(`usageDuration.${val}`)}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        )}
                                    />
                                </div>
                            </div>

                            {/* Usage Time (Multi-select) */}
                            <div className={fieldWrapClass} role="group" aria-labelledby="feedback-usage-time">
                                <span id="feedback-usage-time" className={fieldLabelClass}>{t('usageTimeLabel')}</span>
                                <Controller
                                    name="usageTime"
                                    control={control}
                                    render={({ field }) => (
                                        <div className="flex flex-wrap gap-2">
                                            {USAGE_TIMES.map((val) => (
                                                <ChipCheckbox
                                                    key={val}
                                                    checked={(field.value || []).includes(val)}
                                                    onCheckedChange={(checked) => field.onChange(
                                                        checked ? [...(field.value || []), val] : (field.value || []).filter((v) => v !== val),
                                                    )}
                                                >
                                                    {t(`usageTime.${val}`)}
                                                </ChipCheckbox>
                                            ))}
                                        </div>
                                    )}
                                />
                            </div>

                            {/* Rating */}
                            <div className={fieldWrapClass} role="group" aria-labelledby="feedback-rating">
                                <span id="feedback-rating" className={fieldLabelClass}>{t('ratingLabel')}</span>
                                <Controller
                                    name="rating"
                                    control={control}
                                    render={({ field }) => (
                                        <div className="flex gap-1">
                                            {STARS.map((star) => (
                                                <button
                                                    key={star}
                                                    type="button"
                                                    onClick={() => field.onChange(star)}
                                                    aria-label={t('ratingStar', { n: star })}
                                                    aria-pressed={field.value === star}
                                                    className={cn(
                                                        'flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                                        star <= (field.value || 0) ? 'text-primary-text' : 'text-muted-foreground/40',
                                                    )}
                                                >
                                                    <Star className="size-5 fill-current" aria-hidden="true" />
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                />
                            </div>

                            {/* Part 3: Promotion (Optional) */}
                            <h3 className={sectionTitleClass}>{t('promotion')}</h3>

                            <div className={fieldWrapClass}>
                                <span className={fieldLabelClass}>{t('npsLabel')}</span>
                                <Controller
                                    name="npsScore"
                                    control={control}
                                    render={({ field }) => (
                                        <div className="px-2">
                                            <Slider
                                                thumbLabel={t('npsLabel')}
                                                value={[typeof field.value === 'number' ? field.value : 0]}
                                                onValueChange={(vals) => field.onChange(vals[0])}
                                                step={1}
                                                min={0}
                                                max={10}
                                                className="py-3"
                                            />
                                        </div>
                                    )}
                                />
                                <div className="flex justify-between gap-3 text-xs text-muted-foreground">
                                    <span>0 {t('npsLow')}</span>
                                    <span>10 {t('npsHigh')}</span>
                                </div>
                            </div>
                        </form>
                    </AppDialogBody>

                    {/* 失敗訊息放在按鈕列上方（捲動區外一定看得到），填好的內容保留可直接重送 */}
                    {submitFailed && (
                        <div className="shrink-0 px-5 pt-3">
                            <NoteBox tone="red" role="alert" icon={<AlertTriangle aria-hidden="true" />}>{t('error')}</NoteBox>
                        </div>
                    )}

                    <AppDialogFooter>
                        <Button onClick={onClose} variant="outline" size="sm" className="text-[13px]" disabled={isSubmitting}>
                            {t('cancel')}
                        </Button>
                        <Button onClick={handleSubmit(onSubmit)} size="sm" className="text-[13px]" disabled={isSubmitting}>
                            {isSubmitting ? (
                                <>
                                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                                    {t('submitting')}
                                </>
                            ) : t('submit')}
                        </Button>
                    </AppDialogFooter>
                </AppDialogContent>
            )}
        </Dialog>
    );
}

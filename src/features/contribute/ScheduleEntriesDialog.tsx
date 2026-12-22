// 「提供週表」對話框（/api/schedule/entries）：使用者手動填某位 VTuber 接下來的開台（最多 7 列），後台審核通過才出現在週表。
// 日期選項＝台北時間今天～未來 10 天（與後端 functions/lib/schedule-submit.js 的範圍一致），時間也以台北時間填寫。
// 由 ScheduleEntriesDialogProvider 以 lazy 載入、全頁只有一個實例。

import { useMemo, useRef, useState } from 'react';
import { useFieldArray, useForm, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { Dialog } from '../../components/ui/dialog';
import { AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader } from '../../components/ui/app-dialog';
import { fieldClass, fieldLabelClass, focusBodyOnOpen } from '../../components/ui/app-form';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { cn } from '../../components/ui/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { TurnstileWidget, type TurnstileHandle } from '../../components/turnstile/TurnstileWidget';
import { formatDayHeading } from '../schedule/formatTime';
import { SubmitDone, SubmitEffect } from './SubmitNotice';
import { submitScheduleEntries, SubmitError, type SchedulePlatform } from './api';

export interface ScheduleEntriesTarget {
    vtuberId: string;
    name: string;
    /** 這位 VTuber 有 Twitch 頻道時才給 Twitch 選項 */
    hasTwitch?: boolean;
}

interface RowValues {
    date: string;
    time: string;
    title: string;
    platform: SchedulePlatform;
}

interface FormValues {
    rows: RowValues[];
    note: string;
    contact: string;
}

const MAX_ROWS = 7;
const TITLE_MAX = 80;
const FUTURE_DAYS = 10;
const DAY_MS = 86_400_000;

/** 台北時間今天～未來 10 天的 YYYY-MM-DD（台灣固定 +8、無日光節約） */
export function taipeiDateOptions(now: number = Date.now()): string[] {
    const today = new Date(now + 8 * 3_600_000).toISOString().slice(0, 10);
    const base = Date.parse(`${today}T12:00:00Z`);
    return Array.from({ length: FUTURE_DAYS + 1 }, (_, i) => new Date(base + i * DAY_MS).toISOString().slice(0, 10));
}

const emptyRow = (date: string): RowValues => ({ date, time: '', title: '', platform: 'youtube' });

export default function ScheduleEntriesDialog({ target, onClose }: { target: ScheduleEntriesTarget; onClose: () => void }) {
    const { t, i18n } = useTranslation('schedule');
    const dates = useMemo(() => taipeiDateOptions(), []);
    const dateLabels = useMemo(() => new Map(dates.map((d) => [d, formatDayHeading(d, i18n.language)])), [dates, i18n.language]);
    const { control, register, handleSubmit, getValues, trigger, formState } = useForm<FormValues>({
        defaultValues: { rows: [emptyRow(dates[0])], note: '', contact: '' },
    });
    // 改日期或時間後，所有列的「同日同時」檢查都要重跑（重複是跨列的關係，不只影響正在改的那一列）
    const revalidateRows = () => {
        if (formState.isSubmitted) void trigger('rows');
    };
    const { fields, append, remove } = useFieldArray({ control, name: 'rows' });
    const { errors, isSubmitting } = formState;
    const turnstile = useRef<TurnstileHandle>(null);
    const [token, setToken] = useState<string | null>(null);
    const [serverError, setServerError] = useState<string | null>(null);
    const [done, setDone] = useState(false);

    const onSubmit = async (v: FormValues) => {
        setServerError(null);
        try {
            await submitScheduleEntries({
                vtuberId: target.vtuberId,
                entries: v.rows.map((r) => ({ date: r.date, time: r.time, title: r.title.trim(), platform: target.hasTwitch ? r.platform : 'youtube' })),
                note: v.note.trim() || undefined,
                contact: v.contact.trim() || undefined,
                turnstileToken: token,
            });
            setDone(true);
        } catch (e) {
            const code = e instanceof SubmitError ? e.code : 'generic';
            // pending_exists 在投稿 VTuber 時指「頻道已有人推薦」，週表要換成自己的文案
            setServerError(
                code === 'pending_exists'
                    ? t('scheduleEntries.pendingExists')
                    : t(`contribute.error.${code}`, { defaultValue: t('contribute.error.generic') }),
            );
            turnstile.current?.reset();
        }
    };

    // 欄寬（sm 以上一列一場）：日期、時間、平台（有 Twitch 才有）、標題、刪除（超過一列才有）
    const multi = fields.length > 1;
    const rowGrid = cn(
        multi ? 'grid-cols-[minmax(0,1fr)_minmax(0,1fr)_32px]' : 'grid-cols-2',
        target.hasTwitch
            ? multi ? 'sm:grid-cols-[120px_116px_104px_minmax(0,1fr)_32px]' : 'sm:grid-cols-[120px_116px_104px_minmax(0,1fr)]'
            : multi ? 'sm:grid-cols-[120px_116px_minmax(0,1fr)_32px]' : 'sm:grid-cols-[120px_116px_minmax(0,1fr)]',
    );

    if (done) {
        return (
            <Dialog open onOpenChange={(open) => !open && onClose()}>
                <AppDialogContent className="sm:max-w-[580px]" aria-describedby={undefined}>
                    <AppDialogHeader title={t('scheduleEntries.title', { name: target.name })} />
                    <AppDialogBody>
                        <SubmitDone title={t('contribute.successTitle')} body={t('scheduleEntries.success', { name: target.name })} className="border-0 py-6">
                            <Button onClick={onClose}>{t('scheduleEntries.done')}</Button>
                        </SubmitDone>
                    </AppDialogBody>
                </AppDialogContent>
            </Dialog>
        );
    }

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <AppDialogContent className="sm:max-w-[580px]" onOpenAutoFocus={focusBodyOnOpen}>
                <AppDialogHeader title={t('scheduleEntries.title', { name: target.name })} description={t('scheduleEntries.description')} />
                <AppDialogBody>
                    <form id="schedule-entries-form" onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
                        <SubmitEffect kind="review" />
                        <fieldset className="flex min-w-0 flex-col gap-2">
                            <legend className={cn(fieldLabelClass, 'mb-1.5')}>{t('scheduleEntries.rowsLabel')}</legend>
                            {fields.map((field, i) => {
                                const rowErr = errors.rows?.[i];
                                const msg = rowErr?.date?.message ?? rowErr?.time?.message ?? rowErr?.title?.message;
                                return (
                                    <div key={field.id}>
                                        <div className={cn('grid items-center gap-1.5 max-sm:rounded-lg max-sm:border max-sm:border-border max-sm:p-2', rowGrid)}>
                                            <div className="relative min-w-0">
                                                <Label htmlFor={`sched-date-${i}`} className="sr-only left-0 top-0">{t('scheduleEntries.date')}</Label>
                                                <Controller
                                                    control={control}
                                                    name={`rows.${i}.date`}
                                                    rules={{ required: t('scheduleEntries.dateRequired') }}
                                                    render={({ field: f }) => (
                                                        <Select
                                                            value={f.value}
                                                            onValueChange={(v: string) => {
                                                                f.onChange(v);
                                                                revalidateRows();
                                                            }}
                                                        >
                                                            <SelectTrigger id={`sched-date-${i}`} className={cn(fieldClass, 'h-9 px-2.5')}>
                                                                <SelectValue />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                {dates.map((d) => (
                                                                    <SelectItem key={d} value={d}>{dateLabels.get(d)}</SelectItem>
                                                                ))}
                                                            </SelectContent>
                                                        </Select>
                                                    )}
                                                />
                                            </div>
                                            <div className="relative min-w-0">
                                                <Label htmlFor={`sched-time-${i}`} className="sr-only left-0 top-0">{t('scheduleEntries.time')}</Label>
                                                <Input
                                                    id={`sched-time-${i}`}
                                                    type="time"
                                                    className={cn(fieldClass, 'h-9 px-2.5')}
                                                    aria-invalid={!!rowErr?.time}
                                                    {...register(`rows.${i}.time`, {
                                                        required: t('scheduleEntries.timeRequired'),
                                                        pattern: { value: /^([01]\d|2[0-3]):[0-5]\d$/, message: t('contribute.error.invalid_entry_time') },
                                                        onChange: revalidateRows,
                                                        // 讀當下的值（不用 render 時的 watch 快照）：同一天同一時間只能一列（看其他所有列，改前面的列也會讓後面的列報錯）
                                                        validate: (v) => {
                                                            const rows = getValues('rows');
                                                            const date = rows[i]?.date;
                                                            return !rows.some((r, j) => j !== i && r.date === date && r.time === v) || t('scheduleEntries.duplicate');
                                                        },
                                                    })}
                                                />
                                            </div>
                                            {target.hasTwitch && (
                                                <div className="relative min-w-0 max-sm:row-start-2">
                                                    <Label htmlFor={`sched-platform-${i}`} className="sr-only left-0 top-0">{t('scheduleEntries.platform')}</Label>
                                                    <Controller
                                                        control={control}
                                                        name={`rows.${i}.platform`}
                                                        render={({ field: f }) => (
                                                            <Select value={f.value} onValueChange={f.onChange}>
                                                                <SelectTrigger id={`sched-platform-${i}`} className={cn(fieldClass, 'h-9 px-2.5')}>
                                                                    <SelectValue />
                                                                </SelectTrigger>
                                                                <SelectContent>
                                                                    <SelectItem value="youtube">YouTube</SelectItem>
                                                                    <SelectItem value="twitch">Twitch</SelectItem>
                                                                </SelectContent>
                                                            </Select>
                                                        )}
                                                    />
                                                </div>
                                            )}
                                            <div className={cn('relative min-w-0 max-sm:row-start-2 max-sm:col-end-[-1]', target.hasTwitch ? 'max-sm:col-start-2' : 'max-sm:col-start-1')}>
                                                <Label htmlFor={`sched-title-${i}`} className="sr-only left-0 top-0">{t('scheduleEntries.streamTitle')}</Label>
                                                <Input
                                                    id={`sched-title-${i}`}
                                                    maxLength={TITLE_MAX}
                                                    className={cn(fieldClass, 'h-9 px-2.5')}
                                                    placeholder={t('scheduleEntries.streamTitlePlaceholder')}
                                                    aria-invalid={!!rowErr?.title}
                                                    {...register(`rows.${i}.title`, {
                                                        validate: (v) => (!!v.trim() && v.trim().length <= TITLE_MAX) || t('contribute.error.invalid_entry_title'),
                                                    })}
                                                />
                                            </div>
                                            {multi && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="size-8 shrink-0 text-muted-foreground hover:text-red-600 dark:hover:text-red-400 max-sm:col-start-3 max-sm:row-start-1"
                                                    aria-label={t('scheduleEntries.removeRow')}
                                                    title={t('scheduleEntries.removeRow')}
                                                    onClick={() => remove(i)}
                                                >
                                                    <Trash2 size={15} aria-hidden="true" />
                                                </Button>
                                            )}
                                        </div>
                                        {msg && <p role="alert" className="mt-1.5 text-xs text-destructive">{msg}</p>}
                                    </div>
                                );
                            })}
                            {fields.length < MAX_ROWS && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="gap-1.5 self-start text-[13px]"
                                    // 新列預設接在上一列的隔天（最後一天就沿用）
                                    onClick={() => {
                                        const last = getValues('rows').at(-1)?.date ?? dates[0];
                                        const next = dates[Math.min(dates.indexOf(last) + 1, dates.length - 1)] ?? dates[0];
                                        append(emptyRow(next));
                                    }}
                                >
                                    <Plus size={14} aria-hidden="true" />
                                    {t('scheduleEntries.addRow')}
                                </Button>
                            )}
                            <p className="text-xs text-muted-foreground">{t('scheduleEntries.timezoneHint')}</p>
                        </fieldset>

                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="sched-note" className={fieldLabelClass}>{t('scheduleEntries.note')}</Label>
                            <Textarea
                                className={fieldClass}
                                id="sched-note"
                                rows={2}
                                maxLength={500}
                                placeholder={t('scheduleEntries.notePlaceholder')}
                                aria-invalid={!!errors.note}
                                {...register('note', { maxLength: { value: 500, message: t('contribute.tooLong', { max: 500 }) } })}
                            />
                            {errors.note && <p role="alert" className="text-xs text-destructive">{errors.note.message}</p>}
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <Label htmlFor="sched-contact" className={fieldLabelClass}>{t('report.contact')}</Label>
                            <Input
                                className={fieldClass}
                                id="sched-contact"
                                autoComplete="email"
                                maxLength={200}
                                aria-invalid={!!errors.contact}
                                {...register('contact', { maxLength: { value: 200, message: t('contribute.tooLong', { max: 200 }) } })}
                            />
                            {errors.contact && <p role="alert" className="text-xs text-destructive">{errors.contact.message}</p>}
                        </div>
                        <TurnstileWidget ref={turnstile} onToken={setToken} />
                        {serverError && <p role="alert" className="text-sm text-destructive">{serverError}</p>}
                    </form>
                </AppDialogBody>
                <AppDialogFooter>
                    <Button type="button" variant="ghost" size="sm" className="text-[13px]" onClick={onClose}>
                        {t('report.cancel')}
                    </Button>
                    <Button type="submit" form="schedule-entries-form" size="sm" disabled={isSubmitting || token === null} className="gap-2 text-[13px]">
                        {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                        {t('scheduleEntries.submit')}
                    </Button>
                </AppDialogFooter>
            </AppDialogContent>
        </Dialog>
    );
}

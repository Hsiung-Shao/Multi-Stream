import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { Dialog } from '../../components/ui/dialog';
import { AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader } from '../../components/ui/app-dialog';
import { fieldClass, NoteBox } from '../../components/ui/app-form';
import { Button } from '../../components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { RouteLink } from '../../components/Navigation/RouteLink';
import { SegmentedControl } from '../settings/settingsUi';
import { useUIStore } from '../../store/useUIStore';
import { useStreamStore } from '../../store/useStreamStore';

import type { FeedbackPayload } from './FeedbackTypes';
import { FeedbackError, FeedbackService } from './FeedbackService';
import {
    CONTENT_MAX_LEN, DEFAULT_PUBLISH, FEEDBACK_FREQUENCIES, FEEDBACK_KINDS, FEEDBACK_SOURCES, USE_CASE_MAX_LEN,
    type FeedbackArea, type FeedbackFrequency, type FeedbackKind,
} from './feedbackFields';
import { changeKind, clearSentDraft, emptyDraft, loadDraft, saveDraft, type FeedbackDraft } from './feedbackDraft';
import { canvasSummary, feedbackPageKind } from './feedbackContext';
import {
    AreaChips, ContextList, Disclosure, Field, KnownIssueHint, PublishRow, RatingPicker, TextField,
    type FeedbackContextInfo,
} from './feedbackFormParts';
import packageJson from '../../../package.json';
import { logEvent } from '../../utils/analytics';

interface FeedbackModalProps {
    theme: 'light' | 'dark' | 'system';
    onClose: () => void;
}

type Failure = 'error' | 'limit' | null;

/** 點外面不關：填到一半的內容不能因為點偏了就消失 */
const keepOpen = (e: Event) => e.preventDefault();

/** 開啟時焦點放在目前的類型上（內容區第一顆按鈕可能是「清除草稿」，按一下 Enter 就清掉了） */
function focusKind(event: Event) {
    const current = (event.target as HTMLElement | null)?.querySelector<HTMLElement>('[data-feedback-kinds] button[aria-pressed="true"]');
    if (!current) return;
    event.preventDefault();
    current.focus();
}

function collectContext(theme: string): FeedbackContextInfo {
    return {
        userAgent: navigator.userAgent,
        screenResolution: `${window.screen.width}x${window.screen.height}`,
        windowSize: `${window.innerWidth}x${window.innerHeight}`,
        theme,
        version: packageJson.version,
        page: feedbackPageKind(useUIStore.getState().page),
        canvasSummary: canvasSummary(useStreamStore.getState().streams),
    };
}

/** 能不能送出：使用體驗給了分數就行，其他類型要有文字 */
const canSend = (d: FeedbackDraft) => (d.kind === 'experience' ? d.rating > 0 : !!d.content.trim());

function toPayload(d: FeedbackDraft, publish: boolean, context: FeedbackContextInfo): FeedbackPayload {
    const content = d.content.trim();
    const base: FeedbackPayload = { feedbackType: d.kind, content, publicNotice: publish && !!content, ...context };
    if (d.kind === 'bug') return { ...base, area: d.area || undefined, frequency: d.frequency || undefined };
    if (d.kind === 'feature') return { ...base, useCase: d.useCase.trim() || undefined };
    if (d.kind === 'experience') {
        return { ...base, rating: d.rating, likedAreas: d.liked, stuckAreas: d.stuck, source: d.source || undefined };
    }
    return base;
}

const toggle = (list: FeedbackArea[], area: FeedbackArea) => (list.includes(area) ? list.filter((a) => a !== area) : [...list, area]);

export function FeedbackModal({ theme, onClose }: FeedbackModalProps) {
    const { t } = useTranslation('feedback');
    // 開啟時讀一次：上次沒送出的草稿，再套上入口指定的類型／區域
    const [initial] = useState(() => {
        const stored = loadDraft();
        const preset = useUIStore.getState().feedbackPreset;
        const draft = stored ?? emptyDraft();
        return {
            restored: !!stored,
            draft: preset ? { ...changeKind(draft, preset.kind), area: preset.area ?? draft.area } : draft,
        };
    });
    const [draft, setDraft] = useState<FeedbackDraft>(initial.draft);
    const [restored, setRestored] = useState(initial.restored);
    const [submitting, setSubmitting] = useState(false);
    const [sent, setSent] = useState<{ published: boolean } | null>(null);
    const [failure, setFailure] = useState<Failure>(null);
    const [context] = useState(() => collectContext(
        theme === 'system' ? (document.documentElement.classList.contains('dark') ? 'dark' : 'light') : theme,
    ));
    const mounted = useRef(true);
    const sending = useRef(false);

    useEffect(() => {
        logEvent('Feedback', 'open_modal');
    }, []);

    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);

    useEffect(() => {
        if (!sent) saveDraft(draft);
    }, [draft, sent]);

    const update = (patch: Partial<FeedbackDraft>) => {
        setDraft((d) => ({ ...d, ...patch }));
        // 改了內容就收起「送出失敗」；超過每小時上限要留著
        setFailure((f) => (f === 'error' ? null : f));
    };

    const switchKind = (next: FeedbackDraft['kind']) => {
        setDraft((d) => changeKind(d, next));
        setFailure((f) => (f === 'error' ? null : f));
    };

    const { kind } = draft;
    const isExperience = kind === 'experience';
    const publishLocked = isExperience && !draft.content.trim();
    const publish = !publishLocked && (draft.publish[kind] ?? DEFAULT_PUBLISH[kind]);
    const publishDescription = publishLocked
        ? t('publish.locked')
        : t(`publish.${publish ? 'on' : 'off'}${isExperience ? 'Experience' : ''}`);

    const send = async () => {
        if (sending.current || failure === 'limit' || !canSend(draft)) return;
        sending.current = true;
        setSubmitting(true);
        setFailure(null);
        const snapshot = draft;
        const payload = toPayload(snapshot, publish, context);
        try {
            await FeedbackService.sendFeedback(payload);
            clearSentDraft(snapshot);
            setSent({ published: payload.publicNotice });
            logEvent('Feedback', 'submit_success', payload.feedbackType);
        } catch (error) {
            console.error('Submission error');
            const reason: Failure = error instanceof FeedbackError && error.status === 429 ? 'limit' : 'error';
            // 送出中就把視窗關掉的話，改用 toast 告知失敗（內容在草稿裡）
            if (mounted.current) setFailure(reason);
            else toast.error(t(reason === 'limit' ? 'errorLimit' : 'error'));
            logEvent('Feedback', 'submit_error', error instanceof Error ? error.message : 'unknown');
        } finally {
            sending.current = false;
            setSubmitting(false);
        }
    };

    const clear = () => {
        const preset = useUIStore.getState().feedbackPreset;
        setDraft({ ...emptyDraft(), kind: preset?.kind ?? draft.kind, area: preset?.area ?? '' });
        setRestored(false);
        setFailure((f) => (f === 'limit' ? f : null));
    };

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            {sent ? (
                <AppDialogContent className="sm:max-w-[520px]" onInteractOutside={keepOpen}>
                    <AppDialogHeader
                        icon={<Check className="size-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
                        title={t('successTitle')}
                        description={t(sent.published ? 'successPublic' : 'successPrivate')}
                    />
                    <AppDialogFooter>
                        <Button variant="outline" size="sm" className="text-[13px]" onClick={onClose}>{t('close')}</Button>
                        {sent.published && (
                            <Button asChild size="sm" className="text-[13px]">
                                <RouteLink to="status" onClick={onClose}>{t('viewStatus')}</RouteLink>
                            </Button>
                        )}
                    </AppDialogFooter>
                </AppDialogContent>
            ) : (
                // 填表中只有「關閉」與「取消」能關（Esc、點外面都不關）
                <AppDialogContent
                    className="sm:max-w-[520px]"
                    onOpenAutoFocus={focusKind}
                    onEscapeKeyDown={(e) => e.preventDefault()}
                    onInteractOutside={keepOpen}
                >
                    <AppDialogHeader title={t('title')} description={t('description')} />

                    <AppDialogBody>
                        {/* 送出中整組停用：改了內容會和送出的那份對不上 */}
                        <fieldset disabled={submitting} className="contents">
                        {restored && (
                            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/40 py-1.5 pl-3 pr-1.5 text-[13px]">
                                <span className="min-w-0 flex-1">{t('restored')}</span>
                                <Button variant="ghost" size="sm" className="text-[13px]" onClick={clear}>{t('clear')}</Button>
                            </div>
                        )}

                        <div data-feedback-kinds>
                            <SegmentedControl<FeedbackKind>
                                fill
                                label={t('kindLabel')}
                                value={kind}
                                onChange={(next) => switchKind(next)}
                                options={FEEDBACK_KINDS.map((id) => ({ id, label: t(`type.${id}`) }))}
                            />
                        </div>

                        {kind === 'bug' && (
                            <>
                                <Field label={t('areaLabel')} labelId="feedback-area">
                                    <AreaChips
                                        selected={draft.area ? [draft.area] : []}
                                        onToggle={(area) => update({ area: draft.area === area ? '' : area })}
                                    />
                                </Field>
                                {draft.area && <KnownIssueHint area={draft.area} onFollow={onClose} />}
                            </>
                        )}

                        {isExperience && (
                            <>
                                <Field label={t('ratingLabel')} labelId="feedback-rating">
                                    <RatingPicker value={draft.rating} onChange={(rating) => update({ rating })} />
                                </Field>
                                <Field label={t('likedLabel')} hint={t('optionalMulti')} labelId="feedback-liked">
                                    <AreaChips selected={draft.liked} onToggle={(a) => update({ liked: toggle(draft.liked, a) })} />
                                </Field>
                                <Field label={t('stuckLabel')} hint={t('optionalMulti')} labelId="feedback-stuck">
                                    <AreaChips selected={draft.stuck} onToggle={(a) => update({ stuck: toggle(draft.stuck, a) })} />
                                </Field>
                            </>
                        )}

                        <TextField
                            id="feedback-content"
                            label={t(`contentLabel.${kind}`)}
                            hint={isExperience ? t('optional') : undefined}
                            placeholder={kind === 'other' ? undefined : t(`contentPlaceholder.${kind}`)}
                            value={draft.content}
                            onChange={(content) => update({ content })}
                            maxLength={CONTENT_MAX_LEN}
                            rows={isExperience ? 3 : 4}
                            counter
                        />

                        {kind === 'feature' && (
                            <TextField
                                id="feedback-use-case"
                                label={t('useCaseLabel')}
                                hint={t('optional')}
                                placeholder={t('useCasePlaceholder')}
                                value={draft.useCase}
                                onChange={(useCase) => update({ useCase })}
                                maxLength={USE_CASE_MAX_LEN}
                                rows={2}
                            />
                        )}

                        {/* SegmentedControl 自己就是有名稱的 group，Field 不再包一層 */}
                        {kind === 'bug' && (
                            <Field label={t('frequencyLabel')} hint={t('optional')}>
                                <SegmentedControl<FeedbackFrequency | ''>
                                    fill
                                    label={t('frequencyLabel')}
                                    value={draft.frequency}
                                    onChange={(f) => update({ frequency: draft.frequency === f ? '' : f })}
                                    options={FEEDBACK_FREQUENCIES.map((id) => ({ id, label: t(`frequency.${id}`) }))}
                                />
                            </Field>
                        )}

                        <PublishRow
                            checked={publish}
                            locked={publishLocked}
                            description={publishDescription}
                            onChange={(v) => update({ publish: { ...draft.publish, [kind]: v } })}
                        />

                        <div className="flex flex-col border-t border-border pt-2">
                            <Disclosure title={t('context.title')} hint={t('context.private')}>
                                <ContextList info={context} />
                            </Disclosure>
                            {isExperience && (
                                <Disclosure title={t('moreTitle')} hint={t('optional')}>
                                    <Field label={t('sourceLabel')} htmlFor="feedback-source">
                                        <Select value={draft.source} onValueChange={(source: string) => update({ source })}>
                                            <SelectTrigger id="feedback-source" className={fieldClass}>
                                                <SelectValue placeholder={t('select')} />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {FEEDBACK_SOURCES.map((opt) => (
                                                    <SelectItem key={opt} value={opt}>{t(`source.${opt}`)}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </Field>
                                </Disclosure>
                            )}
                        </div>
                        </fieldset>
                    </AppDialogBody>

                    {/* 失敗訊息放在按鈕列上方（捲動區外一定看得到），填好的內容保留可直接重送 */}
                    {failure && (
                        <div className="shrink-0 px-5 pt-3">
                            <NoteBox tone={failure === 'limit' ? 'amber' : 'red'} role="alert" icon={<AlertTriangle aria-hidden="true" />}>
                                {t(failure === 'limit' ? 'errorLimit' : 'error')}
                            </NoteBox>
                        </div>
                    )}

                    <AppDialogFooter>
                        <Button onClick={onClose} variant="ghost" size="sm" className="text-[13px]">
                            {t('cancel')}
                        </Button>
                        <Button onClick={send} size="sm" className="text-[13px]" disabled={submitting || failure === 'limit' || !canSend(draft)}>
                            {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                            {submitting ? t('submitting') : failure === 'error' ? t('retry') : t(`submit.${kind}`)}
                        </Button>
                    </AppDialogFooter>
                </AppDialogContent>
            )}
        </Dialog>
    );
}

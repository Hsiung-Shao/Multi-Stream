// 意見回饋表單的欄位元件（只管呈現；狀態在 FeedbackModal）。
import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { chipClass } from '../../components/ui/app-dialog';
import { fieldClass, fieldLabelClass } from '../../components/ui/app-form';
import { Textarea } from '../../components/ui/textarea';
import { Switch } from '../../components/ui/switch';
import { cn } from '../../components/ui/utils';
import { RouteLink } from '../../components/Navigation/RouteLink';
import { FEEDBACK_AREAS, FEEDBACK_RATINGS, issueMatchesArea, type FeedbackArea } from './feedbackFields';
import { describeBrowser, feedbackPageGroup, parseCanvasSummary } from './feedbackContext';
import { useOpenIssues } from './useOpenIssues';
import type { FeedbackPayload } from './FeedbackTypes';

export const hintClass = 'text-xs font-normal text-muted-foreground';
const fieldWrapClass = 'flex min-w-0 flex-col gap-1.5';

/** 欄位標題；hint 是旁邊的灰字（選填…） */
export function Field({ label, hint, htmlFor, labelId, children }: {
    label: string; hint?: string; htmlFor?: string; labelId?: string; children: ReactNode;
}) {
    const content = <>{label}{hint && <span className={cn(hintClass, 'ml-2')}>{hint}</span>}</>;
    return (
        <div className={fieldWrapClass} {...(labelId ? { role: 'group', 'aria-labelledby': labelId } : {})}>
            {htmlFor
                ? <label htmlFor={htmlFor} className={fieldLabelClass}>{content}</label>
                : <span id={labelId} className={fieldLabelClass}>{content}</span>}
            {children}
        </div>
    );
}

/** 區域小籤。單選與複選共用：由呼叫端決定按下去怎麼改 selected */
export function AreaChips({ selected, onToggle }: { selected: readonly FeedbackArea[]; onToggle: (area: FeedbackArea) => void }) {
    const { t } = useTranslation('feedback');
    return (
        <div className="flex flex-wrap gap-2">
            {FEEDBACK_AREAS.map((area) => (
                <button key={area} type="button" aria-pressed={selected.includes(area)} onClick={() => onToggle(area)} className={chipClass(selected.includes(area))}>
                    {t(`area.${area}`)}
                </button>
            ))}
        </div>
    );
}

export function TextField({ id, label, hint, value, onChange, placeholder, maxLength, rows, counter }: {
    id: string; label: string; hint?: string; value: string; onChange: (v: string) => void;
    placeholder?: string; maxLength: number; rows: number; counter?: boolean;
}) {
    return (
        <Field label={label} hint={hint} htmlFor={id}>
            <Textarea
                id={id}
                value={value}
                maxLength={maxLength}
                rows={rows}
                placeholder={placeholder}
                onChange={(e) => onChange(e.target.value)}
                className={cn(fieldClass, rows > 2 ? 'min-h-24' : 'min-h-16')}
            />
            {counter && <span className={cn(hintClass, 'text-right tabular-nums')}>{value.length} / {maxLength}</span>}
        </Field>
    );
}

/** 1～5 分；不預選，再按一次同一個分數取消 */
export function RatingPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
    const { t } = useTranslation('feedback');
    return (
        // 手機：兩端的說明放在分數下面（長一點的語言排同一行會把其中一邊擠到下一行）
        <div className="grid w-fit grid-cols-2 items-center gap-x-3 gap-y-1.5 sm:flex sm:w-auto sm:flex-wrap">
            <span className={cn(hintClass, 'row-start-2')}>{t('ratingLow')}</span>
            <div role="group" aria-label={t('ratingGroup')} className="col-span-2 row-start-1 flex gap-1.5">
                {FEEDBACK_RATINGS.map((n) => (
                    <button
                        key={n}
                        type="button"
                        aria-pressed={value === n}
                        onClick={() => onChange(value === n ? 0 : n)}
                        className={cn(chipClass(value === n), 'size-10 justify-center px-0 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
                    >
                        {n}
                    </button>
                ))}
            </div>
            <span className={cn(hintClass, 'row-start-2 text-right')}>{t('ratingHigh')}</span>
        </div>
    );
}

export function PublishRow({ checked, locked, description, onChange }: {
    checked: boolean; locked: boolean; description: string; onChange: (v: boolean) => void;
}) {
    const { t } = useTranslation('feedback');
    return (
        <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-3">
            <span className="min-w-0 flex-1">
                <label htmlFor="feedback-publish" className={cn(fieldLabelClass, 'block')}>{t('publishLabel')}</label>
                <span id="feedback-publish-desc" className="block text-xs leading-relaxed text-muted-foreground">{description}</span>
            </span>
            <Switch id="feedback-publish" checked={checked} disabled={locked} onCheckedChange={onChange} aria-describedby="feedback-publish-desc" />
        </div>
    );
}

/** 展開列（會一起送出的資訊、順便回答一題） */
export function Disclosure({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
    const [open, setOpen] = useState(false);
    const Chevron = open ? ChevronUp : ChevronDown;
    return (
        <div className="flex flex-col">
            <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen((v) => !v)}
                className={cn(fieldLabelClass, 'flex min-h-9 items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
            >
                {title}{' '}
                <span className={hintClass}>{hint}</span>
                <Chevron className="ml-auto size-4 text-muted-foreground" aria-hidden="true" />
            </button>
            {open && <div className="pb-1 pt-1.5">{children}</div>}
        </div>
    );
}

export type FeedbackContextInfo = Pick<FeedbackPayload, 'userAgent' | 'screenResolution' | 'windowSize' | 'theme' | 'version' | 'page' | 'canvasSummary'>;

/** 展開後列出實際會送出的值 */
export function ContextList({ info }: { info: FeedbackContextInfo }) {
    const { t } = useTranslation('feedback');
    const canvas = parseCanvasSummary(info.canvasSummary);
    const rows: Array<[string, string]> = [
        [t('context.version'), info.version],
        [t('context.page'), t(`page.${feedbackPageGroup(info.page)}`)],
        [t('context.canvas'), canvas ? t('context.canvasValue', { count: canvas.total, parts: canvas.parts.join(t('context.separator')) }) : t('context.noStreams')],
        [t('context.account'), t('context.accountValue')],
        [t('context.browser'), describeBrowser(info.userAgent)],
        [t('context.window'), `${info.windowSize.replace('x', '×')}／${info.screenResolution.replace('x', '×')}`],
        [t('context.theme'), t(info.theme === 'light' ? 'context.themeLight' : 'context.themeDark')],
    ];
    return (
        <>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-xs leading-5">
                {rows.map(([k, v]) => (
                    <div key={k} className="contents">
                        <dt className="text-muted-foreground">{k}</dt>
                        <dd className="break-words text-foreground">{v}</dd>
                    </div>
                ))}
            </dl>
            <p className={cn(hintClass, 'mt-2')}>{t('context.note')}</p>
        </>
    );
}

/** 選到有「公開且未解決」已知問題的區域時先提示，省一次重複回報 */
export function KnownIssueHint({ area, onFollow }: { area: FeedbackArea; onFollow: () => void }) {
    const { t } = useTranslation('feedback');
    const issue = useOpenIssues().find((i) => issueMatchesArea(i.areas, area));
    // live region 要一直在畫面上，內容出現時螢幕閱讀器才會唸
    return (
        <div role="status" className="empty:hidden">
            {issue && (
                <div className="flex flex-wrap items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-[13px] leading-5">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    <span className="min-w-0 flex-1 break-words">
                        <span className="block font-medium">{t('knownTitle', { area: t(`area.${area}`) })}</span>
                        <span className="block text-xs text-muted-foreground">{t('knownBody', { title: issue.title })}</span>
                    </span>
                    <RouteLink to="status" onClick={onFollow} className="shrink-0 font-medium text-primary-text underline-offset-2 hover:underline">
                        {t('knownLink')}
                    </RouteLink>
                </div>
            )}
        </div>
    );
}

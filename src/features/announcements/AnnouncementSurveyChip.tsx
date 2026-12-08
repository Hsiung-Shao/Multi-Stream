/**
 * 問卷接收 UI(右下角 chip + 點開 Dialog)
 *
 * Lifecycle:
 *   - chip 永久顯示(直到 LocalStorage voted 或 dismissed)
 *   - 點 chip → 開 Dialog,動態 render 各題
 *   - submit 成功 → Dialog 顯示「謝謝填寫」,寫 voted flag,chip 消失
 *
 * 題型:
 *   single — radio
 *   multi  — checkbox
 *   text   — textarea
 */

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { Dialog, DialogDescription } from '../../components/ui/dialog';
import { AppDialogBody, AppDialogContent, AppDialogFooter, AppDialogHeader } from '../../components/ui/app-dialog';
import { fieldClass, focusBodyOnOpen } from '../../components/ui/app-form';
import { Button } from '../../components/ui/button';
import { cn } from '../../components/ui/utils';
import { Input } from '../../components/ui/input';
import { RadioGroup, RadioGroupItem } from '../../components/ui/radio-group';
import { Checkbox } from '../../components/ui/checkbox';
import { Textarea } from '../../components/ui/textarea';
import { Label } from '../../components/ui/label';
import { setFlag } from './storage';
import { getOrCreateDeviceId } from './deviceId';
import { submitAnnouncementResponse } from './api';
import type { Announcement, SurveyChoiceItem, SurveyPayload, SurveyQuestion } from './types';

interface Props {
    announcement: Announcement;
    onDismiss: () => void;
    /** admin 發布預覽模式:不打 API、不寫 LocalStorage flag(送出直接顯示「謝謝填寫」) */
    preview?: boolean;
    /** chip 定位 class(admin 預覽改為 inline 渲染時注入;前台維持右下角 fixed) */
    chipClassName?: string;
}

/** 前台 chip 預設定位:右下角 floating — 不擋 FeedbackFAB(FAB 在 right-6 bottom-6,這個放 right-4 bottom-20 上方) */
const DEFAULT_CHIP_POSITION = 'fixed bottom-20 right-4 z-40';

function isSurveyPayload(p: unknown): p is SurveyPayload {
    if (!p || typeof p !== 'object') return false;
    const qs = (p as { questions?: unknown }).questions;
    if (!Array.isArray(qs)) return false;
    return qs.every(
        (q) =>
            q &&
            typeof (q as { id?: unknown }).id === 'string' &&
            ['single', 'multi', 'text'].includes((q as { type?: string }).type ?? ''),
    );
}

type AnswerMap = Record<string, string[] | string>; // qId → option_ids[] 或 text

const optionRowClass = 'flex min-h-9 cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1 hover:bg-muted';

const TEXT_MAX_LEN = 2000;
const OTHER_TEXT_MAX_LEN = 500; // 對齊 functions/lib/announcements.js OTHER_TEXT_MAX_LEN

export function AnnouncementSurveyChip({
    announcement,
    onDismiss,
    preview = false,
    chipClassName = DEFAULT_CHIP_POSITION,
}: Props) {
    const { t } = useTranslation('announcements');
    const payload = isSurveyPayload(announcement.payload) ? announcement.payload : null;
    const questions = useMemo<SurveyQuestion[]>(() => payload?.questions ?? [], [payload]);

    const [open, setOpen] = useState(false);
    const [answers, setAnswers] = useState<AnswerMap>({});
    // qId → 「其他」選項的自由填寫文字(僅在該題勾選 is_other 選項時使用/送出)
    const [otherTexts, setOtherTexts] = useState<Record<string, string>>({});
    const [submitting, setSubmitting] = useState(false);
    const [done, setDone] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    if (!payload || questions.length === 0) {
        // payload 壞掉 — 連 chip 都不顯示(避免 user 點下去開空 Dialog)
        return null;
    }

    const setSingle = (qId: string, optionId: string) => {
        setAnswers((prev) => ({ ...prev, [qId]: [optionId] }));
    };

    const toggleMulti = (qId: string, optionId: string) => {
        setAnswers((prev) => {
            const cur = Array.isArray(prev[qId]) ? (prev[qId] as string[]) : [];
            const next = cur.includes(optionId)
                ? cur.filter((x) => x !== optionId)
                : [...cur, optionId];
            return { ...prev, [qId]: next };
        });
    };

    const setText = (qId: string, text: string) => {
        setAnswers((prev) => ({ ...prev, [qId]: text.slice(0, TEXT_MAX_LEN) }));
    };

    const setOtherText = (qId: string, text: string) => {
        setOtherTexts((prev) => ({ ...prev, [qId]: text.slice(0, OTHER_TEXT_MAX_LEN) }));
    };

    /** 「其他」自由填寫輸入框(single/multi 共用;不 autoFocus,避免鍵盤導航掃過選項時被搶焦點) */
    const renderOtherInput = (qId: string) => (
        <Input
            placeholder={t('survey.otherPlaceholder', '請說明…')}
            value={otherTexts[qId] ?? ''}
            onChange={(e) => setOtherText(qId, e.target.value)}
            maxLength={OTHER_TEXT_MAX_LEN}
            className={cn(fieldClass, 'h-9')}
        />
    );

    /** 該題被勾選的選項中,是否包含 is_other 選項(=== true 對齊後端嚴格判斷) */
    const isOtherSelected = (q: SurveyQuestion): boolean => {
        const a = answers[q.id];
        if (!Array.isArray(a)) return false;
        return (q.options ?? []).some((opt) => opt.is_other === true && a.includes(opt.id));
    };

    /** 全部題目至少要有一個有效答案才允許送出;勾了「其他」則必須填文字 */
    const canSubmit = useMemo(() => {
        for (const q of questions) {
            const a = answers[q.id];
            if (q.type === 'text') {
                if (typeof a !== 'string' || a.trim().length === 0) return false;
            } else {
                if (!Array.isArray(a) || a.length === 0) return false;
                if (isOtherSelected(q) && !(otherTexts[q.id] ?? '').trim()) return false;
            }
        }
        return true;
        // isOtherSelected 是元件內穩定的純函式（只讀取參數與 answers），其值變化已由 answers 依賴涵蓋；
        // 列入 deps 會因每次 render 產生新 function reference 而讓 memo 失效，故略過此警告。
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [questions, answers, otherTexts]);

    const handleSubmit = async () => {
        if (!canSubmit || submitting) return;

        // 預覽模式:不打 API、不寫 flag,直接展示「謝謝填寫」狀態
        if (preview) {
            setDone(true);
            return;
        }

        setSubmitting(true);
        setErrorMsg(null);

        // 組 backend 期望的 choices array
        const choices: SurveyChoiceItem[] = [];
        for (const q of questions) {
            const a = answers[q.id];
            if (q.type === 'text' && typeof a === 'string') {
                choices.push({ question_id: q.id, text: a.trim() });
            } else if ((q.type === 'single' || q.type === 'multi') && Array.isArray(a)) {
                const item: SurveyChoiceItem = { question_id: q.id, option_ids: a };
                if (isOtherSelected(q)) {
                    item.other_text = (otherTexts[q.id] ?? '').trim();
                }
                choices.push(item);
            }
        }

        const deviceId = getOrCreateDeviceId();
        const result = await submitAnnouncementResponse({
            announcement_id: announcement.id,
            kind: 'survey',
            choices,
            device_id: deviceId,
        });
        setSubmitting(false);

        // 送出成功與 backend 認定已回應(already_responded)都視為完成
        if (result.ok || ('reason' in result && result.reason === 'already_responded')) {
            setFlag('voted', announcement.id);
            setDone(true);
            return;
        }
        setErrorMsg(t('survey.submitError', '送出失敗,請稍後再試'));
    };

    const handleOpenChange = (next: boolean) => {
        setOpen(next);
        if (!next && done) {
            // 已完成 → 通知 provider 把 chip 收掉
            onDismiss();
        }
    };

    const dismissChip = () => {
        // 預覽模式不寫 flag
        if (!preview) setFlag('dismissed', announcement.id);
        onDismiss();
    };

    return (
        <>
            {/* 開啟與「不再顯示」是兩顆並排的按鈕（按鈕裡不能再包按鈕） */}
            <div className={`${chipClassName} inline-flex h-10 w-fit max-w-[calc(100vw-2rem)] items-center rounded-full border border-border bg-card pr-1 text-[13px] text-foreground shadow-lg`}>
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="h-full min-w-0 truncate rounded-full pl-4 pr-2 hover:text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={announcement.title}
                >
                    {t('survey.openButton', '我們有問題想問你')}
                </button>
                <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 rounded-full text-muted-foreground"
                    aria-label={t('dontShowAgain', '不再顯示')}
                    title={t('dontShowAgain', '不再顯示')}
                    onClick={dismissChip}
                >
                    <X className="size-3.5" />
                </Button>
            </div>

            <Dialog open={open} onOpenChange={handleOpenChange}>
                <AppDialogContent
                    className="sm:max-w-[480px]"
                    onOpenAutoFocus={focusBodyOnOpen}
                    {...(announcement.body && !done ? {} : { 'aria-describedby': undefined })}
                >
                    {/* 填完後只剩「謝謝填寫」與關閉 */}
                    <AppDialogHeader title={done ? t('survey.thanks', '謝謝填寫') : announcement.title} />

                    {!done && (
                        <AppDialogBody>
                            {/* 內文放在捲動區:標題列不可捲,長內文放那裡會把題目擠到看不見 */}
                            {announcement.body && (
                                <DialogDescription className="whitespace-pre-line break-words text-[13px]">
                                    {announcement.body}
                                </DialogDescription>
                            )}
                            <div className="flex flex-col gap-5">
                                {questions.map((q, idx) => {
                                    const qid = `survey-${announcement.id}-${q.id}`;
                                    return (
                                        <div key={q.id} className="flex flex-col gap-2">
                                            <Label htmlFor={qid} className="flex flex-col items-start gap-1 text-[13px] leading-5">
                                                <span className="text-xs font-normal text-muted-foreground">
                                                    {t('survey.questionCount', '第 {{current}} / {{total}} 題', {
                                                        current: idx + 1,
                                                        total: questions.length,
                                                    })}
                                                </span>
                                                <span className="break-words">{q.label}</span>
                                            </Label>

                                            {q.type === 'text' && (
                                                <Textarea
                                                    className={fieldClass}
                                                    id={qid}
                                                    placeholder={t('survey.textPlaceholder', '請在此輸入你的回答…')}
                                                    value={typeof answers[q.id] === 'string' ? (answers[q.id] as string) : ''}
                                                    onChange={(e) => setText(q.id, e.target.value)}
                                                    maxLength={TEXT_MAX_LEN}
                                                    rows={3}
                                                />
                                            )}

                                            {q.type === 'single' && (
                                                <RadioGroup
                                                    value={
                                                        Array.isArray(answers[q.id]) && (answers[q.id] as string[]).length > 0
                                                            ? (answers[q.id] as string[])[0]
                                                            : ''
                                                    }
                                                    onValueChange={(v: string) => setSingle(q.id, v)}
                                                    className="grid grid-cols-1 gap-0.5"
                                                >
                                                    {(q.options ?? []).map((opt) => {
                                                        const oid = `${qid}-${opt.id}`;
                                                        const selected =
                                                            Array.isArray(answers[q.id]) &&
                                                            (answers[q.id] as string[]).includes(opt.id);
                                                        return (
                                                            <div key={opt.id} className="grid gap-1.5">
                                                                <label
                                                                    htmlFor={oid}
                                                                    className={optionRowClass}
                                                                >
                                                                    <RadioGroupItem value={opt.id} id={oid} className="data-[state=checked]:border-primary" />
                                                                    <span className="min-w-0 break-words text-[13px]">{opt.label}</span>
                                                                </label>
                                                                {opt.is_other === true && selected && renderOtherInput(q.id)}
                                                            </div>
                                                        );
                                                    })}
                                                </RadioGroup>
                                            )}

                                            {q.type === 'multi' && (
                                                <div className="grid grid-cols-1 gap-0.5">
                                                    {(q.options ?? []).map((opt) => {
                                                        const checked =
                                                            Array.isArray(answers[q.id]) &&
                                                            (answers[q.id] as string[]).includes(opt.id);
                                                        const oid = `${qid}-${opt.id}`;
                                                        return (
                                                            <div key={opt.id} className="grid gap-1.5">
                                                                <label
                                                                    htmlFor={oid}
                                                                    className={optionRowClass}
                                                                >
                                                                    <Checkbox
                                                                        id={oid}
                                                                        checked={checked}
                                                                        onCheckedChange={() => toggleMulti(q.id, opt.id)}
                                                                    />
                                                                    <span className="min-w-0 break-words text-[13px]">{opt.label}</span>
                                                                </label>
                                                                {opt.is_other === true && checked && renderOtherInput(q.id)}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </AppDialogBody>
                    )}

                    {/* 提示/錯誤放捲動區外(按鈕列上方),送出失敗時使用者一定看得到 */}
                    {!done && (errorMsg || !canSubmit) && (
                        <div className="flex shrink-0 flex-col gap-1 px-5 pt-3">
                            {errorMsg && (
                                <p className="text-[13px] text-red-600 dark:text-red-400" role="alert">
                                    {errorMsg}
                                </p>
                            )}
                            {!canSubmit && (
                                <p className="text-xs text-muted-foreground">
                                    {t('survey.requiredHint', '請完成所有題目後再送出')}
                                </p>
                            )}
                        </div>
                    )}
                    <AppDialogFooter>
                        {done ? (
                            <Button size="sm" className="text-[13px]" onClick={() => handleOpenChange(false)}>
                                {t('close', '關閉')}
                            </Button>
                        ) : (
                            <>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="text-[13px]"
                                    onClick={() => handleOpenChange(false)}
                                    disabled={submitting}
                                >
                                    {t('cancel', '取消')}
                                </Button>
                                <Button size="sm" className="text-[13px]" onClick={handleSubmit} disabled={!canSubmit || submitting}>
                                    {submitting ? t('loading', '處理中…') : t('submit', '送出')}
                                </Button>
                            </>
                        )}
                    </AppDialogFooter>
                </AppDialogContent>
            </Dialog>
        </>
    );
}

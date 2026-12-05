/**
 * 回饋詳情 Sheet:內容 + 各類型自己的欄位 + 送出時的狀況 + 系統資訊 + 管理(狀態/備註/刪除/建立已知問題)。
 * 樣式全走語意 token;Portal 元件(Select/AlertDialog)不做手動覆寫,
 * 由 documentElement 的 .dark(admin 強制)保證一致。
 */

import { useEffect, useState } from 'react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '../../../components/ui/sheet';
import { Button } from '../../../components/ui/button';
import { Textarea } from '../../../components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '../../../components/ui/alert-dialog';
import { ScrollArea } from '../../../components/ui/scroll-area';
import { Trash2, Save, Loader2, Monitor, Globe, Moon, Activity } from 'lucide-react';
import type { FeedbackRecord, SelectableFeedbackStatus } from '../types';
import { useUpdateFeedback, useDeleteFeedback } from '../hooks/useFeedbacks';
import {
    TYPE_CONFIG, STATUS_CONFIG, STATUS_OPTIONS, FREQUENCY_LABEL, SOURCE_LABEL, NO_TEXT_LABEL,
    areaLabel, canvasText, labelOf, normalizeFeedbackStatus, pageLabel, stars,
} from './feedbackConfig';
import { SentimentTags } from './FeedbackTags';
import { describeBrowser } from '../../feedback/feedbackContext';
import { issueAreasFor } from '../../feedback/feedbackFields';
import { KnownIssueEditDialog } from './KnownIssueEditDialog';

/** 與 functions/lib/feedback-public.js 的 FEEDBACK_PUBLIC_DAYS 對齊：超過這個天數就不在公開頁 */
const FEEDBACK_PUBLIC_DAYS = 30;
/** 與 FEEDBACK_PUBLIC_LIMIT 對齊：公開頁最多列幾筆（不精算這筆排第幾，只提醒） */
const FEEDBACK_PUBLIC_LIMIT = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 這筆回報目前在 /status 的公開狀態（以「已儲存」的 status 判斷，不看下拉選單尚未儲存的值）
 * 規則見 functions/lib/feedback-public.js：public_notice、有文字、已讀以上且未封存、近 30 天
 */
function publicHint(record: FeedbackRecord, now: number): string {
    if (!record.content?.trim()) return '沒有文字，這筆不會出現在 /status。';
    if (!record.public_notice) return '送出時尚未告知會公開，或使用者沒有開公開：這筆不會出現在 /status。';
    const saved = normalizeFeedbackStatus(record.status);
    if (saved === 'archived') return '已封存：不會出現在公開的 /status。';
    const created = Date.parse(record.created_at);
    if (Number.isFinite(created) && now - created > FEEDBACK_PUBLIC_DAYS * DAY_MS) return `超過 ${FEEDBACK_PUBLIC_DAYS} 天，已不在公開頁 /status。`;
    const scoresPrivate = record.feedback_type === 'experience' ? '分數和勾選的地方不公開。' : '';
    if (saved === 'unread') return `未讀不會公開。改成「已讀」以上並儲存後，內容、狀態與日期會出現在 /status。${scoresPrivate}自動遮蔽只擋明確的 email、網址、電話與帳號格式，標「已讀」前請自己確認內容沒有個資（姓名、帳號、地址）、廣告或辱罵；不適合公開請改成「封存」。`;
    return `內容、狀態與日期已公開在 /status（聯絡資訊會盡量自動隱藏，但不保證全部擋下）。${scoresPrivate}公開頁只顯示最近 ${FEEDBACK_PUBLIC_LIMIT} 筆，較舊的可能被擠出。不適合公開請改成「封存」。`;
}

const USAGE_TIME_LABELS: Record<string, string> = {
    morning: '早上', afternoon: '下午', evening: '晚上', lateNight: '深夜',
};

const USAGE_DURATION_LABELS: Record<string, string> = {
    firstTime: '首次', oneWeek: '< 1 週', oneMonth: '< 1 月', halfYear: '< 半年', yearPlus: '1 年+',
};

const THEME_LABELS: Record<string, string> = { dark: '深色', light: '淺色', system: '跟隨系統' };

interface FeedbackDetailProps {
    record: FeedbackRecord | null;
    open: boolean;
    onClose: () => void;
}

export function FeedbackDetail({ record, open, onClose }: FeedbackDetailProps) {
    // 下拉選單用的狀態；舊值 processed 正規化成 fixed（選單不提供 processed）
    const [status, setStatus] = useState<SelectableFeedbackStatus>('unread');
    const [notes, setNotes] = useState('');
    const updateMutation = useUpdateFeedback();
    const deleteMutation = useDeleteFeedback();
    // 從回饋建立公開的已知問題：只開空白表單，不帶入使用者原文（可能含個資）
    const [issueOpen, setIssueOpen] = useState(false);

    // Sync local state when record changes
    useEffect(() => {
        if (record && open) {
            setStatus(normalizeFeedbackStatus(record.status));
            setNotes(record.admin_notes ?? '');
        }
        // 換記錄或 Sheet 開關時，關掉上一筆開著的「建立已知問題」對話框
        setIssueOpen(false);
        // record 物件每次查詢是新 reference,以 id 判斷是否換了記錄
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [record?.id, open]);

    const handleSave = () => {
        if (!record) return;
        updateMutation.mutate({
            id: record.id,
            updates: { status, admin_notes: notes || null },
        }, { onSuccess: onClose });
    };

    const handleDelete = () => {
        if (!record) return;
        deleteMutation.mutate(record.id, { onSuccess: onClose });
    };

    if (!record) return null;

    const typeConf = TYPE_CONFIG[record.feedback_type] || TYPE_CONFIG.other;
    const TypeIcon = typeConf.icon;
    const statusChanged = status !== normalizeFeedbackStatus(record.status);
    const hasChanged = statusChanged || (notes || '') !== (record.admin_notes || '');
    const isExperience = record.feedback_type === 'experience';
    const hasText = !!record.content?.trim();
    const canvas = canvasText(record);
    // 舊表單的問卷欄位（新表單的使用體驗另有自己的卡片）
    const hasSurvey = !isExperience && !!(record.source || record.usage_time?.length || record.usage_duration || record.rating != null || record.nps_score != null);
    const screenLine = [
        record.screen_resolution && `螢幕 ${record.screen_resolution.replace('x', '×')}`,
        record.window_size && `視窗 ${record.window_size.replace('x', '×')}`,
    ].filter(Boolean).join('・');
    const themeLine = [
        record.theme && labelOf(THEME_LABELS, record.theme),
        record.app_version && `v${record.app_version}`,
    ].filter(Boolean).join('・');
    // 建立已知問題只帶影響範圍：使用體驗帶「卡住」的地方，問題回報帶發生的地方
    const issueAreas = isExperience ? record.stuck_areas ?? [] : issueAreasFor(record.area);

    return (
        <Sheet open={open} onOpenChange={(isOpen: boolean) => { if (!isOpen) onClose(); }}>
            <SheetContent className="w-full sm:max-w-[480px] p-0 flex flex-col overflow-hidden gap-0">
                <SheetHeader className="px-5 pt-5 pb-4 border-b border-border">
                    <SheetTitle className="flex items-center gap-2.5 pr-7">
                        <div className={`w-7 h-7 rounded-md flex items-center justify-center bg-muted ${typeConf.color}`}>
                            <TypeIcon className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-[14px] font-medium">{typeConf.label}</span>
                        <span className="text-[11px] text-muted-foreground font-normal ml-auto">
                            {new Date(record.created_at).toLocaleString('zh-TW')}
                        </span>
                    </SheetTitle>
                </SheetHeader>

                <ScrollArea className="flex-1 min-h-0">
                    <div className="px-5 py-4 space-y-5">
                        {/* Content */}
                        <div>
                            <p className={`text-[13px] leading-[1.7] whitespace-pre-wrap break-words ${hasText ? 'text-foreground' : 'text-muted-foreground'}`}>
                                {hasText ? record.content : NO_TEXT_LABEL}
                            </p>
                        </div>

                        {record.feedback_type === 'bug' && (record.area || record.frequency) && (
                            <Card title="回報分類">
                                <InfoGrid>
                                    <InfoItem label="地方" value={record.area ? areaLabel(record.area) : '沒有選'} />
                                    <InfoItem label="多常發生" value={record.frequency ? FREQUENCY_LABEL[record.frequency] : '沒有選'} />
                                </InfoGrid>
                            </Card>
                        )}

                        {isExperience && (
                            <Card title="使用體驗">
                                <InfoGrid>
                                    {record.rating != null && <InfoItem label="滿意度" value={stars(record.rating)} />}
                                    {record.source && <InfoItem label="怎麼知道本站" value={labelOf(SOURCE_LABEL, record.source)} />}
                                </InfoGrid>
                                <div className="flex flex-wrap gap-1.5 empty:hidden">
                                    <SentimentTags record={record} />
                                </div>
                            </Card>
                        )}

                        {record.use_case && (
                            <Card title="什麼時候會用到">
                                <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">{record.use_case}</p>
                            </Card>
                        )}

                        {(record.page || canvas) && (
                            <Card title="送出時的狀況">
                                <InfoGrid>
                                    {record.page && <InfoItem label="目前頁面" value={pageLabel(record.page)} />}
                                    {canvas && <InfoItem label="畫布內容" value={canvas} />}
                                    <InfoItem label="帳號" value={record.user_id ? '已登入' : '匿名'} />
                                </InfoGrid>
                            </Card>
                        )}

                        {hasSurvey && (
                            <Card title="問卷數據">
                                <InfoGrid>
                                    {record.source && <InfoItem label="來源" value={labelOf(SOURCE_LABEL, record.source)} />}
                                    {!!record.usage_time?.length && (
                                        <InfoItem label="使用時段" value={record.usage_time.map(t => labelOf(USAGE_TIME_LABELS, t)).join('、')} />
                                    )}
                                    {record.usage_duration && (
                                        <InfoItem label="使用時長" value={labelOf(USAGE_DURATION_LABELS, record.usage_duration)} />
                                    )}
                                    {record.rating != null && <InfoItem label="滿意度" value={stars(record.rating)} />}
                                    {record.nps_score != null && <InfoItem label="NPS" value={`${record.nps_score} / 10`} />}
                                </InfoGrid>
                            </Card>
                        )}

                        {(record.user_agent || screenLine || themeLine) && (
                            <Card title="系統資訊">
                                {record.user_agent && <SysItem icon={Globe} value={describeBrowser(record.user_agent)} />}
                                {screenLine && <SysItem icon={Monitor} value={screenLine} />}
                                {themeLine && <SysItem icon={Moon} value={themeLine} />}
                                {record.user_agent && (
                                    <details className="text-[11px] text-muted-foreground">
                                        <summary className="cursor-pointer">完整 user agent</summary>
                                        <p className="mt-1 break-all leading-relaxed">{record.user_agent}</p>
                                    </details>
                                )}
                            </Card>
                        )}

                        {/* Management section */}
                        <div className="space-y-3 pt-1">
                            <h4 className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">管理</h4>

                            <div className="space-y-1.5">
                                <label className="text-[12px] text-muted-foreground">狀態</label>
                                <Select value={status} onValueChange={(v: string) => setStatus(v as SelectableFeedbackStatus)}>
                                    <SelectTrigger className="h-9 text-[13px] rounded-lg w-full">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {STATUS_OPTIONS.map((value) => (
                                            <SelectItem key={value} value={value} className="text-[13px]">{STATUS_CONFIG[value].label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                {/* 公開提示以已儲存的狀態判斷；下拉改了但還沒存時註明儲存後才生效 */}
                                <p data-testid="feedback-public-hint" className="text-[11.5px] leading-relaxed text-muted-foreground">
                                    {publicHint(record, Date.now())}
                                    {statusChanged && ' 狀態變更要按「儲存變更」後才生效。'}
                                </p>
                                {issueAreas.length > 0 && (
                                    <p className="text-[11.5px] leading-relaxed text-muted-foreground">
                                        「建立已知問題」會帶入影響範圍「{issueAreas.map(areaLabel).join('、')}」，不帶使用者原文。
                                    </p>
                                )}
                            </div>

                            <div className="space-y-1.5">
                                <label className="text-[12px] text-muted-foreground">備註</label>
                                <Textarea
                                    value={notes}
                                    onChange={e => setNotes(e.target.value)}
                                    placeholder="新增備註..."
                                    className="min-h-[72px] text-[13px] rounded-lg resize-none"
                                />
                            </div>
                        </div>
                    </div>
                </ScrollArea>

                {/* Fixed bottom action bar */}
                <div className="border-t border-border px-5 py-3.5 flex items-center gap-2 bg-background">
                    <Button
                        onClick={handleSave}
                        disabled={updateMutation.isPending || !hasChanged}
                        className="flex-1 h-9 rounded-lg text-[13px] font-medium"
                    >
                        {updateMutation.isPending ? (
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                        ) : (
                            <Save className="w-3.5 h-3.5 mr-1.5" />
                        )}
                        儲存變更
                    </Button>

                    <Button
                        type="button"
                        variant="outline"
                        aria-label="建立公開的已知問題"
                        onClick={() => setIssueOpen(true)}
                        className="h-9 rounded-lg px-3 text-[13px]"
                    >
                        <Activity className="w-3.5 h-3.5" />
                        建立已知問題
                    </Button>

                    <AlertDialog>
                        <AlertDialogTrigger asChild>
                            <button type="button" className="h-9 px-3 flex items-center justify-center gap-1.5 rounded-lg border border-border text-[13px] text-muted-foreground hover:text-destructive hover:border-destructive/30 hover:bg-destructive/10 transition-all">
                                <Trash2 className="w-3.5 h-3.5" />
                                刪除
                            </button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="max-w-[360px]">
                            <AlertDialogHeader>
                                <AlertDialogTitle className="text-[15px]">刪除此回饋？</AlertDialogTitle>
                                <AlertDialogDescription className="text-[13px]">
                                    此操作無法復原。
                                </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter className="gap-2">
                                <AlertDialogCancel className="h-8 text-[13px]">
                                    取消
                                </AlertDialogCancel>
                                <AlertDialogAction
                                    onClick={handleDelete}
                                    className="h-8 bg-destructive hover:bg-destructive/90 text-white text-[13px]"
                                >
                                    {deleteMutation.isPending ? '刪除中...' : '刪除'}
                                </AlertDialogAction>
                            </AlertDialogFooter>
                        </AlertDialogContent>
                    </AlertDialog>
                </div>
            </SheetContent>
            <KnownIssueEditDialog open={issueOpen} onOpenChange={setIssueOpen} target={null} initialAreas={issueAreas} />
        </Sheet>
    );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <div className="rounded-lg bg-card border border-border p-3.5 space-y-2.5">
            <h4 className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{title}</h4>
            {children}
        </div>
    );
}

function InfoGrid({ children }: { children: React.ReactNode }) {
    return <dl className="grid grid-cols-2 gap-x-4 gap-y-2">{children}</dl>;
}

function InfoItem({ label, value }: { label: string; value: string }) {
    return (
        <div>
            <dt className="text-[11px] text-muted-foreground">{label}</dt>
            <dd className="text-[12px] text-foreground mt-0.5 break-words">{value}</dd>
        </div>
    );
}

function SysItem({ icon: Icon, value }: { icon: typeof Globe; value: string }) {
    return (
        <div className="flex items-start gap-2">
            <Icon className="w-3 h-3 text-muted-foreground mt-0.5 flex-shrink-0" />
            <span className="text-[11px] text-muted-foreground break-all leading-relaxed">{value}</span>
        </div>
    );
}

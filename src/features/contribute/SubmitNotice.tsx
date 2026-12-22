// 三種投稿（推薦 VTuber、提供週表、補歌回時間軸）共用的生效說明與成功畫面。

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, ClipboardCheck, Zap } from 'lucide-react';
import { cn } from '../../components/ui/utils';

/** review＝審核後上架；instant＝立即生效 */
export function SubmitEffect({ kind, className }: { kind: 'review' | 'instant'; className?: string }) {
    const { t } = useTranslation('schedule');
    const Icon = kind === 'review' ? ClipboardCheck : Zap;
    return (
        <span
            data-submit-effect={kind}
            className={cn('inline-flex w-fit items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground', className)}
        >
            <Icon size={12} aria-hidden="true" />
            {t(`submitEffect.${kind}`)}
        </span>
    );
}

export function SubmitDone({ title, body, className, children }: { title: string; body: string; className?: string; children: ReactNode }) {
    return (
        <div role="status" className={cn('mx-auto flex max-w-lg flex-col items-center gap-3 rounded-2xl border border-border px-6 py-14 text-center', className)}>
            <CheckCircle2 className="size-10 text-emerald-500" aria-hidden="true" />
            <h2 className="text-xl font-bold">{title}</h2>
            <p className="text-sm text-muted-foreground">{body}</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">{children}</div>
        </div>
    );
}

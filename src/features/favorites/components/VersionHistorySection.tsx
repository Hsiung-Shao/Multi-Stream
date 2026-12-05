import { useTranslation } from 'react-i18next';
import { versionHistoryData } from '../../../config/versionHistoryData';

/** 版本紀錄清單（放在「關於」裡，跟著外層一起捲動） */
export function VersionHistorySection() {
    const { t } = useTranslation(['versionHistory']);
    const tx = t as unknown as (key: string) => string;

    return (
        <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-foreground">
                {tx('versionHistory:title')}
                <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{tx('versionHistory:description')}</span>
            </h3>
            <ol className="divide-y divide-border rounded-xl border border-border bg-card">
                {versionHistoryData.map(v => (
                    <li key={v.version} className="flex flex-col gap-2 p-4">
                        <div className="flex items-baseline gap-3">
                            <h4 className="text-sm font-semibold text-foreground">{v.version}</h4>
                            <span className="text-xs tabular-nums text-muted-foreground">{tx(v.dateKey)}</span>
                        </div>
                        <ul className="flex list-disc flex-col gap-1.5 pl-[18px] text-[13px] leading-relaxed text-muted-foreground">
                            {v.changeKeys.map(key => <li key={key}>{tx(key)}</li>)}
                        </ul>
                    </li>
                ))}
            </ol>
        </section>
    );
}

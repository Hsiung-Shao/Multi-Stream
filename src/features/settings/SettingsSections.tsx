import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight } from 'lucide-react';
import { RouteLink } from '../../components/Navigation/RouteLink';
import { ScrollArea } from '../../components/ui/scroll-area';
import { useUIStore } from '../../store/useUIStore';
import { AccountSection } from '../auth/AccountSection';
import { AppearancePane } from './AppearancePane';
import { PlaybackPane } from './PlaybackPane';
import { DataPane } from './DataPane';
import { AboutPane } from './AboutPane';
import { SETTINGS_NAV_KEY, SETTINGS_SECTION_IDS, type ImportSource, type SettingsSectionId } from './settingsCategories';

export { SETTINGS_SECTION_IDS, type SettingsSectionId };

type SettingsSectionsProps =
    | { variant: 'page' }
    | {
        variant: 'modal';
        /** 目前顯示的分類 */
        section?: SettingsSectionId;
        importSource?: ImportSource;
        onImportSource?: (source: ImportSource) => void;
        /** 匯入收藏完成（Twitch、貼上網址） */
        onImported?: () => void;
    };

function SectionBody({ id, variant, importSource, onImportSource, onImported }: {
    id: SettingsSectionId;
    variant: 'modal' | 'page';
    importSource: ImportSource;
    onImportSource: (source: ImportSource) => void;
    onImported?: () => void;
}) {
    switch (id) {
        case 'account':
            return <div className="rounded-xl border border-border bg-card p-5"><AccountSection /></div>;
        case 'appearance':
            return <AppearancePane />;
        case 'playback':
            return <PlaybackPane />;
        case 'data':
            // 設定頁一打開五區都在：追蹤清單等使用者按了才抓
            return <DataPane source={importSource} onSource={onImportSource} onImported={onImported} autoLoadFollows={variant === 'modal'} />;
        case 'about':
            return <AboutPane />;
    }
}

/**
 * 全域設定。page＝/settings 獨立頁（五區依序排、文件捲動）；
 * modal＝收藏管理的設定模式（一次一個分類、自己捲動，標題列附「在獨立頁面開啟」：同分頁切過去，會離開畫布）
 */
export function SettingsSections(props: SettingsSectionsProps) {
    const { t } = useTranslation(['favorites', 'common']);
    const tx = t as unknown as (key: string) => string;
    const closeModal = useUIStore(s => s.closeModal);
    const [pageSource, setPageSource] = useState<ImportSource>('twitch');

    if (props.variant === 'page') {
        return (
            <div className="flex flex-col gap-10">
                {SETTINGS_SECTION_IDS.map(id => (
                    <section key={id} id={id} aria-labelledby={`settings-${id}`} className="flex scroll-mt-6 flex-col gap-3">
                        <h2 id={`settings-${id}`} className="text-lg font-medium text-foreground">{tx(SETTINGS_NAV_KEY[id])}</h2>
                        <SectionBody id={id} variant="page" importSource={pageSource} onImportSource={setPageSource} />
                    </section>
                ))}
            </div>
        );
    }

    const { section = 'account', importSource = pageSource, onImportSource = setPageSource, onImported } = props;
    return (
        <div className="flex min-h-0 flex-1 flex-col">
            {/* pr-14：右上角留給視窗的關閉鈕 */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 pb-4 pt-5 pr-14 md:px-8 md:pr-14">
                <h2 id={`settings-${section}`} className="text-xl font-medium text-foreground">{tx(SETTINGS_NAV_KEY[section])}</h2>
                {/* 同分頁切過去（串流留在記憶體，回畫布會接著播）；不開新分頁：兩個分頁會互相覆寫收藏、版面與設定 */}
                <RouteLink
                    to="settings"
                    onClick={() => closeModal('favorites')}
                    title={tx('favorites:settingsPage.open_page_hint')}
                    className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
                >
                    {tx('favorites:settingsPage.open_page')}
                    <ArrowUpRight className="size-3.5" />
                </RouteLink>
            </div>
            {/* key：切換分類時回到最上面 */}
            <ScrollArea key={section} className="min-h-0 flex-1 [&>div>div]:!block">
                <section id={section} aria-labelledby={`settings-${section}`} className="px-4 pb-6 pt-1 md:px-8">
                    <SectionBody id={section} variant="modal" importSource={importSource} onImportSource={onImportSource} onImported={onImported} />
                </section>
            </ScrollArea>
        </div>
    );
}

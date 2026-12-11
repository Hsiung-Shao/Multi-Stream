/**
 * 歌回排行快照：最多人唱過的歌、收錄最多片段的實況主。
 * 資料是 build 時靜態 import 的 JSON（scripts/songs/export-highlights.mjs 產生），預渲染與 client 完全一致，hydrate 安全；
 * 爬蟲不跑 JS 也看得到本站整理的資料。換季手動重跑腳本更新。
 */
import { useTranslation } from 'react-i18next';
import data from '../../../../data/songs-highlights.json';

export function SongsHighlights() {
    const { t } = useTranslation('songs');
    const { totals } = data;
    return (
        <section aria-labelledby="songs-highlights-h" className="border-t border-border pt-6 text-sm">
            <h2 id="songs-highlights-h" className="text-sm font-bold text-foreground">{t('highlights.title')}</h2>
            <p className="mt-1.5 max-w-[680px] leading-relaxed text-muted-foreground">
                {t('highlights.summary', { date: data.generatedAt, streams: totals.streams, singles: totals.singles, segments: totals.segments, songs: totals.songs, vtubers: totals.vtubers })}
            </p>
            <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <div>
                    <h3 className="text-[13px] font-semibold text-foreground">{t('highlights.topSongs')}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">{t('highlights.topSongsNote')}</p>
                    <ol className="mt-2 list-decimal gap-x-8 pl-6 text-[13px] leading-6 marker:text-muted-foreground sm:columns-2">
                        {data.topSongs.map((s, i) => (
                            <li key={`${i}-${s.title}`} className="break-inside-avoid">
                                <span className="text-foreground">{s.title}</span>
                                {s.artist && <span className="text-muted-foreground"> — {s.artist}</span>}
                                <span className="text-muted-foreground">{t('highlights.singerCount', { count: s.singers })}</span>
                            </li>
                        ))}
                    </ol>
                </div>
                <div>
                    <h3 className="text-[13px] font-semibold text-foreground">{t('highlights.topSingers')}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">{t('highlights.topSingersNote')}</p>
                    <ol className="mt-2 list-decimal pl-6 text-[13px] leading-6 marker:text-muted-foreground">
                        {data.topSingers.map((s, i) => (
                            <li key={`${i}-${s.name}`}>
                                <span className="text-foreground">{s.name}</span>
                                <span className="text-muted-foreground">{t('highlights.singerStat', { songs: s.songs, videos: s.videos })}</span>
                            </li>
                        ))}
                    </ol>
                </div>
            </div>
        </section>
    );
}

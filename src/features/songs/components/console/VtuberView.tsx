/**
 * 中欄 VTuber 個人頁：頭像、名稱、「N 首歌・M 場歌回」，分成「歌單」「歌回」兩個分頁（切換用 replace，不新增歷史）。
 *
 * - 歌單：這位唱過的每首歌一列（songsOfVtuber），可依「最新」「最常唱」排序；播放、加入佇列都用這位最新的版本，
 *   「播放：歌名」從這首開始接著播整份歌單（每首各取最新版本）。
 * - 歌單、合唱、歌回都分頁；分頁只決定畫面上列哪幾筆，佇列一律是整份清單。頁碼由頁面保存（返回時還原）。
 * - 歌回：既有目錄卡片的嵌入模式，只列這位的歌回。
 * - 舊格式目錄（沒有歌曲字典）沒有歌單，只顯示歌回、不輸出分頁列。
 * - 合唱（2026-11）：這位以合唱者身分參與的片段；只當合唱者的人只有這一個分頁。
 * - 這組 Tabs 和手機版「瀏覽／正在播放」是兩組獨立的 Radix Tabs，播放器不在任何一組裡。
 */
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Music2, Play } from 'lucide-react';
import { Button } from '../../../../components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../../../components/ui/tabs';
import { cn } from '../../../../components/ui/utils';
import type { SongEntry, SongSegment, SongVideo } from '../../songsSource';
import type { Playlist } from '../../store/usePlaylistStore';
import type { CatalogSort, VtuberSummary } from '../../lib/catalogView';
import { songsOfVtuber, type SongIndex, type SongListSort } from '../../lib/songIndex';
import type { VtuberTab } from '../../lib/songsView';
import { paginate, SONG_ROWS_PAGE_SIZE, type ListPaging } from '../../lib/pagination';
import { Pager } from '../Pager';
import { PlayQueueButtons } from './RowActions';
import { AddToPlaylistMenu } from './AddToPlaylistMenu';
import { CatalogView, type CatalogStatus } from './CatalogView';
import { CatalogPending } from './CatalogPending';
import { formatYmd } from './dateText';
import { PerformersLine } from './Credits';
import { VtuberScheduleCard } from './VtuberScheduleCard';

const SONG_SORTS: SongListSort[] = ['latest', 'count'];
const EMPTY_ENTRIES: SongEntry[] = [];

/** 放在分頁內容最後：內容真的掛上 DOM 時通知頁面（Radix 分頁內容比 value 晚一次 commit 才渲染，捲動還原要等它）。只在掛上時通知一次 */
function PanelMounted({ onMount }: { onMount: () => void }) {
    useLayoutEffect(() => {
        onMount();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- 只關心掛上的那一刻；onMount 由頁面以 useCallback 穩定傳入
    }, []);
    return null;
}

export const VtuberView = memo(function VtuberView({
    vtuberKey, tab, summary, songIndex, status, videos, paging, onPagingChange, sort, onSortChange, playlists, locale, currentCode,
    songSort, onSongSortChange, onPanelMount, onTabChange, onGoList, onPlayEntries, onQueue, onOpenSong, onPlaySong, onPlayAll, onOpenVideo,
    collabs = EMPTY_ENTRIES, onOpenVtuber, catalogVideos,
}: {
    vtuberKey: string;
    tab: VtuberTab;
    /** 左欄清單裡的這位；目錄載入後仍為 undefined＝找不到 */
    summary: VtuberSummary | undefined;
    /** 舊格式目錄為 null：沒有歌單分頁 */
    songIndex: SongIndex | null;
    status: CatalogStatus;
    /** 這位的歌回（已依目錄排序） */
    videos: SongVideo[];
    /** 各分頁的頁碼與歌回類型篩選（由頁面保存） */
    paging: ListPaging;
    onPagingChange: (patch: Partial<ListPaging>) => void;
    sort: CatalogSort;
    onSortChange: (sort: CatalogSort) => void;
    playlists: Playlist[];
    locale: string;
    currentCode: string | null;
    /** 歌單排序（由頁面保存，返回時跟著捲動快照還原） */
    songSort: SongListSort;
    onSongSortChange: (sort: SongListSort) => void;
    /** 分頁內容掛上時呼叫（換分頁的捲動還原） */
    onPanelMount: () => void;
    onTabChange: (tab: VtuberTab) => void;
    onGoList: () => void;
    onPlayEntries: (entries: SongEntry[], startCode?: string) => void;
    onQueue: (segment: SongSegment) => void;
    onOpenSong: (songId: number, from: string | null) => void;
    onPlaySong: (video: SongVideo, segment: SongSegment) => void;
    onPlayAll: (video: SongVideo) => void;
    onOpenVideo: (video: SongVideo) => void;
    /** 這位以合唱者身分參與的片段（collabsOfVtuber）；空陣列時不顯示「合唱」分頁 */
    collabs?: SongEntry[];
    /** 合唱分頁裡點影片歸屬的 VTuber 或其他合唱者，進他的個人頁 */
    onOpenVtuber?: (key: string) => void;
    /** 整份目錄：判斷這位的哪些歌回還沒有時間軸 */
    catalogVideos: SongVideo[];
}) {
    const { t } = useTranslation('songs');
    const rows = useMemo(
        () => (songIndex ? songsOfVtuber(songIndex, vtuberKey, songSort) : []),
        [songIndex, vtuberKey, songSort],
    );
    const latestEntries = useMemo(() => rows.map((r) => r.versions[0]).filter((e): e is SongEntry => !!e), [rows]);
    const songsTopRef = useRef<HTMLDivElement>(null);
    const collabsTopRef = useRef<HTMLDivElement>(null);

    if (!status.loaded) {
        return <CatalogPending isError={status.isError} retrying={status.isFetching} onRetry={status.refetch} />;
    }
    if (!summary) {
        return (
            <div className="flex flex-col items-start gap-4">
                <p className="rounded-xl border border-dashed border-input px-4 py-12 text-center text-sm text-muted-foreground self-stretch">{t('vtuber.notFound')}</p>
                <Button variant="outline" onClick={onGoList}>{t('video.back')}</Button>
            </div>
        );
    }

    const hasSongs = songIndex !== null;
    const songCount = hasSongs ? rows.length : summary.songCount;
    const hasCollabs = collabs.length > 0;
    // 只當合唱者的人（沒有自己的歌回）只有合唱分頁；要求的分頁不存在時退回可用的分頁
    const onlyCollabs = hasCollabs && summary.videoCount === 0;
    let activeTab: VtuberTab = tab;
    if (onlyCollabs) activeTab = 'collabs';
    else if (tab === 'collabs' && !hasCollabs) activeTab = hasSongs ? 'songs' : 'videos';
    else if (tab === 'songs' && !hasSongs) activeTab = 'videos';

    const songsPage = paginate(rows, paging.songs, SONG_ROWS_PAGE_SIZE);
    const collabsPage = paginate(collabs, paging.collabs, SONG_ROWS_PAGE_SIZE);

    const collabsContent = (
        <div ref={collabsTopRef} className="flex flex-col gap-3">
            <div className="flex items-center">
                <Button size="sm" className="ml-auto h-8" onClick={() => onPlayEntries(collabs)} disabled={!hasCollabs}>
                    <Play className="size-3.5" aria-hidden="true" />
                    {t('catalog.playAll')}
                </Button>
            </div>
            <ol className="flex flex-col">
                {collabsPage.items.map((entry) => {
                    const { segment, video } = entry;
                    const isCurrent = segment.code === currentCode;
                    const owner = video.vtuber;
                    const others = segment.performers.filter((p) => p.vtuberId !== summary.id);
                    return (
                        <li
                            key={segment.code}
                            aria-current={isCurrent ? 'true' : undefined}
                            className={cn('flex items-center gap-1 rounded-lg border-t border-border/60 px-2 py-2 first:border-t-0', isCurrent && 'bg-muted')}
                        >
                            <div className="min-w-0 flex-1">
                                <button
                                    type="button"
                                    onClick={() => onOpenVideo(video)}
                                    className={cn('block max-w-full truncate rounded-sm text-left text-sm font-medium hover:text-primary hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', isCurrent && 'text-primary')}
                                >
                                    {segment.title}
                                </button>
                                <p className="truncate text-xs text-muted-foreground">
                                    {[segment.artist, formatYmd(video.streamedAt ? Date.parse(video.streamedAt) : null)].filter(Boolean).join('・')}
                                </p>
                                <PerformersLine
                                    performers={[...(owner ? [{ vtuberId: owner.id || null, name: owner.name }] : []), ...others]}
                                    onOpenVtuber={onOpenVtuber}
                                />
                            </div>
                            <PlayQueueButtons songTitle={segment.title} onPlay={() => onPlayEntries(collabs, segment.code)} onQueue={() => onQueue(segment)} />
                            <AddToPlaylistMenu codes={[segment.code]} playlists={playlists} row />
                        </li>
                    );
                })}
            </ol>
            <Pager page={collabsPage.page} pageCount={collabsPage.pageCount} onPageChange={(page) => onPagingChange({ collabs: page })} anchorRef={collabsTopRef} />
        </div>
    );

    const videosContent = (
        <CatalogView
            status={status}
            videos={videos}
            paging={paging}
            onPagingChange={onPagingChange}
            sort={sort}
            onSortChange={onSortChange}
            playlists={playlists}
            locale={locale}
            onPlaySong={onPlaySong}
            onPlayAll={onPlayAll}
            onQueue={onQueue}
            onOpen={onOpenVideo}
        />
    );

    const songsContent = (
        <div ref={songsTopRef} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
                <div role="group" aria-label={t('catalog.sort.label')} className="inline-flex w-fit rounded-full bg-muted p-0.5">
                    {SONG_SORTS.map((key) => (
                        <Button
                            key={key}
                            type="button"
                            size="sm"
                            variant="ghost"
                            className={cn('h-8 rounded-full px-3.5', songSort === key ? 'bg-foreground text-background hover:bg-foreground/90 hover:text-background' : 'text-foreground/80')}
                            aria-pressed={songSort === key}
                            onClick={() => onSongSortChange(key)}
                        >
                            {key === 'latest' ? t('catalog.sort.latest') : t('vtuber.sort.count')}
                        </Button>
                    ))}
                </div>
                <Button size="sm" className="ml-auto h-8" onClick={() => onPlayEntries(latestEntries)} disabled={latestEntries.length === 0}>
                    <Play className="size-3.5" aria-hidden="true" />
                    {t('catalog.playAll')}
                </Button>
            </div>
            <ol className="flex flex-col">
                {songsPage.items.map((row) => {
                    const latest = row.versions[0];
                    if (!latest) return null;
                    const isCurrent = row.versions.some((e) => e.segment.code === currentCode);
                    const lastSung = formatYmd(row.latestAt);
                    return (
                        <li
                            key={row.song.id}
                            aria-current={isCurrent ? 'true' : undefined}
                            className={cn('flex items-center gap-1 rounded-lg border-t border-border/60 px-2 py-2 first:border-t-0', isCurrent && 'bg-muted')}
                        >
                            <div className="min-w-0 flex-1">
                                <button
                                    type="button"
                                    onClick={() => onOpenSong(row.song.id, vtuberKey)}
                                    className={cn('block max-w-full truncate rounded-sm text-left text-sm font-medium hover:text-primary hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', isCurrent && 'text-primary')}
                                >
                                    {row.song.title}
                                </button>
                                <p className="truncate text-xs text-muted-foreground">
                                    {[
                                        row.song.artist,
                                        t('song.versionCount', { count: row.versions.length }),
                                        lastSung ? t('vtuber.lastSung', { date: lastSung }) : null,
                                    ].filter(Boolean).join('・')}
                                </p>
                            </div>
                            <PlayQueueButtons songTitle={row.song.title} onPlay={() => onPlayEntries(latestEntries, latest.segment.code)} onQueue={() => onQueue(latest.segment)} />
                            <AddToPlaylistMenu codes={[latest.segment.code]} playlists={playlists} row />
                        </li>
                    );
                })}
            </ol>
            <Pager page={songsPage.page} pageCount={songsPage.pageCount} onPageChange={(page) => onPagingChange({ songs: page })} anchorRef={songsTopRef} />
        </div>
    );

    return (
        <article aria-labelledby="songs-vtuber-h" className="flex flex-col gap-5">
            <header className="flex items-end gap-4 sm:gap-6">
                {summary.img ? (
                    <img src={summary.img} alt="" width={168} height={168} className="size-24 shrink-0 rounded-full object-cover sm:size-[168px]" />
                ) : (
                    <span className="flex size-24 shrink-0 items-center justify-center rounded-full bg-muted text-4xl font-black text-primary sm:size-[168px] sm:text-[64px]" aria-hidden="true">
                        {Array.from(summary.name)[0] ?? <Music2 className="size-10 text-muted-foreground" />}
                    </span>
                )}
                <div className="flex min-w-0 flex-col gap-2">
                    <span className="text-xs font-bold text-muted-foreground">{t('nav.vtubers')}</span>
                    <h2 id="songs-vtuber-h" tabIndex={-1} className="text-xl font-black leading-tight focus:outline-none sm:text-[32px] sm:leading-[1.25]">{summary.name}</h2>
                    <p className="text-[13px] text-foreground/80">
                        {t('vtuber.summary', { songs: songCount, videos: summary.videoCount })}
                        {hasCollabs && <>・{t('vtuber.collabSummary', { count: collabs.length })}</>}
                    </p>
                </div>
            </header>

            {summary.id && <VtuberScheduleCard vtuberId={summary.id} catalogVideos={catalogVideos} />}

            {hasSongs || hasCollabs ? (
                <Tabs value={activeTab} onValueChange={(v: string) => onTabChange(v === 'videos' || v === 'collabs' ? v : 'songs')} className="gap-4">
                    <TabsList aria-label={t('vtuber.tabs')} className="h-10 w-fit rounded-full p-1">
                        {hasSongs && !onlyCollabs && <TabsTrigger value="songs" className="rounded-full px-4">{t('vtuber.tab.songs')}</TabsTrigger>}
                        {!onlyCollabs && <TabsTrigger value="videos" className="rounded-full px-4">{t('vtuber.tab.videos')}</TabsTrigger>}
                        {hasCollabs && <TabsTrigger value="collabs" className="rounded-full px-4">{t('vtuber.tab.collabs')}</TabsTrigger>}
                    </TabsList>
                    {hasSongs && !onlyCollabs && (
                        <TabsContent value="songs" data-profile-panel="songs">
                            {songsContent}
                            <PanelMounted onMount={onPanelMount} />
                        </TabsContent>
                    )}
                    {!onlyCollabs && (
                        <TabsContent value="videos" data-profile-panel="videos">
                            {videosContent}
                            <PanelMounted onMount={onPanelMount} />
                        </TabsContent>
                    )}
                    {hasCollabs && (
                        <TabsContent value="collabs" data-profile-panel="collabs">
                            {collabsContent}
                            <PanelMounted onMount={onPanelMount} />
                        </TabsContent>
                    )}
                </Tabs>
            ) : (
                videosContent
            )}
        </article>
    );
});

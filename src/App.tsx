import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode, type ComponentType } from 'react';
import { useIsMobile } from './hooks/useIsMobile';
import { useTranslation } from 'react-i18next';
import { useUIStore, type PageType } from './store/useUIStore';
import { lazyWithPreload } from './utils/lazyWithPreload';
import { PAGE_PATHS, pathToPage, pageToPath, type RoutePage } from './config/routes';
import { splitLangPath, urlLangOf } from '../functions/lib/locale.js';
import { GUIDE_META, GUIDE_SLUGS, guidePath, guideSlugOf, isGuidePage } from './config/guides';
import { isSchedulePersonPage, schedulePersonSlugOf } from './config/schedulePerson';
import { SEO_SITE_URL } from './seo/defaults';
import { graph, breadcrumb, webPage, techArticle, pageUrl, ORG_ID, PERSON_ID, SITE_ID, GUIDES_DATE_MODIFIED, type WebPageType } from './seo/jsonld';
import { GITHUB_URL, X_URL, PATREON_URL, COFFEE_URL, CREATOR_NAME, PERSONAL_SITE_URL } from './config/links';
import { toHtmlLang } from './i18n/i18n';
import { useStreamStore } from './store/useStreamStore';
import { useYouTubeRisk } from './hooks/useYouTubeRisk';
import { useAutoRefresh } from './hooks/useAutoRefresh';
import { useAppInitialization } from './hooks/useAppInitialization';
import { useThemeSystem } from './hooks/useThemeSystem';
import { useRouter } from './hooks/useRouter';
import { RETURN_PAGE_KEY } from './hooks/useTwitchAuth';
import { takeTwitchImportResume } from './features/favorites/twitchImportResume';
import { initGA, logPageView, logEvent } from './utils/analytics';
import { parseShare, SHARE_PARAM } from './utils/shareLink';
import { applyShareLink } from './utils/applyShareLink';
import { parseSongShare, SONG_SHARE_PARAM } from './features/songs/lib/songShareLink';
import { userSegmentationManager } from './utils/userSegmentation';
import { useCanvasRetention } from './hooks/useCanvasRetention';
import { useAppliedTheme } from './hooks/useAppliedTheme';
import { SEO } from './components/SEO'; // Default SEO for App? Or remove?
import { useHotkeys } from './hooks/useHotkeys';
import { useStreamHeartbeat } from './hooks/useStreamHeartbeat';
import type { StreamData } from './utils/streamUtils';
import type { CanvasItem } from './types/canvas';
import { initAuth } from './features/auth/authStore';
import { startCloudSync } from './features/favorites/cloudSync/syncEngine';
// 手機殼層只在手機的畫布／收藏等分頁用到：lazy 載入，桌機與所有預渲染頁都不下載
const MobileApp = lazy(() => import('./components/Mobile/MobileApp').then(module => ({ 'default': module.MobileApp })));

// 兩個少見的彈窗用到彈窗骨架與 ScrollArea：lazy 且要顯示時才掛載，不進首屏 JS。
// 它們是自己跳出來的提醒：chunk 載不到（部署換版後的舊分頁）就當作沒有，不能讓整個 App 白屏
const lazyOptionalDialog = <P extends object>(load: () => Promise<ComponentType<P>>) => lazy(() => load()
  .then(dialog => ({ 'default': dialog }))
  .catch(() => ({ 'default': (() => null) as ComponentType<P> })));
const YouTubeRiskDialog = lazyOptionalDialog(() => import('./components/YouTubeRiskDialog').then(module => module.YouTubeRiskDialog));
const RestoreSessionPrompt = lazyOptionalDialog(() => import('./components/Dialogs/RestoreSessionPrompt').then(module => module.RestoreSessionPrompt));

// Pages
import { LandingPage } from './components/Pages/LandingPage';
const VersionHistory = lazy(() => import('./components/VersionHistory').then(module => ({ 'default': module.VersionHistory })));
// Tutorial modal removed, replaced by page
// const Tutorial = lazy(() => import('./components/Tutorial').then(module => ({ 'default': module.Tutorial })));
const FavoritesManagerMain = lazy(() => import('./features/favorites/components/FavoritesManagerMain').then(module => ({ 'default': module.FavoritesManagerMain })));
// const FavoritesManager = lazy(() => import('./components/FavoritesManager').then(module => ({ 'default': module.FavoritesManager })));
const FeedbackModal = lazy(() => import('./features/feedback/FeedbackModal').then(module => ({ 'default': module.FeedbackModal })));
// 頁面元件用 lazyWithPreload（行為 = React.lazy，多 preload()）：hydrate 預渲染 HTML 前
// boot.tsx 會先 preloadPageChunks()，首輪 hydration 才不會留下 dehydrated 的 Suspense 邊界（見該檔說明）
const AboutPage = lazyWithPreload(() => import('./components/AboutPage').then(module => ({ 'default': module.AboutPage })));
const PrivacyPage = lazyWithPreload(() => import('./components/PrivacyPage').then(module => ({ 'default': module.PrivacyPage })));
const CreatorPage = lazyWithPreload(() => import('./components/Pages/CreatorPage').then(module => ({ 'default': module.CreatorPage })));
const ComparisonPage = lazyWithPreload(() => import('./components/Pages/ComparisonPage').then(module => ({ 'default': module.ComparisonPage })));
const SchedulePage = lazyWithPreload(() => import('./components/Pages/SchedulePage').then(module => ({ 'default': module.SchedulePage })));
const SchedulePersonPage = lazyWithPreload(() => import('./components/Pages/SchedulePersonPage').then(module => ({ 'default': module.SchedulePersonPage })));
const ScheduleSubmitPage = lazyWithPreload(() => import('./components/Pages/ScheduleSubmitPage').then(module => ({ 'default': module.ScheduleSubmitPage })));
const StatusPage = lazyWithPreload(() => import('./components/Pages/StatusPage').then(module => ({ 'default': module.StatusPage })));
const VtuberDirectoryPage = lazyWithPreload(() => import('./components/Pages/VtuberDirectoryPage'));
const SongsPage = lazyWithPreload(() => import('./components/Pages/SongsPage').then(module => ({ 'default': module.SongsPage })));
const SongsSubmitPage = lazyWithPreload(() => import('./components/Pages/SongsSubmitPage').then(module => ({ 'default': module.SongsSubmitPage })));
// FAQ 題數常數是純值，與 lazy 元件分開 import 不會拖進 chunk
import { COMPARE_FAQ_COUNT } from './components/Pages/comparisonMeta';
import { REPORT_STREAM_HOURS_META } from './components/Pages/reportStreamHoursMeta';
import { REPORT_DEBUT_META, REPORT_GROWTH_META } from './components/Pages/reportMeta';
import { REPORTS } from './config/reports';
const ReportStreamHoursPage = lazyWithPreload(() => import('./components/Pages/ReportStreamHoursPage').then(module => ({ 'default': module.ReportStreamHoursPage })));
const ReportDebutTrendsPage = lazyWithPreload(() => import('./components/Pages/ReportDebutTrendsPage').then(module => ({ 'default': module.ReportDebutTrendsPage })));
const ReportSubscriberGrowthPage = lazyWithPreload(() => import('./components/Pages/ReportSubscriberGrowthPage').then(module => ({ 'default': module.ReportSubscriberGrowthPage })));
const ReportsIndexPage = lazyWithPreload(() => import('./components/Pages/ReportsIndexPage').then(module => ({ 'default': module.ReportsIndexPage })));
/** 各篇資料報告的 lazy 元件與 schema 常數（SEO case 共用） */
const REPORT_PAGES = {
  reportStreamHours: { Page: ReportStreamHoursPage, meta: REPORT_STREAM_HOURS_META },
  reportDebutTrends: { Page: ReportDebutTrendsPage, meta: REPORT_DEBUT_META },
  reportSubscriberGrowth: { Page: ReportSubscriberGrowthPage, meta: REPORT_GROWTH_META },
} as const;
const CanvasPage = lazyWithPreload(() => import('./components/Pages/NewCanvasPage').then(module => ({ 'default': module.NewCanvasPage })));
const InstructionsPage = lazyWithPreload(() => import('./components/Pages/InstructionsPage').then(module => ({ 'default': module.InstructionsPage })));
const FAQPage = lazyWithPreload(() => import('./components/FAQPage').then(module => ({ 'default': module.FAQPage })));
const TermsPage = lazyWithPreload(() => import('./components/Pages/TermsPage').then(module => ({ 'default': module.TermsPage })));
const SupportPage = lazyWithPreload(() => import('./components/SupportPage').then(module => ({ 'default': module.SupportPage })));
const NotFoundPage = lazyWithPreload(() => import('./components/NotFoundPage').then(module => ({ 'default': module.NotFoundPage })));
const SettingsPage = lazyWithPreload(() => import('./components/Pages/SettingsPage').then(module => ({ 'default': module.SettingsPage })));
const LoginPage = lazyWithPreload(() => import('./components/Pages/LoginPage').then(module => ({ 'default': module.LoginPage })));
const AdminPage = lazyWithPreload(() => import('./features/admin/AdminPage').then(module => ({ 'default': module.AdminPage })));
// 全站常駐但非首屏所需的全域元件，集中為單一 lazy chunk（見 DeferredGlobals.tsx）
const DeferredGlobals = lazyWithPreload(() => import('./components/DeferredGlobals'));

const PAGE_CHUNKS: Partial<Record<PageType, { preload: () => Promise<void> }>> = {
  about: AboutPage,
  privacy: PrivacyPage,
  terms: TermsPage,
  creator: CreatorPage,
  compare: ComparisonPage,
  reports: ReportsIndexPage,
  reportStreamHours: ReportStreamHoursPage,
  reportDebutTrends: ReportDebutTrendsPage,
  reportSubscriberGrowth: ReportSubscriberGrowthPage,
  schedule: SchedulePage,
  scheduleSubmit: ScheduleSubmitPage,
  status: StatusPage,
  vtubers: VtuberDirectoryPage,
  songs: SongsPage,
  songsSubmit: SongsSubmitPage,
  canvas: CanvasPage,
  instructions: InstructionsPage,
  faq: FAQPage,
  support: SupportPage,
  'not-found': NotFoundPage,
  admin: AdminPage,
  settings: SettingsPage,
  login: LoginPage,
  // home：LandingPage 是靜態 import，沒有 chunk
};

/**
 * 已預載（preload() 完成）的 chunk 不包 Suspense。
 * hydrate 預渲染 HTML 時，server 與 client 的樹上都不會有 Suspense 邊界；React 18 對 server 邊界是延後
 * 選擇性 hydrate，而 zustand persist 讓 client snapshot ≠ server snapshot 會排 SyncLane 更新，Sync 更新
 * 碰到還沒 hydrate 的邊界只能放棄改 client render（#421）。沒有邊界就沒有這個問題。
 * 未預載（一般 CSR 切頁）時行為與原本的 <Suspense> 完全相同。
 */
function ChunkSuspense({ chunk, fallback, children }: { chunk: { isLoaded: () => boolean }; fallback: ReactNode; children: ReactNode }) {
  return chunk.isLoaded() ? <>{children}</> : <Suspense fallback={fallback}>{children}</Suspense>;
}

/**
 * 把某頁首輪 render 會碰到的所有 lazy chunk 載好（該頁 + 常駐的 DeferredGlobals）。
 * 回傳是否全部成功：失敗不丟例外（呼叫端決定要 hydrate 還是退回 createRoot）。
 */
export function preloadPageChunks(page: PageType): Promise<boolean> {
  const pageChunk = isGuidePage(page) ? InstructionsPage : isSchedulePersonPage(page) ? SchedulePersonPage : PAGE_CHUNKS[page];
  return Promise.all([DeferredGlobals.preload(), pageChunk?.preload()])
    .then(() => true)
    .catch(() => false);
}

/** 手機寬度也用整頁版面的頁面＝所有有固定網址的頁面，扣掉首頁與畫布（兩者走 MobileApp） */
export const MOBILE_FULL_PAGES: PageType[] = [
  ...(Object.keys(PAGE_PATHS) as RoutePage[]).filter((p) => p !== 'home' && p !== 'canvas'),
  'not-found',
];

// 可分享連結：模組載入時就快照 ?streams=（只在 /canvas 或 /zh-TW/canvas 生效），之後 URL 會被換回乾淨路徑
const INITIAL_SHARE = (() => {
  if (typeof window === 'undefined') return null;
  const path = splitLangPath(window.location.pathname.replace(/\/+$/, '') || '/').path;
  return path === PAGE_PATHS.canvas ? parseShare(window.location.search) : null;
})();
// 帶了 ?streams= 卻沒有任何合法項目：當成一般的畫布網址，只把壞掉的 query 從網址列拿掉
const INITIAL_SHARE_UNUSABLE = (() => {
  if (typeof window === 'undefined' || INITIAL_SHARE) return false;
  const path = splitLangPath(window.location.pathname.replace(/\/+$/, '') || '/').path;
  return path === PAGE_PATHS.canvas && new URLSearchParams(window.location.search).has(SHARE_PARAM);
})();

// 歌單分享連結：同樣在模組載入時快照 ?list=（只在 /songs 生效），App mount 後立刻換回乾淨的 /songs
const INITIAL_SONG_SHARE = (() => {
  if (typeof window === 'undefined') return null;
  const path = splitLangPath(window.location.pathname.replace(/\/+$/, '') || '/').path;
  if (path !== PAGE_PATHS.songs) return null;
  const params = new URLSearchParams(window.location.search);
  if (!params.has(SONG_SHARE_PARAM)) return null;
  return parseSongShare(params.get(SONG_SHARE_PARAM));
})();

export default function App() {
  const isMobile = useIsMobile();
  const { t, i18n } = useTranslation();
  // i18next 此版型別不接受 'ns:key' 前綴字串，沿用專案慣例（InstructionsPage/FAQPage）以 cast 繞過
  const tx = t as unknown as (key: string, options?: Record<string, unknown>) => string;

  // 短暫播放回復:待使用者確認是否恢復的上次工作階段
  const [pendingRestore, setPendingRestore] = useState<{
    streams: StreamData[];
    canvasItems: CanvasItem[];
    layoutMode: 'auto' | 'canvas';
  } | null>(null);

  const handleRestoreSession = () => {
    if (pendingRestore) {
      useStreamStore.getState().restoreSession(pendingRestore);
      if (useUIStore.getState().page !== 'canvas') useUIStore.getState().setPage('canvas');
    }
    setPendingRestore(null);
  };
  const handleDiscardSession = () => setPendingRestore(null);

  // 歌單分享連結的 code：SongsPage 等目錄載入後解析成佇列，處理完呼叫 onShareConsumed 清掉（切頁回來不重複載入）
  const [songShareCodes, setSongShareCodes] = useState<string[] | null>(INITIAL_SONG_SHARE);
  const handleSongShareConsumed = useCallback(() => setSongShareCodes(null), []);

  // 初始化 GA4
  useEffect(() => {
    // initGA 為 async(需動態載入 gtag.js):必須等初始化完成(進 live/mock)
    // 才送 page_view 與分群 user_properties,否則 mode 仍 uninitialized 會被丟棄。
    initGA().then(() => {
      userSegmentationManager.init();
      logPageView();
    }).finally(() => {
      // 壞掉的分享連結等 page_view 用原始網址送出後才清（網址上的 utm 才不會從 GA 消失）
      if (INITIAL_SHARE_UNUSABLE) window.history.replaceState(null, '', cleanPath('canvas'));
    });

    // 分享連結處理完要把網址換回乾淨路徑：保留語言前綴（/zh-TW/songs 不能被換成 /songs）
    const cleanPath = (page: 'songs' | 'canvas') => pageToPath(page, urlLangOf(i18n.language)) ?? PAGE_PATHS[page];
    if (INITIAL_SONG_SHARE) {
      // 已快照進 state；URL 換回乾淨的 /songs（reload 不會重載、canonical 不帶 query）
      window.history.replaceState(null, '', cleanPath('songs'));
    }

    if (INITIAL_SHARE) {
      // 可分享連結（/canvas?streams=…）優先於短暫播放回復：分享連結是明確意圖，session 回復只是猜測。
      // 先清掉舊串流（避免混入），序列加入後把 URL 換回乾淨的 /canvas（reload 不會重加、canonical 不帶 query）。
      useStreamStore.getState().clearCanvasItems();
      logEvent('Share', 'open_link', undefined, INITIAL_SHARE.streams.length);
      applyShareLink(INITIAL_SHARE).finally(() => {
        window.history.replaceState(null, '', cleanPath('canvas'));
      });
    } else {
      // 短暫播放回復:啟動時若「10 分鐘內」上次有未關閉的串流,暫存並彈提示詢問是否恢復;
      // 過期(或無串流)則維持「清空畫布」的既有行為。
      const { streams, canvasItems, layoutMode, lastActiveAt } = useStreamStore.getState();
      if (streams.length > 0) {
        const withinWindow = Date.now() - lastActiveAt <= 10 * 60 * 1000;
        // 登入頁是路過：畫布原樣留著，登入完成回去就在（先清空的話，等驗證碼時重新整理就救不回來）
        if (!withinWindow || useUIStore.getState().page !== 'login') {
          if (withinWindow) setPendingRestore({ streams, canvasItems, layoutMode });
          useStreamStore.getState().clearCanvasItems();
        }
      }
    }

    // 登入狀態：沒登入過的訪客不載 Supabase（App 對手機也會先跑這裡，MobileApp 不用另外初始化）
    void initAuth();
    const stopCloudSync = startCloudSync();

    // 為了匯入追蹤清單重新授權 Twitch 回來：把匯入畫面打開（/settings 頁本身就有，不用開視窗）
    const resumedFrom = takeTwitchImportResume();
    if (resumedFrom) {
      if (useUIStore.getState().page !== 'settings') useUIStore.getState().openModal('favorites', 'twitch_import');
      void import('./features/favorites/checkResumeAccount').then(m => m.checkResumeAccount(resumedFrom)).catch(() => {});
    }

    // Check for Twitch OAuth redirect
    if (window.location.hash && window.location.hash.includes('access_token')) {
      useUIStore.getState().openModal('favorites');

      // Auto-navigate back to the page user was on before OAuth
      const returnPath = sessionStorage.getItem(RETURN_PAGE_KEY);
      if (returnPath) {
        // 與 useRouter 共用 routes.ts 的對照表（含 /instructions/<slug>），未知路徑不導頁
        const page = pathToPage(returnPath);
        if (page !== 'not-found') {
          useUIStore.getState().setPage(page);
        }
        sessionStorage.removeItem(RETURN_PAGE_KEY);
      }
    }
    return stopCloudSync;
  }, []);

  // 用「實際套用」的主題(admin 強制深色),讓 theme prop 與 documentElement class 永遠一致,
  // 避免在 /admin 開啟全域 modal(hotkey)時出現淺色面板疊在深色後台上
  const theme = useAppliedTheme();
  const currentPage = useUIStore(s => s.page);
  const modals = useUIStore(s => s.modals);
  const closeModal = useUIStore(s => s.closeModal);

  // Hooks
  useAppInitialization();
  useThemeSystem();
  useRouter();
  useAutoRefresh();
  useHotkeys();
  useStreamHeartbeat(); // GA4 stream-aware 觀看時間追蹤（取代 useEngagementTracking，spec 對齊）
  useCanvasRetention(); // canvas 活動時間記錄（短暫播放回復用）

  // YouTube Warning Logic State (Hook) - Remains Global
  const {
    showYTRiskDialog,
    currentYTRiskCount,
    setShowYTRiskDialog,
    handlePauseOtherYouTubeStreams,
    handleRiskDontRemind
  } = useYouTubeRisk();

  // Mobile: Render MobileApp for core tabs, but fall through for full pages
  // （教學文章頁 instructions:<slug> 也走桌機版 InstructionsPage，靠其 CSS media query 收斂）
  // 手機寬度下除了首頁與畫布，其餘頁面都走整頁版面；新增 PageType 要加進來（tests/components/mobileFullPage.test.tsx 鎖）
  const isFullPage = MOBILE_FULL_PAGES.includes(currentPage)
    || isGuidePage(currentPage) || isSchedulePersonPage(currentPage);
  if (isMobile && !isFullPage && currentPage !== 'home') {
    return (
      <>
        {/* fallback 與 MobileApp 根節點同底色（跟主題走），淺色主題載入時不閃黑 */}
        <Suspense fallback={<div className="h-dvh bg-background" />}>
          <MobileApp />
        </Suspense>
        {pendingRestore && currentPage === 'canvas' && (
          <Suspense fallback={null}>
            <RestoreSessionPrompt
              open
              streamCount={pendingRestore.streams.length}
              onRestore={handleRestoreSession}
              onDiscard={handleDiscardSession}
            />
          </Suspense>
        )}
      </>
    );
  }

  // JSON-LD 用的語言碼（與 <html lang> 同步）
  const inLanguage = toHtmlLang(i18n.language);
  // 靜態頁共用：頁面節點（WebPage 子型別）+ 首頁 › 本頁 麵包屑
  const staticPageJsonLd = (
    page: 'about' | 'privacy' | 'terms' | 'support' | 'status' | 'songs',
    type: WebPageType,
    crumbName: string,
    extra?: Record<string, unknown>,
  ) => graph(
    webPage({ type, path: PAGE_PATHS[page], name: tx(`seo:${page}.title`), description: tx(`seo:${page}.description`), inLanguage, extra }),
    breadcrumb([{ name: 'MultiStream Hub', path: '/' }, { name: crumbName, path: PAGE_PATHS[page] }]),
  );

  // Routing Logic
  const renderPage = () => {
    // 個人週表頁：<SEO> 由頁面在資料到了之後自己帶（title 含實況主名字）；edge 已先把同一套 meta 注入 HTML 殼
    if (isSchedulePersonPage(currentPage)) {
      const slug = schedulePersonSlugOf(currentPage);
      return (
        <ChunkSuspense chunk={SchedulePersonPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
          <SchedulePersonPage key={slug} slug={slug} />
        </ChunkSuspense>
      );
    }
    // 教學列表 + 7 篇文章共用 InstructionsPage；<SEO> 放 Suspense 外，切頁瞬間 title/meta 就正確
    // （useRouter 的 GA4 pageview 讀 document.title，不能等 lazy chunk）。文章頁用該篇專屬的
    // seo:instructions.<slug>.* 與 og:type=article。
    if (currentPage === 'instructions' || isGuidePage(currentPage)) {
      const slug = isGuidePage(currentPage) ? guideSlugOf(currentPage) : null;
      const path = slug ? guidePath(slug) : PAGE_PATHS.instructions;
      const title = tx(slug ? `seo:instructions.${slug}.title` : 'seo:instructions.title');
      const description = tx(slug ? `seo:instructions.${slug}.description` : 'seo:instructions.description');
      const hubCrumbs = [{ name: 'MultiStream Hub', path: '/' }, { name: tx('tutorial:title'), path: PAGE_PATHS.instructions }];
      const jsonLd = slug
        ? graph(
          techArticle({
            path,
            headline: title.replace(/\s*-\s*MultiStream Hub$/, ''),
            description,
            image: `${SEO_SITE_URL}${GUIDE_META[slug].image}`,
            inLanguage,
            datePublished: GUIDE_META[slug].datePublished,
            dateModified: GUIDES_DATE_MODIFIED,
          }),
          breadcrumb([...hubCrumbs, { name: title.replace(/\s*-\s*MultiStream Hub$/, ''), path }]),
        )
        : graph(
          webPage({
            type: 'CollectionPage', path, name: title, description, inLanguage,
            extra: { hasPart: GUIDE_SLUGS.map((s) => ({ '@id': `${pageUrl(guidePath(s))}#article` })) },
          }),
          breadcrumb(hubCrumbs),
        );
      return (
        <>
          <SEO
            title={title}
            description={description}
            path={path}
            type={slug ? 'article' : 'website'}
            image={slug ? `${SEO_SITE_URL}${GUIDE_META[slug].image}` : undefined}
            jsonLd={jsonLd}
          />
          <ChunkSuspense chunk={InstructionsPage} fallback={<div className="min-h-screen bg-gray-950 flex items-center justify-center text-white">{t('common.loading')}</div>}>
            <InstructionsPage />
          </ChunkSuspense>
        </>
      );
    }
    switch (currentPage) {
      case 'home':
        return <LandingPage />;
      case 'canvas':
        return (
          <ChunkSuspense chunk={CanvasPage} fallback={<div className="min-h-screen bg-gray-950 flex items-center justify-center text-white">{t('common.loading')}</div>}>
            <CanvasPage />
          </ChunkSuspense>
        );
      case 'about':
        return (
          <>
            <SEO
              title={tx('seo:about.title')}
              description={tx('seo:about.description')}
              path={PAGE_PATHS.about}
              jsonLd={staticPageJsonLd('about', 'AboutPage', tx('about:title'), {
                mainEntity: { '@id': ORG_ID },
              })}
            />
            <ChunkSuspense chunk={AboutPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <AboutPage />
            </ChunkSuspense>
          </>
        );
      case 'compare':
        return (
          <>
            <SEO
              title={tx('seo:compare.title')}
              description={tx('seo:compare.description')}
              path={PAGE_PATHS.compare}
              jsonLd={graph(
                webPage({ type: 'WebPage', path: PAGE_PATHS.compare, name: tx('seo:compare.title'), description: tx('seo:compare.description'), inLanguage }),
                {
                  '@type': 'FAQPage',
                  '@id': `${pageUrl(PAGE_PATHS.compare)}#faq`,
                  mainEntity: Array.from({ length: COMPARE_FAQ_COUNT }, (_, i) => i + 1).map((n) => ({
                    '@type': 'Question',
                    name: tx(`compare:faq.q${n}`),
                    acceptedAnswer: { '@type': 'Answer', text: tx(`compare:faq.a${n}`) },
                  })),
                },
                breadcrumb([{ name: 'MultiStream Hub', path: '/' }, { name: tx('compare:title'), path: PAGE_PATHS.compare }]),
              )}
            />
            <ChunkSuspense chunk={ComparisonPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <ComparisonPage />
            </ChunkSuspense>
          </>
        );
      case 'reports': {
        const path = PAGE_PATHS.reports;
        const title = tx('seo:reports.title');
        const description = tx('seo:reports.description');
        return (
          <>
            <SEO
              title={title}
              description={description}
              path={path}
              jsonLd={graph(
                webPage({
                  type: 'CollectionPage', path, name: title, description, inLanguage,
                  extra: { hasPart: REPORTS.map((r) => ({ '@id': `${pageUrl(PAGE_PATHS[r.page])}#article` })) },
                }),
                breadcrumb([{ name: 'MultiStream Hub', path: '/' }, { name: tx('reports:title'), path }]),
              )}
            />
            <ChunkSuspense chunk={ReportsIndexPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <ReportsIndexPage />
            </ChunkSuspense>
          </>
        );
      }
      case 'reportStreamHours':
      case 'reportDebutTrends':
      case 'reportSubscriberGrowth': {
        // 資料報告：Article（作者＝開發者本人）＋ Breadcrumb；FAQ 答案含快照數字內插，不放 FAQPage（App 不載 JSON）
        const { Page, meta } = REPORT_PAGES[currentPage];
        const path = PAGE_PATHS[currentPage];
        const title = tx(`seo:${currentPage}.title`);
        const description = tx(`seo:${currentPage}.description`);
        const image = `${SEO_SITE_URL}${meta.image}`;
        const crumbNs = currentPage === 'reportStreamHours' ? 'reports' : currentPage === 'reportDebutTrends' ? 'reportDebut' : 'reportGrowth';
        return (
          <>
            <SEO
              title={title}
              description={description}
              path={path}
              type="article"
              image={image}
              jsonLd={graph(
                {
                  '@type': 'Article',
                  '@id': `${pageUrl(path)}#article`,
                  headline: title,
                  description,
                  image,
                  inLanguage,
                  mainEntityOfPage: { '@id': pageUrl(path) },
                  author: { '@id': PERSON_ID },
                  publisher: { '@id': ORG_ID },
                  datePublished: meta.datePublished,
                  dateModified: meta.dateModified,
                  isPartOf: { '@id': SITE_ID },
                },
                breadcrumb([
                  { name: 'MultiStream Hub', path: '/' },
                  { name: tx('reports:title'), path: PAGE_PATHS.reports },
                  { name: tx(`${crumbNs}:crumb`), path },
                ]),
              )}
            />
            <ChunkSuspense chunk={Page} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <Page />
            </ChunkSuspense>
          </>
        );
      }
      case 'schedule':
        return (
          <>
            <SEO
              title={tx('seo:schedule.title')}
              description={tx('seo:schedule.description')}
              path={PAGE_PATHS.schedule}
              jsonLd={graph(
                webPage({ type: 'CollectionPage', path: PAGE_PATHS.schedule, name: tx('seo:schedule.title'), description: tx('seo:schedule.description'), inLanguage }),
                breadcrumb([{ name: 'MultiStream Hub', path: '/' }, { name: tx('schedule:title'), path: PAGE_PATHS.schedule }]),
              )}
            />
            <ChunkSuspense chunk={SchedulePage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <SchedulePage />
            </ChunkSuspense>
          </>
        );
      case 'vtubers':
        // 名錄頁：edge 先把名單內文放進殼（functions/lib/vtuber-directory.js），React 掛載後用同一支 RPC 重畫
        return (
          <>
            <SEO
              title={tx('seo:vtubers.title')}
              description={tx('seo:vtubers.description')}
              path={PAGE_PATHS.vtubers}
              jsonLd={graph(
                webPage({ type: 'CollectionPage', path: PAGE_PATHS.vtubers, name: tx('schedule:directory.title'), description: tx('seo:vtubers.description'), inLanguage }),
                breadcrumb([{ name: 'MultiStream Hub', path: '/' }, { name: tx('schedule:title'), path: PAGE_PATHS.schedule }, { name: tx('schedule:directory.title'), path: PAGE_PATHS.vtubers }]),
              )}
            />
            <ChunkSuspense chunk={VtuberDirectoryPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <VtuberDirectoryPage />
            </ChunkSuspense>
          </>
        );
      case 'status':
        return (
          <>
            <SEO
              title={tx('seo:status.title')}
              description={tx('seo:status.description')}
              path={PAGE_PATHS.status}
              jsonLd={staticPageJsonLd('status', 'WebPage', tx('status:title'))}
            />
            <ChunkSuspense chunk={StatusPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <StatusPage />
            </ChunkSuspense>
          </>
        );
      case 'songs':
        return (
          <>
            <SEO
              title={tx('seo:songs.title')}
              description={tx('seo:songs.description')}
              path={PAGE_PATHS.songs}
              jsonLd={staticPageJsonLd('songs', 'CollectionPage', tx('songs:title'))}
            />
            <ChunkSuspense chunk={SongsPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <SongsPage shareCodes={songShareCodes} onShareConsumed={handleSongShareConsumed} />
            </ChunkSuspense>
          </>
        );
      case 'songsSubmit':
        return (
          <>
            <SEO
              title={tx('seo:songsSubmit.title')}
              description={tx('seo:songsSubmit.description')}
              path={PAGE_PATHS.songsSubmit}
              jsonLd={graph(
                webPage({ type: 'WebPage', path: PAGE_PATHS.songsSubmit, name: tx('seo:songsSubmit.title'), description: tx('seo:songsSubmit.description'), inLanguage }),
                breadcrumb([
                  { name: 'MultiStream Hub', path: '/' },
                  { name: tx('songs:title'), path: PAGE_PATHS.songs },
                  { name: tx('songs:submit.title'), path: PAGE_PATHS.songsSubmit },
                ]),
              )}
            />
            <ChunkSuspense chunk={SongsSubmitPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <SongsSubmitPage />
            </ChunkSuspense>
          </>
        );
      case 'scheduleSubmit':
        return (
          <>
            <SEO
              title={tx('seo:scheduleSubmit.title')}
              description={tx('seo:scheduleSubmit.description')}
              path={PAGE_PATHS.scheduleSubmit}
              jsonLd={graph(
                webPage({ type: 'WebPage', path: PAGE_PATHS.scheduleSubmit, name: tx('seo:scheduleSubmit.title'), description: tx('seo:scheduleSubmit.description'), inLanguage }),
                breadcrumb([
                  { name: 'MultiStream Hub', path: '/' },
                  { name: tx('schedule:title'), path: PAGE_PATHS.schedule },
                  { name: tx('schedule:contribute.title'), path: PAGE_PATHS.scheduleSubmit },
                ]),
              )}
            />
            <ChunkSuspense chunk={ScheduleSubmitPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <ScheduleSubmitPage />
            </ChunkSuspense>
          </>
        );
      case 'creator':
        return (
          <>
            <SEO
              title={tx('seo:creator.title')}
              description={tx('seo:creator.description')}
              path={PAGE_PATHS.creator}
              image={`${SEO_SITE_URL}/icon.png`}
              jsonLd={graph(
                webPage({
                  type: 'ProfilePage', path: PAGE_PATHS.creator, name: tx('seo:creator.title'),
                  description: tx('seo:creator.description'), inLanguage,
                  extra: { mainEntity: { '@id': PERSON_ID } },
                }),
                {
                  '@type': 'Person',
                  '@id': PERSON_ID,
                  name: CREATOR_NAME,
                  alternateName: [tx('about:creator.nickname'), 'HsiungShao', 'Hsiung-Shao'],
                  url: `${SEO_SITE_URL}${PAGE_PATHS.creator}`, // 與 PERSON_ID 同：實體不分語言
                  image: `${SEO_SITE_URL}/icon.png`,
                  jobTitle: tx('about:creatorRole'),
                  description: tx('about:creatorDesc'),
                  sameAs: [PERSONAL_SITE_URL, GITHUB_URL, X_URL, PATREON_URL, COFFEE_URL],
                  knowsAbout: ['Live streaming', 'Twitch', 'YouTube', 'Web development', 'React'],
                  affiliation: { '@id': ORG_ID },
                },
                breadcrumb([
                  { name: 'MultiStream Hub', path: '/' },
                  { name: tx('about:title'), path: PAGE_PATHS.about },
                  { name: tx('about:creator.pageTitle'), path: PAGE_PATHS.creator },
                ]),
              )}
            />
            <ChunkSuspense chunk={CreatorPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <CreatorPage />
            </ChunkSuspense>
          </>
        );
      case 'privacy':
        return (
          <>
            <SEO
              title={tx('seo:privacy.title')}
              description={tx('seo:privacy.description')}
              path={PAGE_PATHS.privacy}
              jsonLd={staticPageJsonLd('privacy', 'WebPage', tx('privacy:title'))}
            />
            <ChunkSuspense chunk={PrivacyPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <PrivacyPage />
            </ChunkSuspense>
          </>
        );
      case 'terms':
        return (
          <>
            <SEO
              title={tx('seo:terms.title')}
              description={tx('seo:terms.description')}
              path={PAGE_PATHS.terms}
              jsonLd={staticPageJsonLd('terms', 'WebPage', tx('terms:title'))}
            />
            <ChunkSuspense chunk={TermsPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <TermsPage />
            </ChunkSuspense>
          </>
        );
      case 'faq':
        return (
          <ChunkSuspense chunk={FAQPage} fallback={<div className="min-h-screen bg-gray-950 flex items-center justify-center text-white">{t('common.loading')}</div>}>
            <FAQPage />
          </ChunkSuspense>
        );
      case 'support':
        return (
          <>
            <SEO
              title={tx('seo:support.title')}
              description={tx('seo:support.description')}
              path={PAGE_PATHS.support}
              jsonLd={staticPageJsonLd('support', 'WebPage', tx('support:title'))}
            />
            <ChunkSuspense chunk={SupportPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <SupportPage />
            </ChunkSuspense>
          </>
        );
      case 'settings':
        return (
          <>
            {/* 個人設定不進索引；_headers 與 edge 另有 X-Robots-Tag */}
            <SEO noindex title={`${tx('favorites:settingsPage.title')} - MultiStream Hub`} />
            <ChunkSuspense chunk={SettingsPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <SettingsPage />
            </ChunkSuspense>
          </>
        );
      case 'login':
        return (
          <>
            {/* 登入頁不進索引；_headers 與 edge 另有 X-Robots-Tag */}
            <SEO noindex title={`${t('auth.sign_in')} - MultiStream Hub`} />
            <ChunkSuspense chunk={LoginPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
              <LoginPage />
            </ChunkSuspense>
          </>
        );
      case 'admin':
        return (
          <>
            {/* 後台不進索引；_headers 另有 /admin X-Robots-Tag 作伺服器層保險 */}
            <SEO noindex title="Admin - MultiStream Hub" />
            <ChunkSuspense chunk={AdminPage} fallback={<div className="min-h-screen bg-gray-950 flex items-center justify-center text-white">{t('common.loading')}</div>}>
              <AdminPage />
            </ChunkSuspense>
          </>
        );
      case 'not-found':
      default:
        return (
          <ChunkSuspense chunk={NotFoundPage} fallback={<div className="min-h-screen flex items-center justify-center">{t('common.loading')}</div>}>
            <NotFoundPage />
          </ChunkSuspense>
        );
    }
  };

  return (
    <>
      {/* Main Content */}
      {renderPage()}

      {/* Tutorial modal removed */}

      {modals.favorites && (
        <Suspense fallback={<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">{t('common.loading')}</div>}>
          <FavoritesManagerMain
            theme={theme}
            onClose={() => closeModal('favorites')}
          />
        </Suspense>
      )}

      {modals.feedback && (
        <Suspense fallback={<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">{t('common.loading')}</div>}>
          <FeedbackModal
            theme={theme}
            onClose={() => closeModal('feedback')}
          />
        </Suspense>
      )}

      {modals.history && (
        <Suspense fallback={<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">{t('common.loading')}</div>}>
          <VersionHistory
            theme={theme}
            onClose={() => closeModal('history')}
          />
        </Suspense>
      )}

      {showYTRiskDialog && (
        <Suspense fallback={null}>
          <YouTubeRiskDialog
            open
            streamCount={currentYTRiskCount}
            onClose={() => setShowYTRiskDialog(false)}
            onPauseOthers={handlePauseOtherYouTubeStreams}
            onDontRemind={handleRiskDontRemind}
          />
        </Suspense>
      )}

      {/* 只在 /canvas 彈出：在 About/教學等頁面被問「要恢復畫布嗎」很突兀；資料先留著，使用者進 canvas 時再問 */}
      {pendingRestore && currentPage === 'canvas' && (
        <Suspense fallback={null}>
          <RestoreSessionPrompt
            open
            streamCount={pendingRestore.streams.length}
            onRestore={handleRestoreSession}
            onDiscard={handleDiscardSession}
          />
        </Suspense>
      )}

      {/* 常駐但非首屏所需的全域元件，延後載入以縮小首屏 entry（見 DeferredGlobals.tsx） */}
      <ChunkSuspense chunk={DeferredGlobals} fallback={null}>
        <DeferredGlobals />
      </ChunkSuspense>
    </>
  );
}
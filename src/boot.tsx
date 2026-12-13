import { createRoot, hydrateRoot } from "react-dom/client";
import { captureEdgeBody } from './features/schedule/edgeBody';
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App, { preloadPageChunks } from "./App.tsx";
import { apiLoader } from "./utils/apiLoader.ts";
import i18n, { ensureLanguageLoaded, toHtmlLang } from "./i18n/i18n"; // Import i18n configuration
import { useUIStore } from "./store/useUIStore";
import { splitLangPath } from "../functions/lib/locale.js";
import { checkAppVersion } from "./utils/versionCheck.ts";
import { tagsService } from "./features/favorites/TagsService";
import { listenForClearAllData } from "./utils/clearAllDataSignal";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { installStaleChunkReload } from "./utils/staleChunkReload";

// Perform version check and cleanup BEFORE anything else
checkAppVersion();

// 其他分頁按「清除所有資料」時,本分頁封住寫入並重新載入(否則記憶體中的舊資料會被寫回)
listenForClearAllData();

// Initialize Tags (Defaults + Migration)
tagsService.initializeDefaults();

// 播放器 API 預熱：
// - Landing 首頁（'/'）不需要任何播放器，預熱會在首屏載入外部腳本（Twitch/YouTube），
//   嚴重拖累 FCP/LCP，因此 landing 完全略過。
// - 其他頁面延遲到瀏覽器空閒時才預熱，避免與初始渲染競爭主執行緒/網路；
//   真正需要時 apiLoader 仍會自行按需載入（不影響功能）。
const schedulePrewarm = (cb: () => void) => {
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(cb, { timeout: 3000 });
  } else {
    setTimeout(cb, 2000);
  }
};

// 首頁判斷要看穿語言前綴：/zh-TW 也是首頁，同樣不預熱播放器
if (splitLangPath(window.location.pathname).path !== '/') {
  // preconnect 從 index.html 移到這裡：首頁不需要播放器，靜態 preconnect 是純浪費。
  // 這行要立刻執行（不進 idle），連線才來得及在真正載播放器之前握手完成。
  const preconnect = document.createElement('link');
  preconnect.rel = 'preconnect';
  preconnect.href = 'https://player.twitch.tv';
  preconnect.crossOrigin = '';
  document.head.appendChild(preconnect);

  schedulePrewarm(() => {
    apiLoader.loadTwitchPlayerApi().catch(() => {
      // 預熱失敗，將在需要時重試
    });
    apiLoader.loadYouTubePlayerApi().catch(() => {
      // 預熱失敗，將在需要時重試
    });
  });
}

// 數據 API 將在需要時按需載入（例如搜尋功能、開台狀態查詢等）



const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

/**
 * 能不能直接 hydrate 預渲染的 HTML（scripts/prerender.mjs 產出，經 functions/[[path]].js 送達）？
 * 條件缺一不可，否則清空 #root 走 createRoot（/canvas、404、沒預渲染的路徑本來就是空殼）：
 *   1. #root 有內容且 <html data-prerender-lang> 存在（= 這份 HTML 是預渲染的）
 *   2. 烘進去的語言 == 使用者實際語言（localStorage/navigator 偵測；ja/ko/zh-CN 使用者一律不符）
 *   3. store theme == 烘進去的主題（entry-server 固定烘站方預設 'dark'；使用者改過主題就不符）
 * 語言或主題不符時 hydrate 會 mismatch → React 丟掉整棵樹重畫並在 console 報錯，不如一開始就 createRoot。
 */
const canHydrate = (root: HTMLElement): boolean => {
  const baked = document.documentElement.dataset.prerenderLang;
  if (!baked || !root.hasChildNodes()) return false;
  const bakedTheme = document.documentElement.dataset.prerenderTheme;
  return baked === toHtmlLang(i18n.language) && bakedTheme === useUIStore.getState().theme;
};

// 部署後的舊分頁切頁抓不到舊 chunk → 自動重整一次（另見 AppErrorBoundary）
installStaleChunkReload();

// 翻譯一律依語言動態載入（見 i18n.ts），先載好再 render，否則畫面是 key；
// 第二次呼叫：已載入時立即 resolve，第一次失敗（如部署切版瞬間 404）則重試一次。
ensureLanguageLoaded(i18n.language).then(() => ensureLanguageLoaded(i18n.language)).finally(() => {
  const root = document.getElementById("root")!;
  const app = (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </AppErrorBoundary>
  );
  if (canHydrate(root)) {
    // 先把當頁與 DeferredGlobals 的 chunk 載好再 hydrate：否則 lazy 邊界會留在 dehydrated 狀態，
    // 隨後 zustand client snapshot ≠ server snapshot 的同步更新會逼 React 放棄 hydrate（#421）而閃 Loading。
    // 預渲染 HTML 已經畫在畫面上，這段等待不影響首屏。
    // chunk 載入失敗（例：部署切版瞬間 404）就不 hydrate：帶 Suspense 的樹對上無邊界的 HTML 只會 mismatch，
    // 直接清空走 createRoot 與其他不 hydrate 的情況一致。
    preloadPageChunks(useUIStore.getState().page).then((ok) => {
      if (ok) {
        hydrateRoot(root, app);
      } else {
        root.replaceChildren();
        createRoot(root).render(app);
      }
    });
  } else {
    // 個人週表頁的 edge 內文先留一份，載入中／查詢失敗時由 SchedulePersonPage 沿用（features/schedule/edgeBody.ts）
    captureEdgeBody(root, window.location.pathname);
    root.replaceChildren();
    createRoot(root).render(app);
  }
});

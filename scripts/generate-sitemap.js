const { SitemapStream, streamToPromise } = require('sitemap');
const { readFileSync, writeFileSync, renameSync } = require('fs');
const { execSync } = require('child_process');
const path = require('path');
const { pathToFileURL } = require('url');

const rootDir = path.resolve(__dirname, '..');
// 語言網址單一來源（ESM）：本檔是 CJS，用 dynamic import 載入
const localeModule = import(pathToFileURL(path.resolve(rootDir, 'functions/lib/locale.js')).href);

// 獲取當前日期（ISO 格式：YYYY-MM-DD）——僅作 git 失敗時的 fallback
const today = new Date().toISOString().split('T')[0];

// 教學文章 slug 直接從單一來源 src/config/guides.ts 解析出來（本檔是純 node，不能 import TS）。
// 手抄一份 slug 清單只會遲早漂移——漏列的路由不會報錯，只會靜默從 sitemap 消失。
const GUIDE_SLUGS = (() => {
  const src = readFileSync(path.resolve(rootDir, 'src/config/guides.ts'), 'utf8');
  const block = src.match(/export const GUIDE_SLUGS = \[([\s\S]*?)\] as const;/);
  if (!block) throw new Error('generate-sitemap: 解析不到 GUIDE_SLUGS');
  return [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
})();

// 每條路由的代表性內容來源檔：lastmod = 這些檔案最後一次 commit 的日期。
// Google 若判定 lastmod 不可靠（每次 build 整批刷新）會整份忽略，故改用 git 真實異動日期。
// 刻意不含 zh-TW/common.ts（混雜 cookie/mobile 等非頁面文案，會造成假性更新）。
const ROUTE_SOURCES = {
  '/': ['src/components/Pages/LandingPage.tsx', 'src/seo/defaults.ts', 'index.html'],
  '/instructions': ['src/components/Pages/InstructionsPage.tsx', 'src/i18n/locales/zh-TW/tutorial.ts'],
  '/about': ['src/components/AboutPage.tsx', 'src/i18n/locales/zh-TW/about.ts'],
  '/privacy': ['src/components/PrivacyPage.tsx', 'src/i18n/locales/zh-TW/privacy.ts'],
  '/terms': ['src/components/Pages/TermsPage.tsx', 'src/i18n/locales/zh-TW/terms.ts'],
  '/faq': ['src/components/FAQPage.tsx', 'src/i18n/locales/zh-TW/faq.ts'],
  '/support': ['src/components/SupportPage.tsx', 'src/i18n/locales/zh-TW/support.ts'],
  '/about/creator': ['src/components/Pages/CreatorPage.tsx', 'src/i18n/locales/zh-TW/about.ts'],
  '/compare': ['src/components/Pages/ComparisonPage.tsx', 'src/i18n/locales/zh-TW/compare.ts'],
  '/schedule': ['src/components/Pages/SchedulePage.tsx', 'src/i18n/locales/zh-TW/schedule.ts'],
  '/status': ['src/components/Pages/StatusPage.tsx', 'src/i18n/locales/zh-TW/status.ts'],
  '/vtubers': ['functions/lib/vtuber-directory.js', 'src/components/Pages/VtuberDirectoryPage.tsx', 'src/i18n/locales/zh-TW/schedule.ts'],
  '/songs': ['src/components/Pages/SongsPage.tsx', 'src/features/songs/components/console', 'src/i18n/locales/zh-TW/songs.ts'],
  '/reports': ['src/components/Pages/ReportsIndexPage.tsx', 'src/config/reports.ts', 'src/i18n/locales/zh-TW/reports.ts'],
  '/reports/taiwan-vtuber-streaming-hours': ['src/components/Pages/ReportStreamHoursPage.tsx', 'src/data/reports/stream-hours-2026-11.json', 'src/i18n/locales/zh-TW/reports.ts'],
  '/reports/taiwan-vtuber-debut-trends': ['src/components/Pages/ReportDebutTrendsPage.tsx', 'src/data/reports/debut-trends-2026-11.json', 'src/i18n/locales/zh-TW/reportDebut.ts'],
  '/reports/taiwan-vtuber-subscriber-growth': ['src/components/Pages/ReportSubscriberGrowthPage.tsx', 'src/data/reports/subscriber-growth-2026-11.json', 'src/i18n/locales/zh-TW/reportGrowth.ts'],
  // 教學文章（slug 清單解析自 src/config/guides.ts；tests/functions/sitemap.test.ts 鎖覆蓋率）
  ...Object.fromEntries(
    GUIDE_SLUGS.map((s) => [
      `/instructions/${s}`,
      ['src/components/Pages/InstructionsPage.tsx', 'src/i18n/locales/zh-TW/tutorial.ts'],
    ])
  ),
};

function gitLastMod(files) {
  try {
    const out = execSync(
      `git log -1 --format=%cI -- ${files.map((f) => JSON.stringify(f)).join(' ')}`,
      { cwd: rootDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    // 空輸出（shallow clone 邊界、檔案不存在）→ 退回今天（= 舊行為，不會更糟）
    return out ? out.slice(0, 10) : today;
  } catch {
    return today;
  }
}

// 定義網站的所有路由
// 刻意不列：/canvas（CSR-only 互動工具，爬蟲拿到空殼；工具說明由教學頁承擔）、
// /schedule/submit、/songs/submit（表單頁，內容少；仍可索引、可經站內連結爬到，只是不主動提交）、/admin。tests/functions/sitemap.test.ts 鎖這份排除清單。
const urls = [
  { url: '/', changefreq: 'daily', priority: 1.0 },
  { url: '/instructions', changefreq: 'monthly', priority: 0.8 },
  { url: '/about', changefreq: 'monthly', priority: 0.7 },
  { url: '/privacy', changefreq: 'monthly', priority: 0.6 },
  { url: '/terms', changefreq: 'yearly', priority: 0.3 },
  { url: '/faq', changefreq: 'monthly', priority: 0.6 },
  { url: '/support', changefreq: 'monthly', priority: 0.5 },
  { url: '/about/creator', changefreq: 'yearly', priority: 0.4 },
  { url: '/compare', changefreq: 'monthly', priority: 0.7 },
  { url: '/schedule', changefreq: 'hourly', priority: 0.8 },
  { url: '/status', changefreq: 'daily', priority: 0.4 },
  { url: '/vtubers', changefreq: 'daily', priority: 0.7 },
  { url: '/songs', changefreq: 'weekly', priority: 0.6 },
  { url: '/reports', changefreq: 'monthly', priority: 0.6 },
  { url: '/reports/taiwan-vtuber-streaming-hours', changefreq: 'monthly', priority: 0.7 },
  { url: '/reports/taiwan-vtuber-debut-trends', changefreq: 'monthly', priority: 0.7 },
  { url: '/reports/taiwan-vtuber-subscriber-growth', changefreq: 'monthly', priority: 0.7 },
  ...GUIDE_SLUGS.map((s) => ({
    url: `/instructions/${s}`, changefreq: 'monthly', priority: 0.6,
  })),
].map((u) => ({ ...u, lastmod: gitLastMod(ROUTE_SOURCES[u.url]) }));

// 網站主機名
const hostname = 'https://multistreaming.org';

// 輸出文件路徑
const outputPath = path.resolve(__dirname, '..', 'sitemap.xml');

localeModule
  .then(({ HREFLANGS, withLang, alternates }) => {
    // 創建 sitemap stream
    const sitemap = new SitemapStream({ hostname });
    // 每條路由輸出英文與繁中兩筆，各帶 en／zh-TW／x-default 的 xhtml:link（Google 用它配對語言版本）
    urls.forEach((u) => {
      const links = alternates(hostname, u.url).map(({ hreflang, href }) => ({ lang: hreflang, url: href }));
      for (const lang of HREFLANGS) {
        sitemap.write({ ...u, url: withLang(lang, u.url), links });
      }
    });

    // 結束 stream
    sitemap.end();

    return streamToPromise(sitemap);
  })
  .then((xml) => {
    // 先寫暫存檔再改名：多支測試並行重產時，讀的一方不會讀到寫到一半的檔
    const tmp = `${outputPath}.${process.pid}.tmp`;
    writeFileSync(tmp, xml);
    renameSync(tmp, outputPath);
    console.log(`✅ Sitemap 已成功生成: ${outputPath}`);
  })
  .catch((error) => {
    console.error('❌ 生成 sitemap 時發生錯誤:', error);
    process.exit(1);
  });

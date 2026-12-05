/**
 * 站外連結的單一來源（官方帳號、贊助、聯盟、回饋表單）。
 * 純 TS、零 import：index.html 的 JSON-LD 無法 import 本檔，改 URL 時請同步 index.html 的 sameAs。
 */
/** 開發者對外顯示的名稱（index.html 的 JSON-LD 與 functions/lib/seo-meta.js 無法 import，改名時一併改） */
export const CREATOR_NAME = '宅熊 (HsiungShao)';
/** 開發者聯絡與合作洽詢信箱；畫面上一律用 components/EmailLink 顯示 */
export const CONTACT_EMAIL = 'jerry29221979@gmail.com';
/** 開發者個人網站 */
export const PERSONAL_SITE_URL = 'https://hsiung-shao.github.io';
/** 作者個人頁：用於作者身分（JSON-LD sameAs、創作者頁） */
export const GITHUB_URL = 'https://github.com/Hsiung-Shao';
/** 公開原始碼 repo：用於關於頁、設定、首頁的 GitHub 按鈕 */
export const GITHUB_REPO_URL = 'https://github.com/Hsiung-Shao/Multi-Stream';
export const DISCORD_URL = 'https://discord.gg/47kauArepY';
export const X_URL = 'https://x.com/Hsiungshao';
export const COFFEE_URL = 'https://buymeacoffee.com/hsiung';
export const PATREON_URL = 'https://www.patreon.com/HsiungShao';
export const FEEDBACK_FORM_URL = 'https://forms.gle/AjG922YrXFbyAdBa6';
/** ExitLag 聯盟連結（頁面上須附揭露，rel="sponsored"） */
export const EXITLAG_AFFILIATE_URL = 'https://www.exitlag.com/refer/10318098';

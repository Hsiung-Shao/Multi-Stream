import { expect, it } from 'vitest';
import i18n, { ensureLanguageLoaded } from '../../src/i18n/i18n';

// 頻道名、直播標題、投稿歌名都會當變數傳進 t()，內容不是我們控制的。
// i18next 26.4.4 以前，值裡有沒關的 "$t(" 會讓處理時間隨長度倍增（每多一個字母約兩倍），40 個字母就卡死整頁。
// 這裡只用 23 個字母：舊版約 2 秒而失敗，不會讓測試程序停住。
it('變數值含沒關的 $t( 時，t() 不會卡住，也照原文顯示', async () => {
    await ensureLanguageLoaded('zh-TW');
    const name = '$t(' + 'a'.repeat(23);

    const start = performance.now();
    const text = i18n.getFixedT('zh-TW', 'common')('empty_state.favorites_add_one', { name });
    const elapsed = performance.now() - start;

    expect(text).toContain(name);
    expect(elapsed).toBeLessThan(200);
}, 30_000);

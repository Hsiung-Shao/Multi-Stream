// 截圖專用的 vite 設定：沿用專案的 vite.config.ts，只關掉 HMR 與檔案監看。
// 拍攝途中有人改到原始碼時，dev server 不會整頁重載（重載會清掉腳本剛放進畫布的狀態，拍到空畫面）。
import { defineConfig, mergeConfig } from 'vite';
import base from '../vite.config';

export default defineConfig(async (env) => {
    const b = typeof base === 'function' ? await base(env) : base;
    return mergeConfig(b, { server: { hmr: false, watch: { ignored: ['**/*'] } } });
});

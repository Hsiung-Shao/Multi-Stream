# MultiStream Hub

## 開發流程(詳見 vault:wiki/開發技術/開發流程 grill-me × OpenSpec × pstack)
- pstack 是底層:實作一律在 /poteto-mode 下進行,遵循 pstack 原則。
- 規格來源是 openspec/。有 active change 時,tasks.md 是唯一的功能任務清單;
  poteto-mode 的 playbook 只當流程步驟,不另外規劃功能。
- 勾選 task 前,用本專案的 verification skill 實際驗證對應 Scenario;build 通過不算驗證。
- /opsx:archive 前必須先跑 /interrogate 和 /deslop。
- 小改動(文案、樣式、單檔且不改行為)跳過 grill-me 和 OpenSpec,直接做。
- 全域守則優先於 pstack:push、對外訊息、刪除一律先問,即使 pstack 的
  playbook、Autonomy 或 worker.md 寫可以直接做。派子代理必帶 model 與 effort。
- 暫時不開 PR:playbook 結尾的 opening-a-pr 步驟一律跳過(待辦清單記
  `skip: 暫不開 PR`),做到本機 commit 為止。babysit、shipping、fix-ci 這類
  PR 流程也先不用。

## 這個專案的事實
- 分支:開發在 `next`,`main` 是正式站(multistreaming.org)。不走 PR,改動以本機 commit 收進 `next`;
  新工作從 `origin/next` 開 worktree。
- 資料庫:`main`、`next`、`dev` 共用同一個正式 Supabase 資料庫。碰資料庫先備份、先在本機 Supabase 驗證;
  migration 與 Edge Function 部署要先問。根目錄的 `.dev.vars` 指向正式站,不要在根目錄跑 `wrangler pages dev`。
- 檢查指令:`npm run build`(含 sitemap、SSR 預渲染)、`npm run typecheck`(tsc,2026-12-11 起 0 錯誤,
  要保持 0)、`npm run test -- --run`(vitest;不加 `--run` 會停在 watch 模式)。新 worktree 先 `npm ci`。
- 驗證:`.claude/skills/verify/`(`/verify`)。先讀它的 `SKILL.md` 與 `features/README.md`;
  預設的 hermetic 層不會連到任何正式後端,需要真的 `/api` 或資料庫時用它的 fullstack 層(本機 Supabase)。
- 介面有 en、zh-TW、zh-CN、ja、ko 五種語言(`src/i18n/locales/`);新增文案至少要同時有 en 與 zh-TW。
- `.gitignore` 只放行 `.claude/commands/` 與 `.claude/skills/`;其他 `.claude/` 底下的檔案不進版控。
- 實作不用 `/opsx:apply`(和 /poteto-mode 重複);OpenSpec 只用 propose、explore、archive。
- `AGENT_TEAM.md` 已停用,只留作歷史參考。

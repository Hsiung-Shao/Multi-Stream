## Why

「分享畫布」（`/canvas?streams=…`）已經上線，但行為只寫在程式註解與單元測試裡，沒有規格，verification skill 也沒有涵蓋這個入口。之後改畫布或路由時，沒有東西能說明哪些行為不能變，也沒有辦法實際驗證。

## What Changes

- 把現有的分享連結行為寫成基準規格：開啟連結還原直播、連結格式與容錯、分享按鈕。
- verification skill 補上分享連結的 journey 與功能檔，讓每個 Scenario 都能實際跑。
- harness 補兩個觀察能力：讀剪貼簿、攔截瀏覽器的 prompt 對話框。
- 修一個寫規格時用 journey 抓到的缺陷：分享連結一次加入多個 Twitch 頻道時，同一毫秒加入的兩台會拿到相同的串流 ID，後一台顯示成前一台的頻道（17 台的連結實測 16 個播放器裡只有 13–14 個不重複）。改成每台都拿到不重複的 ID。
- 除了上面這個修正，產品行為不變。

## Capabilities

### New Capabilities
- `canvas-share-link`: 用一條 `/canvas?streams=…` 連結分享目前畫布上的直播，以及開啟這種連結時畫布如何還原。

### Modified Capabilities

（無）

## Impact

- 新增 `openspec/specs/canvas-share-link/spec.md`（歸檔後）。
- `.claude/skills/verify/`：`verify.mjs`、`journeys.mjs`、`features/`。
- `src/store/useStreamStore.ts` 的 `addStream`（串流 ID 的產生方式）與對應的單元測試。
- 不影響資料庫、API；串流 ID 仍是數字，已存在本機的畫布資料不用轉換。

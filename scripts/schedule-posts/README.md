# schedule-posts：社群週表圖解析（本機＋Claude Desktop 排程讀圖）

台 V 多數把週表做成圖片貼在 YouTube 社群或 X、不開待機室，週表「即將開台」因此抓不到。
這套在**這台主機**上跑，讀圖由 **Claude Desktop 排程任務本身**完成（不接 Anthropic API、沒有 API 費用）：

```
x-handles 從 YouTube「關於」頁取本人填的 X 帳號 → fxtwitter 個人資料名稱對得上才寫 vtubers.x_url（只補空的）
          → 對不上的列進 work/x-handles-review.csv 人工看
collect   YouTube：抓頻道貼文頁（零 API 配額）；X：每個帳號一天一次抓 fxtwitter 媒體分頁（x_url 有值的 T1 VTuber）
          → 有圖且文字含週表關鍵字的新貼文 → 下載圖到 work/images/ → 寫 work/candidates.json 與 work/INSTRUCTIONS.md
（排程中的 Claude 讀 INSTRUCTIONS.md、用 Read 看每張圖、寫 work/results.json）
second    挑出看不準的與約一成抽查的 → 寫 work/SECOND.md（看不到第一次的答案）
（另一個模型的子代理讀 SECOND.md、看圖、寫 work/results-second.json）
apply     規則檢查＋兩次結果逐日比對 → 寫 streams（source=community_post）或略過，不進人工審核
          → 同一份週表 YouTube 與 X 都貼時，依發文時間只留較新的 → 每篇記 schedule_community_posts（去重、稽核、屬於哪一批）
health    排程停了、來源停了、抽查不一致太多、貼文量驟降 → 印 ALERT，由排程任務推播；後台總覽同時亮燈
```

X 來源靠第三方免費服務 fxtwitter（`api.fxtwitter.com`）。X 服務條款不允許未授權爬取，fxtwitter 也可能隨時失效或限流；
失效時只有 X 來源停擺（collect 會記 `x.stoppedBy`），YouTube 來源不受影響。

Light 排程每 10 分鐘會把這些場次與待機室合併（待機室出現就併掉）並發布 snapshot；腳本本身不碰 snapshot。
決策與資料用法：Obsidian `multi-stream/10 決策紀錄/.../2026-10-05-multi-stream-社群週表圖片解析與投稿`。

## 企業勢優先、今天以前、時間未定（2026-10-14）

- 企業勢優先：名冊與候選都把企業勢（本人或父團屬 agency，或有效中的合作藝人關係）排在前面。游標改存 `0:<頻道ID>`（企業勢）／`1:<頻道ID>`（個人勢），舊格式游標會從頭開始，屬預期。`candidates.json` 排序為企業勢在前、同組新貼文在前（2026-12-23 試跑：原本舊的在前，一輪只讀 80 張時約一半是上週的）；apply 寫入時另外依發文時間由舊到新。貼文文字自己寫的日期範圍已經結束的不抓（`weekEnded`）。
- `past_day`：日期早於今天（台北）的列一律剔除，不論有沒有時間，也不算可疑列；今天的列仍適用「已過 3 小時」的 `past`。
- 時間未定（`streams.time_tbd`）：有日期、不是休息日、沒寫時間的列照收，`time=null`、`scheduled_start`＝台北當天 00:00，寫入時 `time_tbd=true`。同一天已有具體時間的列時，時間未定列剔除為 `duplicate`；同日兩個時間未定列只留第一個。
- 合併（資料庫函式 `schedule_merge_apply`）：時間未定列只併入、或因主場次結束而過期於「開始時間不早於這列發文時間（`announced_at`；沒有才用寫入時間 `created_at`）」的場次；同一篇貼文／同一筆投稿同一天已有具體時間的列時，時間未定列不參與合併（那一天的開台由具體時間列代表）。

- 改時間（2026-12-23）：同一天剛好一場有時間的預告與一場真實場次、相差 3 小時內時也併成一場。

## 不需人工審核（2026-12-23）

- 信心分數沒有鑑別力，只用來挑誰要重讀。整體 < 0.75、任一列 < 0.6、可疑的列比通過的多、或星期全部對不上 → 重讀；另外依貼文編號固定抽約一成重讀，用來量錯誤率。
- 兩次逐日比對：一致就寫；時間不同 → 那天改「時間未定」；平台不同 → 「平台未定」；只有一次說有開台 → 那天不寫也不撤舊的；過半天數不一致、或第二次認為不是週表 → 整篇略過（`status='skipped'`，`error` 是原因）。
- 看不準但還沒有第二次結果：留到下一輪，再沒有就略過。抽查的沒有第二次結果時照第一次寫。
- 平台看不出來，或標 Twitch 但沒登錄 Twitch 頻道 → `platform_tbd=true`，`platform`／`channel_id` 固定放 YouTube 當佔位，不能拿來顯示。
- 新週表把某天改成休息、或整週休息，也會撤掉舊週表那幾天的場次。
- 每一輪是一個批次（`schedule_post_batches`）。發現一整輪寫錯：`batches` 查編號 → `revert <編號>` 預覽 → 加 `--yes` 執行。只動還沒開台的場次，被它撤掉的舊場次會恢復。

## 設定

1. 複製 `.env.example` 為 `.env`（已 gitignore），填入正式站 `SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`（Supabase 後台 Project Settings → API）。
2. 正式站要先套 migration `20261005100000_schedule_community_posts.sql`、`20261222022217_schedule_autopublish.sql`，Edge Function schedule-light／heavy／live 要重新部署（排除沒有影片 ID 的來源）。

## 手動用法

```bash
# 抓候選（不寫庫；只寫 work/）
node scripts/schedule-posts/run.mjs collect --limit 50

# 排程中的 Claude（或你自己）看圖後寫 work/results.json，然後：
node scripts/schedule-posts/run.mjs second            # 挑要重讀的；SECOND=0 就不用第二次讀圖
node scripts/schedule-posts/run.mjs apply --dry-run   # 只印決策
node scripts/schedule-posts/run.mjs apply             # 真寫
node scripts/schedule-posts/run.mjs health            # 印出要提醒的問題（同一問題一天一次）

# 整批復原
node scripts/schedule-posts/run.mjs batches
node scripts/schedule-posts/run.mjs revert <批次編號>        # 預覽
node scripts/schedule-posts/run.mjs revert <批次編號> --yes  # 執行

# 本地 Supabase（連線由 supabase status 取得）
node scripts/schedule-posts/run.mjs collect --env local --channel UCswRX8mNNdn1fjRctZqzjgA

# X 帳號補齊：先 dry-run 看報表（work/x-handles-review.csv），再真寫
node scripts/schedule-posts/run.mjs x-handles --dry-run
node scripts/schedule-posts/run.mjs x-handles --limit 200

# 不看間隔重掃 X，只掃 30 個帳號
node scripts/schedule-posts/run.mjs collect --limit 1 --x --x-limit 30
```

參數：`collect|second|apply|x-handles|health|batches|revert`、`--env prod|local`、`--limit N`、`--channel UC…`、`--reset`（游標歸零）、`--dry-run`（apply／x-handles）、
`--x`／`--no-x`／`--x-limit N`（collect）、`--recheck`（x-handles 忽略 30 天內查過的紀錄）。

X 帳號比對規則（`lib/xhandles.mjs` 的 `nameMatches`）：X 帳號與站內 slug（取自 YouTube handle）相同；或名稱互相包含；
或 X 簡介提到名稱；或名稱拆段（漢字／假名段 ≥2 字、英數段 ≥4 字且非 Vtuber 之類通用字）有一段出現在 X 名稱。
日文漢字與中文異體（姫／姬）、片假名對羅馬字（ヤスミ／Yasumi）比不出來，會進待人工清單。

注意：repo 根目錄的 `.dev.vars` 的 `SUPABASE_URL` 指向**正式站**，所以 `--env local` 不讀它，而是用 `supabase status` 的本地 API_URL，
並以網址防呆（local 只接受 127.0.0.1／localhost；prod 拒絕本地網址）。

## 排程（Claude Desktop 排程任務）

任務 `schedule-posts-vision`（2026-10-05 建立，`~/.claude/scheduled-tasks/schedule-posts-vision/SKILL.md` 可改）：每天 10:00、22:00，
在 repo 目錄跑 `x-handles --limit 200` → `collect` → 讀 `work/INSTRUCTIONS.md`、逐張看圖、寫 `work/results.json` → `second` → 子代理讀 `work/SECOND.md` → `apply` → `health` → 回報統計。
排程只在 Claude Desktop 開著時執行；關著的期間錯過的會在下次開啟時補跑一次。排程工具沒有「指定模型」欄位，
用的是 App 新 session 的預設模型（主讀圖固定 Opus，2026-12-22 使用者裁定；第二次讀圖用 Sonnet 子代理）。

## 保護與成本

- 每日最多 300 張（`VISION_DAILY_CAP`，算 `schedule_community_posts` 當日列數）；每頻道每輪最多 2 張。
- 同一篇貼文只處理一次（`schedule_community_posts.post_id`），30 天內不重看；上一輪沒結果的候選會留在 `candidates.json` 併入下一輪。
- 連續 10 個頻道抓不到貼文頁 → 判定限流停止，游標停在連續成功的最後一處，下次續跑。
- 寫入前的規則：日期落在發文日 −1～+10 天（圖上明寫月日時到 +31 天）、時間合法、圖上的星期和日期對得上、剔除休息日與已過 3 小時的列。
- 新週表取代舊週表，依**發文時間**：同一人、日期重疊、還沒開台的舊列，若來自較舊的貼文就改 `canceled`；若已有較新的貼文涵蓋同一段日期，這篇不寫（記 `error='superseded'`）。
- X：fxtwitter 每次請求間隔 1 秒；讀 `/2/profile/<帳號>/media`（`/statuses` 從 2026-12-11 起約九成回 500）。404 也不可靠：失敗的帳號排到這一輪最後再試，最多 3 次；連續 6 輪都 404 才改成一週查一次。429 或連續 10 個失敗（不含 404）就停。每個帳號的上次成功時間記在 `state.json` 的 `xAccounts`，超過 20 小時才重掃，沒掃到的下一輪自動補。X 圖取 `?name=large`（orig 常有數 MB 會逾時）。
- x-handles：只補 `x_url` 空白的人；查過的記在 `state.json` 的 `xHandles.checked`，30 天內不重查（暫時性錯誤不記，下次重試）。
- 待人工清單：`work/x-handles-review.csv` 只放這一輪；歷次都累積在 `work/x-handles-review-all.csv`（第一欄是日期）。CSV 會把 `= + - @` 開頭的外部字串加 `'`，避免 Excel 當公式執行。
- YouTube 貼文只有相對時間（「2 天前」），推回的發文時間誤差可達一天。所以兩篇發文時間在 36 小時內、且有一邊是 YouTube 時，視為同一份週表：不取代，只補另一篇沒寫到的日期（`supersede` 的 `skipDates`；2026-10-08 515 的 X 週表曾因此被整篇略過、少了一場）。兩篇都是 X 時時間精確，照常新的取代舊的。
- 進度檔與工作目錄依環境分開：正式站 `state.json`＋`work/`、本地 `state.local.json`＋`work-local/`（都已 gitignore）。共用時本地測試會讓正式站跳過資料（2026-10-08 實際發生過）。

## 觀察

```sql
select status, count(*) from schedule_community_posts where created_at >= now() - interval '1 day' group by status;
select count(*) from streams where source = 'community_post' and status = 'scheduled';
select post_id, error, text_excerpt from schedule_community_posts where status = 'skipped' order by created_at desc limit 20;
select schedule_posts_health();  -- service_role
```

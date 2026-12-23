# 週表與歌回互相連結

週表與個人頁上，結束的 YouTube 歌回沒有時間軸時可以就地補；`/songs` 的 VTuber 頁與單場頁連回個人週表。

## Sub-features

- `link-person-missing` 個人頁的「補時間軸」、「幫忙補資料」區塊、缺時間軸清單，點了帶入影片。
- `link-person-only-missing` 沒有已整理的歌回時仍列出缺的場次。
- `link-person-empty` 沒有場次時「幫忙補資料」仍在。
- `link-catalog-unavailable` 歌回目錄讀不到時不顯示「補時間軸」。
- `link-schedule-recent` 週表「剛結束」的「補時間軸」。
- `link-schedule-recent-mobile`、`link-schedule-recent-desktop` 375 與 1440 寬時名字與標題不被擠掉。
- `link-songs-vtuber` 下一場歌回優先、缺時間軸清單、單場頁進 VTuber 頁與個人週表。
- `link-songs-live` 正在直播。
- `link-songs-schedule-unavailable` 週表資料讀不到時整塊不顯示。
- `link-suggest-vtuber` 找不到人時的推薦連結（投稿頁與 `/songs` 搜尋）。
- `link-mobile` 375px 寬沒有橫向捲動。

## How to get to it (user POV)

- `/schedule` 的「剛結束」、`/schedule/<slug>` 的「最近 90 天」與左欄。
- `/songs` 點 VTuber（`/songs?vtuber=<id>`）或點一場歌回（`/songs?v=<影片 id>`）。
- `/songs/submit` 的 VTuber 欄。

## Driving it with verify.mjs

Preconditions:

- `node .claude/skills/verify/verify.mjs doctor` 回 `DOCTOR OK`。
- 場次與 `/songs` 用的 `vtubers` 內嵌查詢由 journey 的 `routeState.restResponses` 指定，歌回目錄由 `apiResponses['GET /api/songs/catalog']` 指定。

- **整組跑。** `node .claude/skills/verify/verify.mjs run link-person-missing link-person-only-missing link-person-empty link-catalog-unavailable link-schedule-recent link-schedule-recent-mobile link-schedule-recent-desktop link-songs-vtuber link-songs-live link-songs-schedule-unavailable link-suggest-vtuber link-mobile`。最後一行 `VERIFY PASS（12/12）`。
- **場次列。** 「補時間軸」是 `a[href*="/songs/submit?v="]`，「歌單」是 `a[href*="/songs?list="]`。
- **補資料區塊。** `[aria-labelledby=person-help]` 有三列，每列第二行是生效方式。
- **缺時間軸清單。** `[data-missing-timelines]`。個人頁先列 3 場，`/songs` 先收合。
- **歌回頁的週表區塊。** `[data-vtuber-schedule]`。

## Gotchas

- 個人頁對 `streams` 查兩次（`status=eq.ended` 與其他）。假後端兩次都回全部的話，場次會重複。
- 影片 id 要剛好 11 碼，否則不會顯示「補時間軸」。
- 歌回目錄讀不到時會重試一次。驗「沒有補時間軸」前先確認重試過。
- 內嵌查詢（`vtubers?select=…,active:streams(…)`）的寫法對不對，只有真的 PostgREST 才驗得到，這一層驗不到。

-- 資料報告〈台灣 VTuber 出道與生態〉快照（唯讀）。
-- 用法：對正式庫執行，回傳單一 JSON 欄 → 原樣存成 src/data/reports/debut-trends-<YYYY-MM>.json。
-- 口徑：台灣籍（nationality='TW'），排除公司官方頻道（is_official，與名冊 rosterSource 一致）；出道日取 vtubers.debut_date（外部名單匯入，不是每位都有）；
-- 畢業＝activity='graduate'（名單狀態）；近 30 天有開台＝last_live_at 在快照前 30 天內；
-- 平台＝vtuber_channels 有 status='active' 的頻道（vtubers.youtube_channel_id 等舊欄位已不維護）。
-- 企業勢＝與週表篩選同一規則（src/features/schedule/filters.ts matchesAgency）：所屬團體 kind='agency'，
-- 或目前有效的合作藝人連結到 agency；依快照當下名冊的 group_id 判定（已畢業者多半保留原公司 group_id，仍算企業勢）。
with v as (
  select v.debut_date, v.activity, v.last_live_at,
         exists (select 1 from vtuber_channels c where c.vtuber_id = v.id and c.platform = 'youtube' and c.status = 'active') as has_yt,
         exists (select 1 from vtuber_channels c where c.vtuber_id = v.id and c.platform = 'twitch' and c.status = 'active') as has_tw,
         coalesce(g.kind = 'agency', false) or exists (
           select 1 from vtuber_group_links l join vtuber_groups lg on lg.id = l.group_id
           where l.vtuber_id = v.id and l.role = 'collaborator' and lg.kind = 'agency'
             and (l.since is null or l.since <= now()) and (l.until is null or l.until > now())
         ) as corp
  from vtubers v left join vtuber_groups g on g.id = v.group_id
  where v.nationality = 'TW' and not coalesce(v.is_official, false)
), d as (
  select *, extract(year from debut_date)::int as y,
         last_live_at >= now() - interval '30 days' as live30
  from v where debut_date is not null
)
select json_build_object(
  'generatedAt', to_char(now() at time zone 'Asia/Taipei', 'YYYY-MM-DD'),
  'totalVtubers', (select count(*) from v),
  'withDebutDate', (select count(*) from d),
  'debutRange', json_build_object('from', (select min(debut_date)::text from d), 'to', (select max(debut_date)::text from d)),
  -- 每年一列：出道數、其中企業勢、目前已畢業、近 30 天有開台
  'byYear', (select json_agg(json_build_object('year', y, 'debuts', n, 'corporate', c, 'graduated', gr, 'live30', l) order by y) from (
      select y, count(*) n, count(*) filter (where corp) c,
             count(*) filter (where activity = 'graduate') gr, count(*) filter (where live30) l
      from d group by y) x),
  -- byMonth[0]＝1 月；只計完整年份 2021–2025，避免 2026 名單延遲拉偏
  'monthYears', json_build_object('from', 2021, 'to', 2025),
  'byMonth', (select json_agg(coalesce(n, 0) order by m) from generate_series(1, 12) m
              left join (select extract(month from debut_date)::int mm, count(*) n from d where y between 2021 and 2025 group by 1) x on x.mm = m),
  -- byDow[0]＝週一 … [6]＝週日，全部有出道日者
  'byDow', (select json_agg(coalesce(n, 0) order by g) from generate_series(1, 7) g
            left join (select extract(isodow from debut_date)::int dd, count(*) n from d group by 1) x on x.dd = g),
  'platforms', (select json_build_object(
      'both', count(*) filter (where has_yt and has_tw),
      'youtubeOnly', count(*) filter (where has_yt and not has_tw),
      'twitchOnly', count(*) filter (where has_tw and not has_yt),
      'none', count(*) filter (where not has_yt and not has_tw)) from v),
  'activity', (select json_build_object(
      'active', count(*) filter (where activity = 'active'),
      'preparing', count(*) filter (where activity = 'preparing'),
      'graduate', count(*) filter (where activity = 'graduate'),
      'other', count(*) filter (where activity is null or activity not in ('active', 'preparing', 'graduate'))) from v),
  'corporate', (select count(*) filter (where corp) from v),
  'live30', (select count(*) filter (where last_live_at >= now() - interval '30 days') from v)
) as report;

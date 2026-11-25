-- 資料報告〈台灣 VTuber 訂閱數成長〉快照（唯讀）。
-- 用法：對正式庫執行，回傳單一 JSON 欄 → 原樣存成 src/data/reports/subscriber-growth-<YYYY-MM>.json。
-- 口徑：台灣籍 VTuber（排除公司官方頻道 is_official）的有效頻道（vtuber_channels.status='active'），期初／期末取 vtuber_channel_metrics_daily 當天數值；
-- 只計兩天都有數字且期初 > 0 的頻道。YouTube 為公開訂閱數（API 只給 3 位有效數字），Twitch 為追隨者數。
-- 開台場次＝同期間該頻道（streams.channel_id）已結束、有起訖時間、非週表框的直播；
-- 與〈開台時段〉不同，這裡「不」排除 merged_with：雙平台同步開台時兩邊頻道都真的開了台，各算一場。
-- 企業勢＝與週表篩選同一規則（src/features/schedule/filters.ts matchesAgency）。
-- 級距（期初）：0＝<1k、1＝1k–10k、2＝10k–100k、3＝≥100k；開台分組：0＝0 場、1＝1–9、2＝10–29、3＝30 場以上。
with params as (
  select date '2026-10-01' as d0, date '2026-11-24' as d1,
         timestamptz '2026-10-01 00:00+08' as t0, timestamptz '2026-11-25 00:00+08' as t1
), ch as (
  select c.id, c.platform, c.vtuber_id,
         coalesce(g.kind = 'agency', false) or exists (
           select 1 from vtuber_group_links l join vtuber_groups lg on lg.id = l.group_id
           where l.vtuber_id = v.id and l.role = 'collaborator' and lg.kind = 'agency'
             and (l.since is null or l.since <= now()) and (l.until is null or l.until > now())
         ) as corp
  from vtuber_channels c join vtubers v on v.id = c.vtuber_id left join vtuber_groups g on g.id = v.group_id
  where v.nationality = 'TW' and not coalesce(v.is_official, false) and c.status = 'active'
), m as (
  select d.channel_id,
         max(d.subscriber_count) filter (where d.metric_date = p.d0) as s0,
         max(d.subscriber_count) filter (where d.metric_date = p.d1) as s1
  from vtuber_channel_metrics_daily d, params p
  where d.metric_date in (p.d0, p.d1) group by 1
), st as (
  select s.channel_id, count(*) as n
  from streams s, params p
  where s.status = 'ended' and coalesce(s.is_schedule_frame, false) = false
    and s.actual_start is not null and s.actual_end is not null and s.actual_end > s.actual_start
    and s.actual_start >= p.t0 and s.actual_start < p.t1
  group by 1
), b as (
  select ch.platform as pf, ch.corp, m.s0, m.s1, (m.s1 - m.s0)::numeric / m.s0 as g,
         case when m.s0 < 1000 then 0 when m.s0 < 10000 then 1 when m.s0 < 100000 then 2 else 3 end as tier,
         case when coalesce(st.n, 0) = 0 then 0 when st.n < 10 then 1 when st.n < 30 then 2 else 3 end as act
  from ch join m on m.channel_id = ch.id
  left join st on st.channel_id = ch.id
  where m.s0 > 0 and m.s1 is not null
), grp as (
  -- 每組：頻道數、成長中位數（%，兩位小數）、增加／持平／減少數
  select k, platform, key, json_build_object(
           'channels', count(*),
           'medianPct', round(percentile_cont(0.5) within group (order by g)::numeric * 100, 2),
           'up', count(*) filter (where s1 > s0),
           'flat', count(*) filter (where s1 = s0),
           'down', count(*) filter (where s1 < s0)) as o
  from (
    select 'all' k, 'all' platform, 0 key, b.* from b
    union all select 'platform', pf, 0, b.* from b
    union all select 'tier', pf, tier, b.* from b
    union all select 'activity', 'all', act, b.* from b
    union all select 'corp', 'all', corp::int, b.* from b
  ) u group by k, platform, key
)
select json_build_object(
  'period', json_build_object('from', '2026-10-01', 'to', '2026-11-24'),
  'generatedAt', to_char(now() at time zone 'Asia/Taipei', 'YYYY-MM-DD'),
  'all', (select o from grp where k = 'all'),
  'byPlatform', (select json_object_agg(platform, o) from grp where k = 'platform'),
  -- byTier.youtube[0..3]／byTier.twitch[0..3]，依級距排序
  'byTier', (select json_object_agg(platform, arr) from (
      select platform, json_agg(o order by key) arr from grp where k = 'tier' group by platform) x),
  -- byActivity[0..3]：0 場、1–9、10–29、30+
  'byActivity', (select json_agg(o order by key) from grp where k = 'activity'),
  'bySegment', (select json_object_agg(case when key = 1 then 'corporate' else 'independent' end, o) from grp where k = 'corp')
) as report;

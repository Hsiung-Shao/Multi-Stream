// scripts/schedule-posts/lib/priority.mjs：企業勢優先的名冊排序、游標續掃、候選排序。
// T 編號對應計畫〈社群週表讀圖排程調整〉的測試規格表
import { describe, expect, it } from 'vitest';
import { agencyVtuberIds, dueXPeople, resumeIndex, rosterKey, sortCandidates, sortRoster, youtubeFreshCount } from '../../scripts/schedule-posts/lib/priority.mjs';

const TODAY = '2026-10-14';

describe('rosterKey／sortRoster', () => {
  it('rosterKey：企業勢前綴 0、個人勢前綴 1', () => {
    expect(rosterKey({ isAgency: true, externalId: 'UCa' })).toBe('0:UCa');
    expect(rosterKey({ isAgency: false, externalId: 'UCa' })).toBe('1:UCa');
  });

  it('T1 企業勢頻道排在名冊前面、同組依 externalId', () => {
    // 也確認回傳新陣列、不改原陣列、保留其他欄位
    const input = [
      { isAgency: false, externalId: 'UCd', name: '個人D' },
      { isAgency: true, externalId: 'UCc', name: '企業C' },
      { isAgency: false, externalId: 'UCb', name: '個人B' },
      { isAgency: true, externalId: 'UCa', name: '企業A' },
    ];
    const snapshot = input.map((c) => c.externalId);
    const out = sortRoster(input);
    expect(out.map((c) => c.externalId)).toEqual(['UCa', 'UCc', 'UCb', 'UCd']);
    expect(out[0]).toMatchObject({ name: '企業A' }); // 保留其他欄位
    expect(out).not.toBe(input);
    expect(input.map((c) => c.externalId)).toEqual(snapshot);
  });
});

describe('agencyVtuberIds', () => {
  it('T2 子團成員與有效合作藝人算企業勢、其餘不算', () => {
    // 不算：過期合作、尚未開始的合作、社團成員、沒有團體的人
    const groups = [
      { id: 'gA', kind: 'agency', parent_id: null },
      { id: 'gSub', kind: 'circle', parent_id: 'gA' }, // 企業勢子團（kind 不是 agency 也算）
      { id: 'gCircle', kind: 'circle', parent_id: null },
      { id: 'gCircleSub', kind: 'unverified', parent_id: 'gCircle' }, // 父團不是企業勢
      { id: 'gPersonal', kind: 'personal', parent_id: null },
    ];
    const vtubers = [
      { id: 'direct', group_id: 'gA' },
      { id: 'sub', group_id: 'gSub' },
      { id: 'circle', group_id: 'gCircle' },
      { id: 'circleSub', group_id: 'gCircleSub' },
      { id: 'personal', group_id: 'gPersonal' },
      { id: 'none', group_id: null },
      { id: 'collabOpen', group_id: null },
      { id: 'collabEndsToday', group_id: null },
      { id: 'collabEnded', group_id: null },
      { id: 'collabFuture', group_id: null },
      { id: 'collabSub', group_id: 'gCircle' },
      { id: 'collabCircle', group_id: null },
    ];
    const links = [
      { vtuber_id: 'collabOpen', group_id: 'gA', role: 'collaborator', since: null, until: null },
      { vtuber_id: 'collabEndsToday', group_id: 'gA', role: 'collaborator', since: '2026-01-01', until: TODAY },
      { vtuber_id: 'collabEnded', group_id: 'gA', role: 'collaborator', since: '2026-01-01', until: '2026-10-13' },
      { vtuber_id: 'collabFuture', group_id: 'gA', role: 'collaborator', since: '2026-10-15', until: null },
      { vtuber_id: 'collabSub', group_id: 'gSub', role: 'collaborator', since: TODAY, until: null },
      { vtuber_id: 'collabCircle', group_id: 'gCircle', role: 'collaborator', since: null, until: null },
    ];
    const ids = agencyVtuberIds({ groups, vtubers, links, today: TODAY });
    expect(ids).toBeInstanceOf(Set);
    expect([...ids].sort()).toEqual(['collabEndsToday', 'collabOpen', 'collabSub', 'direct', 'sub']);
  });
});

describe('resumeIndex', () => {
  const makeRoster = () => sortRoster([
    { isAgency: true, externalId: 'UCa' },
    { isAgency: true, externalId: 'UCc' },
    { isAgency: false, externalId: 'UCb' },
    { isAgency: false, externalId: 'UCd' },
  ]); // 0:UCa、0:UCc、1:UCb、1:UCd

  it('T3 游標在名冊中段 → 從下一個開始', () => {
    // 企業勢中段與個人勢中段各一
    const roster = makeRoster();
    expect(resumeIndex(roster, '0:UCa')).toBe(1);
    expect(resumeIndex(roster, '1:UCb')).toBe(3);
  });

  it('T3 游標頻道已不在名冊 → 從下一個更大的鍵開始', () => {
    // 不重複也不漏
    const roster = makeRoster();
    expect(resumeIndex(roster, '0:UCb')).toBe(1); // 下一個是 0:UCc
    expect(resumeIndex(roster, '0:UCz')).toBe(2); // 企業勢都掃完，接個人勢第一個
    expect(resumeIndex(roster, '1:UCc')).toBe(3);
  });

  it('T3 游標無效或已過最後一個 → 從頭開始', () => {
    // null、舊格式（沒有 0:／1: 前綴）、超過最後一個都回 0
    const roster = makeRoster();
    expect(resumeIndex(roster, null)).toBe(0);
    expect(resumeIndex(roster, 'UCb')).toBe(0); // 舊格式沒有 0:／1: 前綴
    expect(resumeIndex(roster, '1:UCd')).toBe(0);
    expect(resumeIndex(roster, '1:UCz')).toBe(0);
  });
});

describe('sortCandidates', () => {
  it('T4 候選企業勢在前、同組依發文時間由舊到新', () => {
    // 也確認回傳新陣列、不改原陣列
    const input = [
      { id: 'indieNew', isAgency: false, postDate: 4000 },
      { id: 'agencyNew', isAgency: true, postDate: 3000 },
      { id: 'agencyOld', isAgency: true, postDate: 1000 },
      { id: 'indieOld', isAgency: false, postDate: 500 },
    ];
    const out = sortCandidates(input);
    expect(out.map((c) => c.id)).toEqual(['agencyOld', 'agencyNew', 'indieOld', 'indieNew']);
    expect(out).not.toBe(input);
    expect(input[0].id).toBe('indieNew');
  });
});

describe('X 這一輪要掃誰', () => {
  const NOW = Date.parse('2026-12-22T12:00:00Z');
  const hoursAgo = (h: number) => new Date(NOW - h * 3600e3).toISOString();
  const opts = { now: NOW, intervalMs: 20 * 3600e3 };
  const p = (handle: string, isAgency = false) => ({ handle, isAgency });

  it('從沒掃過的都要掃，企業勢在前', () => {
    expect(dueXPeople([p('b'), p('Z', true), p('a')], {}, opts).map((x) => x.handle)).toEqual(['Z', 'a', 'b']);
  });

  it('今天成功過的不重掃，失敗的下一輪還會排到', () => {
    const accounts = { ok: { okAt: hoursAgo(12), triedAt: hoursAgo(12) }, failed: { okAt: hoursAgo(30), triedAt: hoursAgo(12) } };
    expect(dueXPeople([p('OK'), p('failed')], accounts, opts).map((x) => x.handle)).toEqual(['failed']);
  });

  it('剛失敗的排在還沒試的後面，不會每輪卡在同一批', () => {
    const accounts = { stuck: { triedAt: hoursAgo(12) } };
    expect(dueXPeople([p('stuck', true), p('waiting')], accounts, opts).map((x) => x.handle)).toEqual(['waiting', 'stuck']);
  });

  it('連續六輪查無才降為一週一次，之前照常重試', () => {
    const accounts = { gone: { triedAt: hoursAgo(48), notFound: 6 }, maybe: { triedAt: hoursAgo(48), notFound: 5 } };
    expect(dueXPeople([p('gone'), p('maybe')], accounts, opts).map((x) => x.handle)).toEqual(['maybe']);
    accounts.gone.triedAt = hoursAgo(24 * 8);
    expect(dueXPeople([p('gone')], accounts, opts)).toHaveLength(1);
  });
});

describe('youtubeFreshCount', () => {
  const now = Date.parse('2026-12-22T00:00:00Z');
  const ago = (h: number) => new Date(now - h * 3600e3).toISOString();
  const count = (r: object) => youtubeFreshCount({ total: 1500, endIdx: 900, okThisRound: 0, failed: 10, ...r }, now, 48 * 3600e3);

  it('掃到一半後停擺超過 48 小時：前半段不再算最近掃過', () => {
    expect(count({ lapStartedAt: ago(60), lapFinishedAt: ago(61) })).toBe(0);
  });
  it('這一圈還在 48 小時內：算游標前面的，扣掉這輪失敗的', () => {
    expect(count({ lapStartedAt: ago(12), lapFinishedAt: null })).toBe(890);
  });
  it('48 小時內繞完過一圈：算全部，扣掉這輪失敗的', () => {
    expect(count({ lapStartedAt: ago(1), lapFinishedAt: ago(12) })).toBe(1490);
  });
});

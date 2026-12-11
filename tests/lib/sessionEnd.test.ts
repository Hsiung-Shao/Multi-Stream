// 「這個登入怎麼結束」的跨分頁紀錄（src/lib/sessionEnd.ts）：有 Web Locks 的瀏覽器走鎖的那條路。
// jsdom 沒有 navigator.locks，這裡放一個同行程的互斥鎖當替身；真的跨分頁行為由 verify 的 account-kicked-two-tabs 驗。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { claimSessionEnd, noteKicked } from '../../src/lib/sessionEnd';

/** 一次只給一個人、照排隊順序：callback 的 promise 結束才輪到下一個 */
function stubLocks() {
    let tail: Promise<unknown> = Promise.resolve();
    const request = vi.fn((_name: string, cb: () => unknown) => {
        const run = tail.then(() => cb());
        tail = run.catch(() => {});
        return run;
    });
    vi.stubGlobal('navigator', { ...navigator, locks: { request } });
    return request;
}

beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
});

describe('claimSessionEnd（有 Web Locks）', () => {
    it('兩個分頁同時回報同一個 session：只有一個是第一個，兩邊拿到同樣的原因', async () => {
        stubLocks();
        noteKicked('s1');

        const a = claimSessionEnd('s1');
        const b = claimSessionEnd('s1');
        await vi.advanceTimersByTimeAsync(1000);

        expect([await a, await b]).toEqual([{ reason: 'kicked', first: true }, { reason: 'kicked', first: false }]);
    });

    it('第一個回報的人馬上拿到結果，但鎖多握一下：下一個分頁要等到寫入同步過去之後才讀', async () => {
        stubLocks();
        let first: unknown = null;
        let second: unknown = null;
        void claimSessionEnd('s1', 'user').then(r => { first = r; });
        void claimSessionEnd('s1').then(r => { second = r; });

        await vi.advanceTimersByTimeAsync(50);
        expect(first).toEqual({ reason: 'user', first: true });
        expect(second).toBeNull();

        await vi.advanceTimersByTimeAsync(1000);
        expect(second).toEqual({ reason: 'user', first: false });
    });

    it('鎖拿不到（瀏覽器拒絕）：照樣回報，不會卡住', async () => {
        vi.stubGlobal('navigator', { ...navigator, locks: { request: () => Promise.reject(new Error('SecurityError')) } });

        await expect(claimSessionEnd('s1')).resolves.toEqual({ reason: 'expired', first: true });
    });
});

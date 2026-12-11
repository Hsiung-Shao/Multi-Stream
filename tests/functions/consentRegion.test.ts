// /api/consent-region：歐洲經濟區、英國、瑞士回 cmp=true，其他（含查不到國家）回 false；回應不可進共用快取
import { describe, it, expect } from 'vitest';
// @ts-expect-error functions 目錄的 ESM JS 無型別宣告
import { onRequestGet } from '../../functions/api/consent-region.js';

async function ask(country?: string) {
    const request = new Request('https://multistreaming.org/api/consent-region');
    if (country !== undefined) Object.defineProperty(request, 'cf', { value: { country } });
    const res: Response = await onRequestGet({ request });
    return { res, body: await res.json() as { cmp: boolean } };
}

describe('/api/consent-region', () => {
    it.each(['DE', 'FR', 'NO', 'IS', 'GB', 'CH', 'gb'])('%s 交給 Google CMP', async (c) => {
        expect((await ask(c)).body).toEqual({ cmp: true });
    });

    it.each(['TW', 'US', 'JP', 'HK', 'XX', 'T1', ''])('%s 維持本站橫幅', async (c) => {
        expect((await ask(c)).body).toEqual({ cmp: false });
    });

    it('查不到國家（沒有 request.cf）維持本站橫幅', async () => {
        expect((await ask()).body).toEqual({ cmp: false });
    });

    it('依訪客 IP 決定，不可被共用快取', async () => {
        expect((await ask('DE')).res.headers.get('Cache-Control')).toBe('private, no-store');
    });
});

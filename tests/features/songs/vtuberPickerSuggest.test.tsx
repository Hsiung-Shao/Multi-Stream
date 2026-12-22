// VTuber 選擇器找不到人時的推薦連結：投稿頁顯示、後台不顯示。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../../../src/i18n/i18n';
import { VtuberPicker } from '../../../src/features/songs/components/VtuberPicker';

const show = (suggest?: boolean) => render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <VtuberPicker value={null} onChange={() => {}} suggest={suggest} />
    </QueryClientProvider>,
);
const search = (name: string) => fireEvent.change(screen.getByRole('textbox'), { target: { value: name } });

beforeEach(async () => {
    await i18n.changeLanguage('zh-TW');
    vi.stubGlobal('fetch', vi.fn(async (u: RequestInfo | URL) => new Response(JSON.stringify(String(u).includes('supabase-config') ? { url: 'https://x.test', anonKey: 'k' } : []), { status: 200 })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('VtuberPicker 推薦連結', () => {
    it('投稿頁：開新分頁並帶入搜尋的名字', async () => {
        show(true);
        search(' 新人小夜 ');
        const link = await screen.findByRole('link', { name: /新人小夜/ });
        expect(link.getAttribute('href')).toBe(`/zh-TW/schedule/submit?name=${encodeURIComponent('新人小夜')}`);
        expect(link.getAttribute('target')).toBe('_blank');
    });

    it('後台：只顯示找不到，沒有連結', async () => {
        show();
        search('新人小夜');
        await screen.findByText(i18n.t('songs:editor.vtuberNotFound'));
        expect(screen.queryByRole('link')).toBeNull();
    });
});

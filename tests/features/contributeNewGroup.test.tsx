// 投稿表單：團體不在資料庫時的說明、相近團體、團體連結欄位與送出內容
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n from '../../src/i18n/i18n';
import { ContributeForm } from '../../src/features/contribute/ContributeForm';
import { resetTurnstileConfigCache } from '../../src/features/contribute/api';
import { resetRestConfigCache } from '../../src/features/schedule/restClient';

const GROUPS = [
    { name: 'hololive production', kind: 'agency', nationality: 'JP', parent_id: null },
    { name: 'ぶいすぽっ！（VSPO）', kind: 'agency', nationality: 'JP', parent_id: null },
    { name: '小圈圈', kind: 'unverified', nationality: null, parent_id: null },
    { name: '某社團', kind: 'circle', nationality: 'TW', parent_id: null },
];
const NEW_GROUP_NOTE = '目前沒有這個團體，可以直接送出，審核時會一併建立。';
const URL_LABEL = /團體官網或 X/;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let fetchMock: ReturnType<typeof vi.fn>;
let groupsStatus = 200;

beforeEach(async () => {
    await i18n.changeLanguage('zh-TW');
    resetTurnstileConfigCache();
    resetRestConfigCache();
    groupsStatus = 200;
    fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('/api/turnstile-config')) return json({ ok: true, siteKey: null, enforced: false });
        if (url.startsWith('/api/supabase-config')) return json({ url: 'https://db.example.co', anonKey: 'anon' });
        if (url.includes('/rest/v1/vtuber_groups')) return json(groupsStatus === 200 ? GROUPS : { message: 'boom' }, groupsStatus);
        if (url.startsWith('/api/vtuber/contribute')) return json({ ok: true }, 201);
        return json({ ok: false, error: 'unexpected' }, 500);
    });
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

const groupsCall = () => fetchMock.mock.calls.find(([u]) => String(u).includes('/rest/v1/vtuber_groups'));
const groupInput = () => screen.getByLabelText(/公司或社團名稱/) as HTMLInputElement;
const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const options = () => [...document.querySelectorAll('#cf-group-options option')].map((o) => o.getAttribute('value'));

/** 開表單、選企業勢，清單讀得到時等它出現在輸入建議裡 */
async function openAgencyForm() {
    render(
        <QueryClientProvider client={new QueryClient()}>
            <ContributeForm />
        </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole('radio', { name: '企業勢' }));
    if (groupsStatus === 200) await waitFor(() => expect(options().length).toBeGreaterThan(0));
    else await waitFor(() => expect(groupsCall()).toBeTruthy());
}

async function submit() {
    // 不像頻道網址的字串不會觸發查詢；頻道是否存在由後端檢查
    type(screen.getByLabelText(/YouTube 頻道網址/), 'abc');
    type(screen.getByLabelText(/顯示名稱/), '新人');
    const button = screen.getByRole('button', { name: '送出推薦' }) as HTMLButtonElement;
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
}
const contributeCall = () => fetchMock.mock.calls.find(([u]) => String(u).startsWith('/api/vtuber/contribute'));
async function sentAffiliation() {
    expect(await screen.findByText('已收到，謝謝你！')).toBeTruthy();
    return JSON.parse(String((contributeCall()![1] as RequestInit).body)).affiliation;
}

describe('投稿表單：新團體', () => {
    it('清單查所有類型；輸入建議只列企業勢與社團', async () => {
        await openAgencyForm();
        const url = String(groupsCall()![0]);
        expect(url).toContain('select=name,kind,nationality');
        expect(url).not.toContain('kind=');
        expect(options()).toEqual(['hololive production', 'ぶいすぽっ！（VSPO）', '某社團']);
    });

    it('填資料庫沒有的名稱：說明在 live region 裡，出現選填的團體連結欄位；不填連結也能送出', async () => {
        await openAgencyForm();
        expect(screen.queryByText(NEW_GROUP_NOTE)).toBeNull();
        type(groupInput(), '全新公司');
        expect(screen.getByText(NEW_GROUP_NOTE).getAttribute('aria-live')).toBe('polite');
        expect(screen.getByLabelText(URL_LABEL).getAttribute('aria-required')).toBeNull();
        await submit();
        expect(await sentAffiliation()).toEqual({ type: 'agency', groupName: '全新公司' });
    });

    it('有填團體連結就送出', async () => {
        await openAgencyForm();
        type(groupInput(), '全新公司');
        type(screen.getByLabelText(URL_LABEL), ' x.com/newco ');
        await submit();
        expect(await sentAffiliation()).toEqual({ type: 'agency', groupName: '全新公司', groupUrl: 'x.com/newco' });
    });

    it.each([' HOLOLIVE Production ', '小圈圈'])('既有團體「%s」：沒有說明、沒有連結欄位', async (name) => {
        await openAgencyForm();
        type(groupInput(), name);
        expect(screen.queryByText(NEW_GROUP_NOTE)).toBeNull();
        expect(screen.queryByLabelText(URL_LABEL)).toBeNull();
    });

    it('點相近的團體：填入名稱、焦點回到欄位、說明消失、不會送出表單', async () => {
        await openAgencyForm();
        type(groupInput(), 'hololive');
        expect(groupInput().value).toBe('hololive');
        fireEvent.click(screen.getByRole('button', { name: 'hololive production' }));
        await waitFor(() => expect(screen.queryByText(NEW_GROUP_NOTE)).toBeNull());
        expect(groupInput().value).toBe('hololive production');
        expect(document.activeElement).toBe(groupInput());
        expect(contributeCall()).toBeUndefined();
    });

    it('填縮寫列出帶縮寫的團體', async () => {
        await openAgencyForm();
        type(groupInput(), 'vspo');
        expect(screen.getByRole('button', { name: 'ぶいすぽっ！（VSPO）' })).toBeTruthy();
    });

    it('團體連結格式錯誤：欄位顯示錯誤、不送出', async () => {
        await openAgencyForm();
        type(groupInput(), '全新公司');
        type(screen.getByLabelText(URL_LABEL), 'not a url');
        await submit();
        expect(await screen.findByText('請輸入正確的網址')).toBeTruthy();
        expect(screen.getByLabelText(URL_LABEL).getAttribute('aria-invalid')).toBe('true');
        expect(contributeCall()).toBeUndefined();
    });

    it('改成既有團體後，殘留的壞連結不擋送出也不送', async () => {
        await openAgencyForm();
        type(groupInput(), '全新公司');
        type(screen.getByLabelText(URL_LABEL), 'not a url');
        type(groupInput(), '某社團');
        await submit();
        expect(await sentAffiliation()).toEqual({ type: 'agency', groupName: '某社團' });
    });

    it('改成個人勢後，不送團體名稱與連結', async () => {
        await openAgencyForm();
        type(groupInput(), '全新公司');
        type(screen.getByLabelText(URL_LABEL), 'https://newco.example');
        fireEvent.click(screen.getByRole('radio', { name: '個人勢' }));
        await submit();
        expect(await sentAffiliation()).toEqual({ type: 'personal' });
    });

    it('團體清單讀不到：不說是新團體，照常能送出', async () => {
        groupsStatus = 500;
        await openAgencyForm();
        type(groupInput(), '全新公司');
        expect(screen.queryByText(NEW_GROUP_NOTE)).toBeNull();
        expect(screen.queryByLabelText(URL_LABEL)).toBeNull();
        await submit();
        expect(await sentAffiliation()).toEqual({ type: 'agency', groupName: '全新公司' });
    });
});

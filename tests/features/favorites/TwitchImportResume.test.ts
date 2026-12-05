// 匯入追蹤清單的重新授權：回來後換到別的帳號要提醒；面板開久了要換新權杖
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest';
import { toast } from 'sonner';
import i18n from '../../../src/i18n/i18n';
import { useAuthStore } from '../../../src/features/auth/authStore';
import * as chatToken from '../../../src/features/chat/chatToken';
import { checkResumeAccount } from '../../../src/features/favorites/checkResumeAccount';
import { markTwitchImportResume, takeTwitchImportResume } from '../../../src/features/favorites/twitchImportResume';
import { followsToken, type ReadyAccount } from '../../../src/features/favorites/useAccountTwitch';

const user = (id: string) => ({ id, displayName: `帳號${id}`, providers: ['twitch'] });

beforeAll(async () => { await i18n.changeLanguage('zh-TW'); });
beforeEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    useAuthStore.setState({ status: 'unknown', user: null });
});

describe('授權旗標', () => {
    it('記下授權前的帳號，只能取一次', () => {
        markTwitchImportResume('u1');
        expect(takeTwitchImportResume()).toBe('u1');
        expect(takeTwitchImportResume()).toBeNull();
    });
});

describe('授權回來比對帳號', () => {
    it('同一個帳號：不提醒', () => {
        const warn = vi.spyOn(toast, 'warning');
        useAuthStore.setState({ status: 'authed', user: user('u1') });
        checkResumeAccount('u1');
        expect(warn).not.toHaveBeenCalled();
    });

    it('登入狀態定下來後發現換了帳號：提醒一次', () => {
        const warn = vi.spyOn(toast, 'warning');
        checkResumeAccount('u1');
        useAuthStore.setState({ status: 'mfa', user: null });
        expect(warn).not.toHaveBeenCalled();
        useAuthStore.setState({ status: 'authed', user: user('u2') });
        useAuthStore.setState({ status: 'authed', user: user('u3') });
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toContain('帳號u2');
    });
});

describe('匯入面板的權杖', () => {
    const account: ReadyAccount = { kind: 'ready', owner: 'u1', token: 'old', userId: '42', clientId: 'c', login: 'me' };

    it('取得到新的就用新的', async () => {
        vi.spyOn(chatToken, 'fetchChatCredentials').mockResolvedValue({ kind: 'ok', creds: { login: 'me', token: 'new' } });
        expect(await followsToken(account)).toBe('new');
    });

    it('取不到就沿用手上的', async () => {
        vi.spyOn(chatToken, 'fetchChatCredentials').mockResolvedValue({ kind: 'error' });
        expect(await followsToken(account)).toBe('old');
    });
});

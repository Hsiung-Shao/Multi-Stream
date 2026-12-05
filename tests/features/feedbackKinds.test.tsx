// 意見回饋四種類型：各自的欄位與送出內容、公開開關、草稿保留、入口預選、已知問題提示
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import i18n from '../../src/i18n/i18n';

vi.mock('../../src/utils/analytics', () => ({ logEvent: vi.fn(), track: {} }));

import { FeedbackModal } from '../../src/features/feedback/FeedbackModal';
import { FEEDBACK_DRAFT_KEY } from '../../src/features/feedback/feedbackDraft';
import { canvasSummary, describeBrowser, feedbackPageKind, parseCanvasSummary } from '../../src/features/feedback/feedbackContext';
import { resetOpenIssuesCache } from '../../src/features/feedback/useOpenIssues';
import { useUIStore } from '../../src/store/useUIStore';
import { useStreamStore } from '../../src/store/useStreamStore';

let fetchMock: ReturnType<typeof vi.fn>;
let issues: unknown[];

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(async () => {
    await i18n.changeLanguage('zh-TW');
    sessionStorage.clear();
    resetOpenIssuesCache();
    issues = [];
    useUIStore.setState({ page: 'canvas', feedbackPreset: null });
    useStreamStore.setState({ streams: [] });
    fetchMock = vi.fn(async (url: string) => (url === '/api/status' ? json({ success: true, issues }) : json({ success: true })));
    vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

const open = (onClose = () => {}) => render(<FeedbackModal theme="dark" onClose={onClose} />);
const pick = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, v: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: v } });
const publishSwitch = () => screen.getByRole('switch', { name: '公開在服務狀態頁' });
const group = (name: string | RegExp) => within(screen.getByRole('group', { name }));
const submitted = () => {
    const call = fetchMock.mock.calls.filter((c) => c[0] === '/api/feedback/submit').at(-1)!;
    return JSON.parse(String((call[1] as RequestInit).body));
};
const send = async (button: string) => {
    pick(button);
    await screen.findByText('收到了，謝謝你');
};

describe('回報問題', () => {
    it('區域與頻率可選可取消，一起送出頁面與畫布路數（不含頻道名稱）', async () => {
        useStreamStore.setState({
            streams: [
                { id: 1, platform: 'youtube', channelId: '秘密頻道', videoId: 'v', originalUrl: 'u', volume: 1, chatVisible: true },
                { id: 2, platform: 'twitch', channelId: 'secret_channel', videoId: '', originalUrl: 'u', volume: 1, chatVisible: true },
                { id: 3, platform: 'twitch', channelId: 'b', videoId: '', originalUrl: 'u', volume: 1, chatVisible: true },
            ],
        });
        open();
        expect(screen.getByRole('button', { name: '送出回報' })).toBeDisabled();
        group(/哪裡出問題/).getByRole('button', { name: '聊天室' }).click();
        fireEvent.click(group(/多常發生/).getByRole('button', { name: '偶爾' }));
        fireEvent.click(group(/多常發生/).getByRole('button', { name: '偶爾' }));
        fireEvent.click(group(/多常發生/).getByRole('button', { name: '每次都會' }));
        type('發生了什麼？', '  一片空白  ');
        await send('送出回報');
        const body = submitted();
        expect(body).toMatchObject({ feedbackType: 'bug', area: 'chat', frequency: 'always', content: '一片空白', publicNotice: true, page: 'canvas', canvasSummary: 'twitch:2,youtube:1' });
        expect(JSON.stringify(body)).not.toMatch(/secret_channel|秘密頻道/);
        expect(body).not.toHaveProperty('rating');
        expect(screen.getByRole('link', { name: '看服務狀態' })).toHaveAttribute('href', '/zh-TW/status');
    });

    it('選到有未解決已知問題的區域才提示；「播放器」也比對 youtube／twitch', async () => {
        issues = [
            { id: 'a', title: '舊的已解決', status: 'resolved', areas: ['chat'] },
            { id: 'b', title: 'YouTube 播放黑畫面', status: 'fixing', areas: ['youtube'] },
        ];
        open();
        expect(fetchMock).not.toHaveBeenCalled();
        fireEvent.click(group(/哪裡出問題/).getByRole('button', { name: '聊天室' }));
        await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/status', expect.anything()));
        expect(screen.queryByText(/已知問題/)).toBeNull();
        fireEvent.click(group(/哪裡出問題/).getByRole('button', { name: '播放器' }));
        expect(await screen.findByText('播放器有一個處理中的已知問題')).toBeInTheDocument();
        expect(screen.getByText(/YouTube 播放黑畫面/)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: '看進度' })).toHaveAttribute('href', '/zh-TW/status');
    });
});

describe('建議功能與其他意見', () => {
    it('建議功能多送使用時機，公開預設開', async () => {
        open();
        pick('建議功能');
        expect(publishSwitch()).toBeChecked();
        type('你想要什麼？', '固定版型');
        type(/什麼時候會用到/, '看聯動時');
        await send('送出建議');
        expect(submitted()).toMatchObject({ feedbackType: 'feature', content: '固定版型', useCase: '看聯動時', publicNotice: true });
    });

    it('其他意見公開預設關；撥過的開關按類型記住', async () => {
        open();
        pick('其他意見');
        expect(publishSwitch()).not.toBeChecked();
        pick('回報問題');
        fireEvent.click(publishSwitch());
        pick('其他意見');
        expect(publishSwitch()).not.toBeChecked();
        pick('回報問題');
        expect(publishSwitch()).not.toBeChecked();
        type('發生了什麼？', 'x');
        await send('送出回報');
        expect(submitted().publicNotice).toBe(false);
        expect(screen.queryByRole('link', { name: '看服務狀態' })).toBeNull();
        expect(screen.getByText('這則只有站方看得到。')).toBeInTheDocument();
    });
});

describe('換類型時的公開開關', () => {
    it('在不公開的狀態下寫的文字，換到預設公開的類型仍然不公開', async () => {
        open();
        pick('其他意見');
        type('想跟站方說什麼？', '只想讓站方知道');
        pick('回報問題');
        expect(publishSwitch()).not.toBeChecked();
        await send('送出回報');
        expect(submitted().publicNotice).toBe(false);
    });

    it('入口指定類型時也一樣', () => {
        open();
        pick('其他意見');
        type('想跟站方說什麼？', '私下說');
        cleanup();
        useUIStore.getState().openFeedback({ kind: 'bug' });
        open();
        expect(publishSwitch()).not.toBeChecked();
    });

    it('沒寫字就換類型，照各類型的預設', () => {
        open();
        pick('其他意見');
        pick('回報問題');
        expect(publishSwitch()).toBeChecked();
    });
});

describe('使用體驗', () => {
    it('分數不預選、給了分數就能送；沒文字時公開開關鎖住', async () => {
        open();
        pick('使用體驗');
        const button = () => screen.getByRole('button', { name: '送出體驗回饋' });
        expect(button()).toBeDisabled();
        expect(group(/整體評分/).queryByRole('button', { pressed: true })).toBeNull();
        expect(publishSwitch()).toBeDisabled();
        fireEvent.click(group(/整體評分/).getByRole('button', { name: '4' }));
        fireEvent.click(group(/哪裡好用/).getByRole('button', { name: '畫布與版面' }));
        fireEvent.click(group(/哪裡好用/).getByRole('button', { name: '播放器' }));
        fireEvent.click(group(/哪裡卡卡的/).getByRole('button', { name: '聊天室' }));
        expect(button()).toBeEnabled();
        await send('送出體驗回饋');
        expect(submitted()).toMatchObject({ feedbackType: 'experience', rating: 4, content: '', likedAreas: ['canvas', 'player'], stuckAreas: ['chat'], publicNotice: false });
    });

    it('寫了文字才能打開公開', async () => {
        open();
        pick('使用體驗');
        fireEvent.click(group(/整體評分/).getByRole('button', { name: '5' }));
        type(/想多說一點/, '很順');
        expect(publishSwitch()).toBeEnabled();
        expect(publishSwitch()).not.toBeChecked();
        fireEvent.click(publishSwitch());
        await send('送出體驗回饋');
        expect(submitted().publicNotice).toBe(true);
    });
});

describe('草稿與入口', () => {
    it('沒送出關掉再打開會帶回；清除後不再帶回', () => {
        open();
        pick('建議功能');
        type('你想要什麼？', '打到一半');
        cleanup();
        open();
        expect(screen.getByText('已帶回上次還沒送出的內容')).toBeInTheDocument();
        expect(screen.getByLabelText('你想要什麼？')).toHaveValue('打到一半');
        pick('清除');
        expect(screen.getByLabelText('你想要什麼？')).toHaveValue('');
        expect(sessionStorage.getItem(FEEDBACK_DRAFT_KEY)).toBeNull();
    });

    it('只切類型、點區域不算草稿', () => {
        open();
        fireEvent.click(group(/哪裡出問題/).getByRole('button', { name: '聊天室' }));
        pick('使用體驗');
        cleanup();
        open();
        expect(screen.queryByText('已帶回上次還沒送出的內容')).toBeNull();
    });

    it('送出成功後清掉草稿', async () => {
        open();
        type('發生了什麼？', 'x');
        await send('送出回報');
        expect(sessionStorage.getItem(FEEDBACK_DRAFT_KEY)).toBeNull();
    });

    it('壞掉的草稿當作沒有', () => {
        sessionStorage.setItem(FEEDBACK_DRAFT_KEY, '{not json');
        open();
        expect(screen.getByLabelText('發生了什麼？')).toHaveValue('');
    });

    it('入口預選類型與區域，保留草稿的文字', () => {
        open();
        pick('其他意見');
        type('想跟站方說什麼？', '帶得走');
        cleanup();
        useUIStore.getState().openFeedback({ kind: 'bug', area: 'songs' });
        open();
        expect(screen.getByRole('button', { name: '回報問題' })).toHaveAttribute('aria-pressed', 'true');
        expect(group(/哪裡出問題/).getByRole('button', { name: '歌單' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByLabelText('發生了什麼？')).toHaveValue('帶得走');
        useUIStore.getState().closeModal('feedback');
        expect(useUIStore.getState().feedbackPreset).toBeNull();
    });

    it('展開「會一起送出的資訊」看得到實際的值', () => {
        useUIStore.setState({ page: 'schedule:someone' });
        open();
        pick('會一起送出的資訊 不公開');
        expect(screen.getByText('目前頁面').nextElementSibling).toHaveTextContent('開台週表');
        expect(screen.getByText('沒有直播')).toBeInTheDocument();
        expect(screen.queryByText(/someone/)).toBeNull();
    });
});

describe('送出時的資訊', () => {
    it('頁面只記種類', () => {
        expect(feedbackPageKind('schedule:some-person')).toBe('schedulePerson');
        expect(feedbackPageKind('instructions:getting-started')).toBe('instructions');
        expect(feedbackPageKind('canvas')).toBe('canvas');
    });

    it('畫布路數的組合與解析', () => {
        expect(canvasSummary([])).toBeUndefined();
        const summary = canvasSummary([{ platform: 'youtube' }, { platform: 'twitch' }, { platform: 'twitch' }, { platform: 'Bad Name' }]);
        expect(summary).toBe('twitch:2,youtube:1');
        expect(parseCanvasSummary(summary)).toEqual({ total: 3, parts: ['Twitch 2', 'YouTube 1'] });
        expect(parseCanvasSummary('亂寫')).toBeNull();
    });

    it('瀏覽器名稱', () => {
        expect(describeBrowser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36')).toBe('Chrome 141・Windows');
        expect(describeBrowser('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36 Edg/141.0')).toBe('Edge 141・Windows');
        expect(describeBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe('Safari 18・iOS');
        expect(describeBrowser('Mozilla/5.0 (Android 15; Mobile; rv:143.0) Gecko/143.0 Firefox/143.0')).toBe('Firefox 143・Android');
        expect(describeBrowser('something else')).toBe('something else');
    });
});

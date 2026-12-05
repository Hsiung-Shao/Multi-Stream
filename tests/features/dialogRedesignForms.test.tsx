// 表單與提示彈窗改版：意見回饋的關閉條件與失敗訊息、週表列的增刪、投票／問卷、YouTube 播放數提醒、手機新增串流
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import i18n from '../../src/i18n/i18n';
import type { Announcement } from '../../src/features/announcements/types';

vi.mock('../../src/utils/analytics', () => ({ logEvent: vi.fn(), track: {} }));
vi.mock('../../src/components/turnstile/TurnstileWidget', () => ({ TurnstileWidget: () => null }));

const submitAnnouncementResponse = vi.fn();
const fetchAnnouncementResults = vi.fn();
vi.mock('../../src/features/announcements/api', () => ({
    submitAnnouncementResponse: (...a: unknown[]) => submitAnnouncementResponse(...a),
    fetchAnnouncementResults: (...a: unknown[]) => fetchAnnouncementResults(...a),
}));

import { FeedbackModal } from '../../src/features/feedback/FeedbackModal';
import ScheduleEntriesDialog from '../../src/features/contribute/ScheduleEntriesDialog';
import { AnnouncementPollModal } from '../../src/features/announcements/AnnouncementPollModal';
import { AnnouncementSurveyChip } from '../../src/features/announcements/AnnouncementSurveyChip';
import { YouTubeRiskDialog } from '../../src/components/YouTubeRiskDialog';
import { MobileAddStreamModal } from '../../src/components/Mobile/MobileAddStreamModal';
import { MAX_STREAMS_REACHED, useStreamStore } from '../../src/store/useStreamStore';

beforeEach(async () => {
    await i18n.changeLanguage('zh-TW');
    submitAnnouncementResponse.mockReset();
    fetchAnnouncementResults.mockReset();
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

/** Radix 的「點外面」監聽是掛載後下一個 tick 才加上 */
const tick = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

describe('FeedbackModal', () => {
    const typeContent = (v: string) => fireEvent.change(screen.getByPlaceholderText('請詳細描述您的問題或建議...'), { target: { value: v } });

    it('Esc 與點外面都不會關；關閉鈕與取消才會', async () => {
        const onClose = vi.fn();
        render(<FeedbackModal theme="dark" onClose={onClose} />);
        await tick();
        typeContent('打到一半');
        fireEvent.keyDown(screen.getByPlaceholderText('請詳細描述您的問題或建議...'), { key: 'Escape' });
        fireEvent.pointerDown(document.body);
        await tick();
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: '取消' }));
        fireEvent.click(screen.getByRole('button', { name: '關閉' }));
        expect(onClose).toHaveBeenCalledTimes(2);
    });

    it('送出失敗：站內錯誤訊息（不用 alert）、內容保留、可重送；類型與時段照選的送出', async () => {
        const alertSpy = vi.fn();
        vi.stubGlobal('alert', alertSpy);
        const fetchMock = vi.fn()
            .mockResolvedValueOnce(new Response('{}', { status: 500 }))
            .mockResolvedValueOnce(new Response('{"success":true}', { status: 200 }));
        vi.stubGlobal('fetch', fetchMock);
        render(<FeedbackModal theme="dark" onClose={() => {}} />);

        fireEvent.click(screen.getByRole('button', { name: /功能許願/ }));
        fireEvent.click(screen.getByRole('checkbox', { name: /晚上/ }));
        fireEvent.click(screen.getByRole('button', { name: '3 星' }));
        typeContent('想要新功能');
        fireEvent.click(screen.getByRole('button', { name: '送出回饋' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('回饋送出失敗，請稍後再試。');
        expect(alertSpy).not.toHaveBeenCalled();
        expect(screen.getByPlaceholderText('請詳細描述您的問題或建議...')).toHaveValue('想要新功能');
        expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toMatchObject({
            feedbackType: 'feature', usageTime: ['evening'], rating: 3, content: '想要新功能', source: '', usageDuration: '',
        });

        fireEvent.click(screen.getByRole('button', { name: '送出回饋' }));
        expect(await screen.findByText('感謝您的回饋！')).toBeInTheDocument();
    });

    it('送出成功 2 秒後自動關；先按關閉就取消計時器', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => new Response('{"success":true}', { status: 200 })));
        const onClose = vi.fn();
        const { unmount } = render(<FeedbackModal theme="dark" onClose={onClose} />);
        typeContent('x');
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: '送出回饋' }));
            await vi.advanceTimersByTimeAsync(0);
        });
        await vi.waitFor(() => expect(screen.getByText('感謝您的回饋！')).toBeInTheDocument());
        await act(() => vi.advanceTimersByTimeAsync(1_000));
        expect(onClose).not.toHaveBeenCalled();
        unmount();
        await vi.advanceTimersByTimeAsync(5_000);
        expect(onClose).not.toHaveBeenCalled();
    });
});

describe('ScheduleEntriesDialog', () => {
    it('每列欄位保有名稱；只有一列時沒有刪除鈕，新增後兩列都可刪', () => {
        render(<ScheduleEntriesDialog target={{ vtuberId: 'v1', name: '台一', hasTwitch: true }} onClose={() => {}} />);
        for (const label of ['日期', '時間', '平台', '標題']) expect(screen.getByLabelText(label), label).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: '刪除這一場' })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: '新增一場' }));
        expect(screen.getAllByRole('button', { name: '刪除這一場' })).toHaveLength(2);
        expect(screen.getAllByLabelText('時間')).toHaveLength(2);
    });
});

const base = { body: null, target_segment: 'all' as const, priority: 0, starts_at: '', ends_at: null };

describe('公告投票與問卷', () => {
    const poll: Announcement = { ...base, id: 'p1', type: 'poll', title: '投票標題', payload: { options: [{ id: 'a', label: '選項一' }, { id: 'b', label: '選項二' }] } };

    it('投票：開啟時焦點在第一個選項（不是會永久關掉的關閉鈕），投完顯示票數與百分比', async () => {
        submitAnnouncementResponse.mockResolvedValue({ ok: true });
        fetchAnnouncementResults.mockResolvedValue({ success: true, announcement_id: 'p1', type: 'poll', total: 40, options: [{ id: 'a', label: '選項一', count: 24 }, { id: 'b', label: '選項二', count: 16 }] });
        render(<AnnouncementPollModal announcement={poll} open onClose={() => {}} />);
        expect(screen.getAllByRole('radio')[0]).toHaveFocus();
        fireEvent.click(screen.getByRole('radio', { name: '選項一' }));
        fireEvent.click(screen.getByRole('button', { name: '送出' }));
        expect(await screen.findByText('24 票（60%）')).toBeInTheDocument();
        expect(screen.getByText('目前結果 · 共 40 票')).toBeInTheDocument();
    });

    it('問卷入口：「不再顯示」是獨立按鈕，按了不會開問卷', () => {
        const survey: Announcement = { ...base, id: 's1', type: 'survey', title: '問卷標題', payload: { questions: [{ id: 'q', label: '題目一', type: 'text' }] } };
        const onDismiss = vi.fn();
        render(<AnnouncementSurveyChip announcement={survey} onDismiss={onDismiss} />);
        const dismiss = screen.getByRole('button', { name: '不再顯示' });
        expect(dismiss.parentElement?.closest('button')).toBeNull();
        fireEvent.click(dismiss);
        expect(onDismiss).toHaveBeenCalledTimes(1);
        expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('問卷：填完送出後只剩「謝謝填寫」', async () => {
        submitAnnouncementResponse.mockResolvedValue({ ok: true });
        const survey: Announcement = { ...base, id: 's2', type: 'survey', title: '問卷標題', payload: { questions: [{ id: 'q', label: '題目一', type: 'text' }] } };
        render(<AnnouncementSurveyChip announcement={survey} onDismiss={() => {}} />);
        fireEvent.click(screen.getByRole('button', { name: '問卷標題' }));
        expect(screen.getByText('請完成所有題目後再送出')).toBeInTheDocument();
        fireEvent.change(screen.getByPlaceholderText('請在此輸入你的回答…'), { target: { value: '好' } });
        fireEvent.click(screen.getByRole('button', { name: '送出' }));
        expect(await screen.findByRole('dialog', { name: '謝謝填寫' })).toBeInTheDocument();
        expect(screen.queryByText('題目一')).toBeNull();
    });
});

describe('YouTubeRiskDialog', () => {
    it.each([[3, 'amber'], [4, 'red']])('%i 路的提示框是 %s', (count, tone) => {
        const onPauseOthers = vi.fn();
        render(<YouTubeRiskDialog open streamCount={count} onClose={() => {}} onDontRemind={() => {}} onPauseOthers={onPauseOthers} />);
        expect(screen.getByText(new RegExp(`偵測到 ${count} 個`)).closest('[data-tone]')).toHaveAttribute('data-tone', tone);
        fireEvent.click(screen.getByRole('button', { name: '暫停其他 YouTube 串流' }));
        expect(onPauseOthers).toHaveBeenCalledTimes(1);
    });
});

describe('MobileAddStreamModal', () => {
    it('達上限時顯示錯誤、保留輸入；關閉鈕呼叫 onClose', async () => {
        const addStream = vi.fn(async () => ({ success: false, message: MAX_STREAMS_REACHED }));
        useStreamStore.setState({ addStream: addStream as never });
        const onClose = vi.fn();
        render(<MobileAddStreamModal open onClose={onClose} />);
        const input = screen.getByPlaceholderText(/twitch\.tv\/channel/);
        expect(input).toHaveFocus();
        fireEvent.change(input, { target: { value: 'twitch.tv/abc' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('畫布最多同時'));
        expect(input).toHaveValue('twitch.tv/abc');
        fireEvent.click(screen.getByRole('button', { name: '關閉' }));
        expect(onClose).toHaveBeenCalled();
    });
});

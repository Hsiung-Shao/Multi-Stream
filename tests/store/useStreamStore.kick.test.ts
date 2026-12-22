// 貼 Kick 網址到加入畫布：使用者拿到的結果與錯誤訊息
import { describe, it, expect, beforeEach } from 'vitest';
import i18n from '../../src/i18n/i18n';
import { useStreamStore } from '../../src/store/useStreamStore';

const add = (url: string) => useStreamStore.getState().addStream(url);

describe('addStream 與 Kick', () => {
    beforeEach(() => {
        useStreamStore.setState({ streams: [], canvasItems: [] });
    });

    it('加入後配上自己的聊天室，網址正規化成小寫的 kick.com', async () => {
        expect((await add('https://player.kick.com/DEMO_KICK?autoplay=true')).success).toBe(true);

        const { streams, canvasItems } = useStreamStore.getState();
        expect(streams).toMatchObject([{ platform: 'kick', channelId: 'demo_kick', originalUrl: 'https://kick.com/demo_kick' }]);
        expect(canvasItems.filter(i => i.contentId === streams[0].id).map(i => i.type).sort()).toEqual(['chat', 'stream']);
    });

    it('大小寫與 player. 網域不同的同一台：回報已在畫布上', async () => {
        const first = await add('kick.com/demo_kick');
        const second = await add('https://player.kick.com/DEMO_KICK');

        expect(second).toEqual({ success: false, message: i18n.t('stream:already_exists'), streamId: first.streamId });
        expect(useStreamStore.getState().streams).toHaveLength(1);
    });

    it('錄影網址顯示 Kick 專用訊息，不加入畫布', async () => {
        const res = await add('https://kick.com/demo_kick/videos/abc123');

        expect(res).toEqual({ success: false, message: i18n.t('stream:kick_unsupported_url') });
        expect(useStreamStore.getState().streams).toHaveLength(0);
    });

    it('不支援的網站：訊息列出三個平台', async () => {
        const res = await add('https://example.com/live');

        expect(res).toEqual({ success: false, message: i18n.t('stream:unsupported_platform') });
        for (const name of ['Twitch', 'YouTube', 'Kick']) expect(res.message).toContain(name);
    });

    it('只輸入名稱仍當成 Twitch', async () => {
        await add('demo_channel');
        expect(useStreamStore.getState().streams).toMatchObject([{ platform: 'twitch', channelId: 'demo_channel' }]);
    });
});

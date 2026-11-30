// 媒體面板個別音量：拉到 0 時要顯示 0%（原本 `|| 100` 把 0 當成沒設定，顯示 100%）
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { StreamListItem } from '../../../src/components/Navigation/StreamListItem';

const noop = () => {};
const t = ((key: string) => key) as any;

function renderItem(volume: number | undefined, masterMuted = false) {
    const stream = {
        id: 1, platform: 'twitch', channelId: 'shroud', videoId: '', originalUrl: '',
        volume, chatVisible: false, displayName: 'Shroud',
    } as any;
    return render(
        <StreamListItem
            stream={stream} index={0} masterMuted={masterMuted} totalStreams={1}
            onToggleMute={noop} onVolumeChange={noop} onMoveUp={noop} onMoveDown={noop}
            onRefresh={noop} onRemove={noop} t={t}
        />
    );
}

// 2026-11-30 起百分比文字改成可輸入的數字框（站上留言要求），斷言改讀輸入框的值
const volumeInput = () => screen.getByLabelText('controlPanel:streamVolumeValue') as HTMLInputElement;

describe('StreamListItem 音量顯示', () => {
    it('音量 0 → 輸入框顯示 0，不是 100', () => {
        renderItem(0);
        expect(volumeInput().value).toBe('0');
    });

    it('總靜音時輸入框仍顯示這一路自己的音量並變暗', () => {
        renderItem(0, true);
        expect(volumeInput().value).toBe('0');
        expect(volumeInput().closest('span')?.className).toContain('opacity-50');
    });

    it('沒設定音量 → 預設 100', () => {
        renderItem(undefined);
        expect(volumeInput().value).toBe('100');
    });
});

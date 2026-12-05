// 外觀設定：指到／聚焦選項只換示意圖，不切換畫布外殼
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AppearancePane } from '../../src/features/settings/AppearancePane';
import { useUIStore } from '../../src/store/useUIStore';

vi.mock('react-i18next', async importOriginal => ({
    ...(await importOriginal<typeof import('react-i18next')>()),
    useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh-TW' } }),
}));

afterEach(cleanup);

describe('AppearancePane 示意圖', () => {
    it('hover／focus 看得到其他外殼，離開後回到目前的，設定值不變', () => {
        useUIStore.setState({ islandStyle: 'original' });
        const { container } = render(<AppearancePane />);
        const shown = () => container.querySelector('[data-preview]')!.getAttribute('data-preview');
        const room = screen.getByRole('radio', { name: 'island_style_room' });

        fireEvent.pointerEnter(room);
        expect(shown()).toBe('room');
        fireEvent.pointerLeave(room);
        expect(shown()).toBe('original');
        fireEvent.focus(screen.getByRole('radio', { name: 'island_style_edge_dock' }));
        expect(shown()).toBe('edgeDock');
        expect(useUIStore.getState().islandStyle).toBe('original');
    });
});

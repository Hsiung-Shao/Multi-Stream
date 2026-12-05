// 備份頁「換帳號前的收藏」卡片（R6，只依介面規格撰寫）
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import i18n from '../../../src/i18n/i18n';

const { success } = vi.hoisted(() => ({ success: vi.fn() }));
vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), { success, error: vi.fn(), info: vi.fn() }) }));

import { DataPane } from '../../../src/features/settings/DataPane';

const tr = (key: string) => i18n.t(key, { ns: 'favorites' });
// 文字若含插值，只取 {{ 之前的固定字樣比對
const prefix = (key: string) => tr(key).split('{{')[0].trim();

const fav = (id: string) => ({
    id, url: `https://twitch.tv/${id}`, name: `name-${id}`, platform: 'twitch', channelId: id,
    videoId: null, categoryId: null, tagIds: [], addedAt: '2026-01-01T00:00:00.000Z',
});

beforeEach(async () => {
    await i18n.changeLanguage('zh-TW');
    localStorage.clear();
});

describe('備份頁還原卡片', () => {
    it('R6 看得到卡片與按鈕，按下後備份併入本機並提示成功', async () => {
        localStorage.setItem('backup_cloud_switch_1700000000000', JSON.stringify({ favorites: [fav('X')], categories: [], tags: [] }));
        localStorage.setItem('favoriteStreams', JSON.stringify([fav('A')]));
        render(<DataPane source="file" onSource={vi.fn()} autoLoadFollows={false} />);

        expect(screen.getByText(tr('backup.switch_title'))).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: new RegExp(prefix('backup.switch_merge')) }));

        await waitFor(() => expect(success).toHaveBeenCalled());
        const saved = (JSON.parse(localStorage.getItem('favoriteStreams') ?? '[]') as { id: string }[]).map(f => f.id).sort();
        expect(saved).toEqual(['A', 'X']);
    });
});

describe('匯入流程（review 第 1 輪）', () => {
    it('R11 匯入有效備份時清掉同步快照、保留擁有者', async () => {
        const mod = await import('../../../src/features/favorites/components/BackupSection');
        localStorage.setItem('ms_cloud_sync:u1', '{}');
        localStorage.setItem('ms_cloud_sync_owner', 'u1');
        await (mod as unknown as { applyImportedBackup: (d: unknown) => Promise<void> }).applyImportedBackup({ version: '1', favoriteStreams: [] });
        expect(localStorage.getItem('ms_cloud_sync:u1')).toBeNull();
        expect(localStorage.getItem('ms_cloud_sync_owner')).toBe('u1');
    });

    it('R12 格式不對的檔案不清快照', async () => {
        const mod = await import('../../../src/features/favorites/components/BackupSection');
        localStorage.setItem('ms_cloud_sync:u1', '{}');
        await expect((mod as unknown as { applyImportedBackup: (d: unknown) => Promise<void> }).applyImportedBackup({ foo: 1 })).rejects.toThrow();
        expect(localStorage.getItem('ms_cloud_sync:u1')).toBe('{}');
    });
});

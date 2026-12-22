// 投稿與後台共用的團體比對：同名（和核准函式一致）與相近名稱的建議
import { describe, it, expect } from 'vitest';
import { matchGroup, type GroupInfo } from '../../src/features/contribute/groupMatch';

const g = (name: string, kind = 'agency'): GroupInfo => ({ name, kind, nationality: null, parent_id: null });
const similarNames = (input: string, names: string[]) => {
    const m = matchGroup(input, names.map((n) => g(n)));
    return m.state === 'new' ? m.similar.map((s) => s.name) : m.state;
};

describe('matchGroup', () => {
    it('沒填名稱（含只有空白）是 empty', () => {
        expect(matchGroup('', [g('春魚創意')])).toEqual({ state: 'empty' });
        expect(matchGroup(' 　 ', [g('春魚創意')])).toEqual({ state: 'empty' });
    });

    it('大小寫、前後空白不同仍是同名，回傳資料庫那一筆；未查證的也算', () => {
        const groups = [g('hololive production'), g('小圈圈', 'unverified')];
        expect(matchGroup('  Hololive Production ', groups)).toEqual({ state: 'existing', group: groups[0] });
        expect(matchGroup('小圈圈', groups)).toEqual({ state: 'existing', group: groups[1] });
    });

    it('全形、中間空白、標點不同不算同名（核准函式對不到），但列為相近', () => {
        for (const input of ['ｈｏｌｏｌｉｖｅ　ｐｒｏｄｕｃｔｉｏｎ', 'hololiveproduction', 'hololive-production!']) {
            expect(similarNames(input, ['hololive production'])).toEqual(['hololive production']);
        }
    });

    it('名稱裡的特殊符號打不出來也找得到', () => {
        expect(similarNames('Paradox', ['Para≠dox ∞ 五律悖反'])).toEqual(['Para≠dox ∞ 五律悖反']);
        expect(similarNames('アソビまわり隊', ['アソビ★まわり隊！'])).toEqual(['アソビ★まわり隊！']);
    });

    it('任一方包含另一方就列出：縮寫找得到帶縮寫的名稱', () => {
        expect(similarNames('vspo', ['ぶいすぽっ！（VSPO）', '春魚創意'])).toEqual(['ぶいすぽっ！（VSPO）']);
        expect(similarNames('春魚創意股份有限公司', ['春魚創意'])).toEqual(['春魚創意']);
        expect(similarNames('完全沒有', ['春魚創意'])).toEqual([]);
    });

    it('輸入或團體名稱不足 2 個字時不比相近', () => {
        expect(similarNames('h', ['hololive'])).toEqual([]);
        expect(similarNames('h!', ['hololive'])).toEqual([]);
        expect(similarNames('春日工房', ['春', '（春）'])).toEqual([]);
        expect(similarNames('春魚', ['春魚創意'])).toEqual(['春魚創意']);
    });

    it('子團再多、名稱再短，也不會把公司擠出清單', () => {
        const units = ['Myth', 'Advent', 'AREA15', 'holoro', 'Justice', 'Promise'].map((u) => ({ ...g(`hololive -${u}-`), parent_id: 'p' }));
        const m = matchGroup('hololive', [...units, g('hololive production')]);
        expect(m.state === 'new' && m.similar[0].name).toBe('hololive production');
        expect(m.state === 'new' && m.similar).toHaveLength(5);
    });

    it('最多 5 個，長度差小的在前，同長度差依名稱排；與清單順序無關', () => {
        const names = ['ab-123456', 'ab-12', 'ab-1', 'ab-1234', 'ab-9', 'ab-12345'];
        const expected = ['ab-1', 'ab-9', 'ab-12', 'ab-1234', 'ab-12345'];
        expect(similarNames('ab', names)).toEqual(expected);
        expect(similarNames('ab', [...names].reverse())).toEqual(expected);
    });
});

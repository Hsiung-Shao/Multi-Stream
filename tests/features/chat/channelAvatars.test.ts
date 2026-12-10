import { describe, expect, it } from 'vitest';
import { avatarsFromSnapshot } from '../../../src/features/chat/channelAvatars';
import type { ScheduleChannel } from '../../../src/features/schedule/types';

const ch = (twitch: string | undefined, avatar: string | undefined): ScheduleChannel =>
    ({ name: twitch ?? 'x', nationality: 'TW', ...(twitch ? { twitch } : {}), ...(avatar ? { avatar } : {}) }) as ScheduleChannel;

describe('avatarsFromSnapshot', () => {
    it('依 Twitch login 對到頭像（不分大小寫），只回傳畫布上的頻道', () => {
        const m = avatarsFromSnapshot({
            a: ch('Alice', 'https://cdn.example/a.png'),
            b: ch('bob', 'https://cdn.example/b.png'),
            c: ch(undefined, 'https://cdn.example/c.png'),
        }, ['alice']);
        expect([...m]).toEqual([['alice', 'https://cdn.example/a.png']]);
    });

    it('沒有頭像或網址不是 https 的不收', () => {
        const m = avatarsFromSnapshot({
            a: ch('alice', undefined),
            b: ch('bob', 'javascript:alert(1)'),
            c: ch('carol', 'http://cdn.example/c.png'),
        }, ['alice', 'bob', 'carol']);
        expect(m.size).toBe(0);
    });

    it('login 是原型屬性名也照常對應', () => {
        const m = avatarsFromSnapshot({ a: ch('__proto__', 'https://cdn.example/p.png'), b: ch('constructor', 'https://cdn.example/k.png') }, ['__proto__', 'constructor']);
        expect(m.get('__proto__')).toBe('https://cdn.example/p.png');
        expect(m.get('constructor')).toBe('https://cdn.example/k.png');
    });
});

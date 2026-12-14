import { describe, it, expect } from 'vitest';
import { findChunkCycle } from '../../src/buildConfig/chunkCycles';

describe('findChunkCycle', () => {
    it('找出兩個 chunk 互相引用（後台打不開的情況）', () => {
        expect(findChunkCycle({
            'boot.js': ['react.js'],
            'AdminPage.js': ['react.js', 'charts.js'],
            'charts.js': ['react.js', 'AdminPage.js'],
            'react.js': [],
        })).toEqual(['AdminPage.js', 'charts.js', 'AdminPage.js']);
    });

    it('找出繞一圈的循環', () => {
        expect(findChunkCycle({ a: ['b'], b: ['c'], c: ['a'] })).toEqual(['a', 'b', 'c', 'a']);
    });

    it('共用同一個 chunk 不算循環', () => {
        expect(findChunkCycle({ a: ['b', 'c'], b: ['d'], c: ['d'], d: [] })).toBeNull();
    });
});

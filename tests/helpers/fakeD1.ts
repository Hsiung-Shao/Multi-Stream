// D1 binding 的替身：用 node:sqlite 跑真正的 SQL（需要 Node 22.13 以上）。
// 只實作 lib/d1-cache.js 用到的 prepare().bind().all()/run()。
import { createRequire } from 'node:module';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

export function fakeD1() {
    const db = new DatabaseSync(':memory:');
    const statements: string[] = [];
    const statement = (sql: string, args: unknown[]) => ({
        bind: (...next: unknown[]) => statement(sql, next),
        all: async () => {
            statements.push(sql);
            return { results: db.prepare(sql).all(...args) };
        },
        run: async () => {
            statements.push(sql);
            db.prepare(sql).run(...args);
            return { success: true };
        },
    });
    return {
        prepare: (sql: string) => statement(sql, []),
        statements,
        rows: () => db.prepare('SELECT key, value, stored_at, expires_at, invalidated_at FROM edge_cache ORDER BY key').all() as {
            key: string; value: string | null; stored_at: number; expires_at: number; invalidated_at: number;
        }[],
    };
}

/** 一律出錯的 D1（超量、服務中斷） */
export const brokenD1 = () => ({
    prepare: () => {
        const fail = async () => { throw new Error('D1_ERROR: quota exceeded'); };
        const s: { bind: () => unknown; all: typeof fail; run: typeof fail } = { bind: () => s, all: fail, run: fail };
        return s;
    },
});

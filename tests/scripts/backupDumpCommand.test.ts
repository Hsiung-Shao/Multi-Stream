import { describe, expect, it } from 'vitest';
// @ts-expect-error 純 JS 腳本沒有型別
import { dumpCommand } from '../../scripts/backup/lib.mjs';

describe('備份匯出指令', () => {
  const db = { host: 'db.example.com', port: 5432, user: 'backup_reader', caFile: 'C:/ca.crt' };
  const cmd = () => dumpCommand(db, 'fake-secret');

  it('匯出內容不寫進 Docker 日誌', () => {
    const { args } = cmd();
    expect(args[args.indexOf('--log-driver') + 1]).toBe('none');
  });
  it('容器自己有時限，不會一直握住正式站的鎖', () => {
    const { args } = cmd();
    expect(args[args.indexOf('--entrypoint') + 1]).toBe('timeout');
    expect(args).toContain('--init'); // timeout 當 PID 1 時殺不掉子程序
    expect(args.join('\n')).toContain('--lock-wait-timeout=60s');
  });
  it('遠端連線驗證憑證，沒有憑證檔就拒絕', () => {
    expect(cmd().args).toContain('PGSSLMODE=verify-full');
    expect(() => dumpCommand({ ...db, caFile: undefined }, 'x')).toThrow('caFile');
  });
  it('密碼不出現在指令參數', () => {
    expect(cmd().args.join('\n')).not.toContain('fake-secret');
  });
});

// 兩步驟驗證的備援碼：8 組、每組 10 字元（約 49 bits，配合每日 5 次上限），資料庫只存 SHA-256

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 不含易混淆的 0/O/1/I/L

/** @returns {string[]} 8 組 XXXXX-XXXXX */
export function generateBackupCodes() {
    return Array.from({ length: 8 }, () => {
        const chars = Array.from(crypto.getRandomValues(new Uint32Array(10)), (n) => ALPHABET[n % ALPHABET.length]).join('');
        return `${chars.slice(0, 5)}-${chars.slice(5)}`;
    });
}

/** 使用者輸入可能帶空白、連字號或小寫，統一後再雜湊 */
export async function hashBackupCode(code) {
    const bytes = new TextEncoder().encode(code.replace(/[\s-]/g, '').toUpperCase());
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

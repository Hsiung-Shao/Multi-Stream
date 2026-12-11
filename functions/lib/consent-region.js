// Google 要求用認證 CMP 收同意的地區：歐洲經濟區（歐盟 27 國＋冰島、列支敦斯登、挪威）、英國、瑞士
const CMP_COUNTRIES = new Set([
    'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU',
    'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
    'IS', 'LI', 'NO',
    'GB', 'CH',
]);

/** @param {string | undefined | null} country Cloudflare 的兩碼國家代碼 */
export function isCmpRegion(country) {
    return typeof country === 'string' && CMP_COUNTRIES.has(country.toUpperCase());
}

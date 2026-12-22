// 服務條款（/terms）。條文在 terms namespace：繁中與英文，其他語言 fallback 英文
import { useTranslation } from 'react-i18next';
import { StaticPageHeader } from '../StaticPageHeader';
import { SiteFooter } from '../SiteFooter';
import { RouteLink } from '../Navigation/RouteLink';
import { GITHUB_REPO_URL } from '../../config/links';
import { EmailLink } from '../EmailLink';

const MAIL = 'feedback@multistreaming.org';
const LINKS: Record<string, { key: string; href: string }[]> = {
    s3: [
        { key: 's3.youtubeTerms', href: 'https://www.youtube.com/t/terms' },
        { key: 's3.googlePrivacy', href: 'https://policies.google.com/privacy' },
        { key: 's3.googlePermissions', href: 'https://myaccount.google.com/permissions' },
    ],
    s4: [
        { key: 's4.twitchTerms', href: 'https://legal.twitch.com/legal/terms-of-service/' },
        { key: 's4.kickTerms', href: 'https://kick.com/terms-of-service' },
    ],
    s7: [{ key: 's7.link', href: GITHUB_REPO_URL }],
};
const LINK_CLS = 'text-foreground underline underline-offset-4 hover:opacity-80';

type TFn = (key: string) => string;

export function TermsPage() {
    const { t } = useTranslation(['terms', 'common']);
    const tx = t as unknown as TFn;
    return (
        <div className="min-h-screen bg-background text-foreground">
            <StaticPageHeader title={tx('terms:title')} analyticsCategory="TermsPage" />
            <main className="mx-auto max-w-3xl px-5 py-12">
                <h1 className="text-3xl font-bold">{tx('terms:title')}</h1>
                <p className="mt-2 text-sm text-muted-foreground">{tx('terms:updated')}</p>
                <p className="mt-6 leading-relaxed text-muted-foreground">
                    {tx('terms:intro')}{' '}
                    <RouteLink to="privacy" className={LINK_CLS}>{tx('common:landing.footer.privacy')}</RouteLink>
                </p>
                {Array.from({ length: 10 }, (_, i) => `s${i + 1}`).map(s => (
                    <section key={s} className="mt-10">
                        <h2 className="text-lg font-semibold">{tx(`terms:${s}.title`)}</h2>
                        {tx(`terms:${s}.body`).split('\n').map(p => <p key={p} className="mt-3 leading-relaxed text-muted-foreground">{p}</p>)}
                        {LINKS[s] && (
                            <ul className="mt-3 space-y-1.5">
                                {LINKS[s].map(l => (
                                    <li key={l.key}><a className={LINK_CLS} href={l.href} target="_blank" rel="noopener noreferrer">{tx(`terms:${l.key}`)}</a></li>
                                ))}
                            </ul>
                        )}
                        {s === 's10' && <p className="mt-2"><EmailLink className={LINK_CLS} address={MAIL} /></p>}
                    </section>
                ))}
            </main>
            <SiteFooter analyticsCategory="TermsPage" />
        </div>
    );
}

// 投稿新 VTuber 的表單（/schedule/submit）：左側表單、右側即時預覽（手機版預覽在表單下方）。
// 輸入 YouTube 頻道網址後自動帶入名稱與頭像（useChannelLookup）；已在週表上或已有人推薦時提早導引。
// 送出走 /api/vtuber/contribute（Turnstile＋頻率限制，先進後台待審）。欄位驗證與後端（functions/lib/vtuber-submit.js）一致。

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useForm, Controller, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, Send } from 'lucide-react';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { Label } from '../../components/ui/label';
import { Button } from '../../components/ui/button';
import { RadioGroup, RadioGroupItem } from '../../components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../components/ui/select';
import { RouteLink } from '../../components/Navigation/RouteLink';
import { TurnstileWidget, type TurnstileHandle } from '../../components/turnstile/TurnstileWidget';
import { schedulePersonPage } from '../../config/schedulePerson';
import { submitContribution, SubmitError, type AffiliationType } from './api';
import { useChannelLookup } from './useChannelLookup';
import { useGroups, type GroupsStatus } from './useGroups';
import { matchGroup, type GroupInfo } from './groupMatch';
import { ContributePreviewCard } from './ContributePreviewCard';
import { isHttpUrl } from './urlValidation';

const NATIONALITIES = ['TW', 'HK', 'MY', 'JP', 'KR', 'OTHER'] as const;
const YT_AVATAR = /^https:\/\/yt3\.(ggpht|googleusercontent)\.com\/[^\s"'<>]+$/;

interface FormValues {
    youtubeUrl: string;
    name: string;
    affiliation: AffiliationType;
    groupName: string;
    groupUrl: string;
    nationality: (typeof NATIONALITIES)[number];
    evidenceUrl: string;
    bio: string;
    avatarUrl: string;
    subscribers: string;
    x: string;
    facebook: string;
    instagram: string;
    twitch: string;
    note: string;
    contact: string;
}

const EMPTY: FormValues = {
    youtubeUrl: '',
    name: '',
    affiliation: 'personal',
    groupName: '',
    groupUrl: '',
    nationality: 'TW',
    evidenceUrl: '',
    bio: '',
    avatarUrl: '',
    subscribers: '',
    x: '',
    facebook: '',
    instagram: '',
    twitch: '',
    note: '',
    contact: '',
};

/** 填的公司或社團不在資料庫時回比對結果。清單讀取中或失敗時不下判斷，回 null */
function findNewGroup(affiliation: AffiliationType, groupName: string, groups: GroupInfo[], status: GroupsStatus) {
    if (affiliation === 'personal' || status !== 'ready') return null;
    const match = matchGroup(groupName, groups);
    return match.state === 'new' ? match : null;
}

/** 欄位外框：label、必填標記、提示或錯誤；子元素拿到 aria 屬性（連到提示與錯誤） */
function Field({
    id,
    label,
    required,
    hint,
    error,
    children,
}: {
    id: string;
    label: string;
    required?: boolean;
    hint?: string;
    error?: string;
    children: (aria: { id: string; 'aria-invalid': boolean; 'aria-required'?: boolean; 'aria-describedby'?: string }) => ReactNode;
}) {
    const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
    return (
        <div className="space-y-1.5">
            <Label htmlFor={id} className="text-sm font-medium">
                {label}
                {required && <span className="ml-0.5 text-[#e5173f]" aria-hidden="true">*</span>}
            </Label>
            {children({ id, 'aria-invalid': !!error, ...(required ? { 'aria-required': true } : {}), ...(describedBy ? { 'aria-describedby': describedBy } : {}) })}
            {error ? (
                <p id={`${id}-err`} role="alert" className="text-xs text-destructive">{error}</p>
            ) : hint ? (
                <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>
            ) : null}
        </div>
    );
}

function SectionHeading({ children }: { children: ReactNode }) {
    return (
        <div className="flex items-center gap-3 pt-2">
            <h2 className="shrink-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{children}</h2>
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
        </div>
    );
}

export function ContributeForm({ initialName = '' }: { initialName?: string }) {
    const { t } = useTranslation('schedule');
    const { groups, status: groupsStatus } = useGroups();
    const { control, register, handleSubmit, setValue, setFocus, getValues, reset, formState } = useForm<FormValues>({
        defaultValues: { ...EMPTY, name: initialName },
        mode: 'onTouched',
    });
    const { errors, isSubmitting } = formState;
    const values = useWatch({ control });
    const lookup = useChannelLookup(values.youtubeUrl ?? '');
    const turnstile = useRef<TurnstileHandle>(null);
    // 自動帶入的值：欄位仍是這個值時，換頻道就跟著換（或清空）；送出時自動帶入的頭像不送，交給後端用頻道頭像
    const autoFilled = useRef({ name: '', avatarUrl: '' });
    const [token, setToken] = useState<string | null>(null);
    const [serverError, setServerError] = useState<string | null>(null);
    const [existing, setExisting] = useState<{ name: string; slug: string } | null>(null);
    const [done, setDone] = useState<string | null>(null);

    useEffect(() => {
        // 換了頻道（重新查詢、查詢失敗或清空）：先拿掉上一個頻道的「已在週表上」提示
        if (lookup.status !== 'found') setExisting(null);
        if (lookup.status === 'loading') return;
        const next = lookup.status === 'found' ? { name: lookup.result.channel.title ?? '', avatarUrl: lookup.result.channel.avatarUrl ?? '' } : { name: '', avatarUrl: '' };
        for (const key of ['name', 'avatarUrl'] as const) {
            const current = getValues(key);
            if (current === '' || current === autoFilled.current[key]) {
                // 使用者沒改過：跟著新頻道（新頻道沒有值就清空，不留上一個頻道的）
                if (key === 'name' && current === '' && !next.name) {
                    autoFilled.current.name = '';
                    continue;
                }
                setValue(key, next[key], { shouldValidate: key === 'name' && !!next.name });
                autoFilled.current[key] = next[key];
            }
        }
        if (lookup.status === 'found') setExisting(lookup.result.exists);
        // 只在查詢結果改變時跑；getValues／setValue 是 react-hook-form 的穩定函式，autoFilled 是 ref
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [lookup]);

    const groupLabel =
        values.affiliation === 'personal' ? t('contribute.affiliation.personal') : (values.groupName || '').trim() || t(`contribute.affiliation.${values.affiliation ?? 'agency'}`);
    const preview = useMemo(
        () => ({
            name: (values.name || '').trim(),
            avatarUrl: (values.avatarUrl || '').trim(),
            groupLabel,
            nationality: values.nationality || 'TW',
            bio: (values.bio || '').trim(),
            subscribers: (values.subscribers || '').trim(),
            hasYoutube: lookup.status === 'found',
            socials: { x: !!values.x?.trim(), facebook: !!values.facebook?.trim(), instagram: !!values.instagram?.trim(), twitch: !!values.twitch?.trim() },
        }),
        [values, groupLabel, lookup.status],
    );

    const newGroup = useMemo(
        () => findNewGroup(values.affiliation ?? 'personal', values.groupName ?? '', groups, groupsStatus),
        [values.affiliation, values.groupName, groups, groupsStatus],
    );
    const pickGroup = (name: string) => {
        setValue('groupName', name, { shouldValidate: true });
        // 被點的按鈕會消失，焦點移回名稱欄位
        setFocus('groupName');
    };

    const onSubmit = async (v: FormValues) => {
        setServerError(null);
        const avatar = v.avatarUrl.trim();
        try {
            await submitContribution({
                youtubeUrl: v.youtubeUrl.trim(),
                name: v.name.trim(),
                nationality: v.nationality,
                // 台灣不需要證據：欄位隱藏後殘留的舊值不送
                nationalityEvidenceUrl: v.nationality === 'TW' ? undefined : v.evidenceUrl.trim() || undefined,
                affiliation: {
                    type: v.affiliation,
                    groupName: v.affiliation === 'personal' ? undefined : v.groupName.trim(),
                    // 只有新團體才送：欄位隱藏後殘留的舊值不送
                    groupUrl: findNewGroup(v.affiliation, v.groupName, groups, groupsStatus) ? v.groupUrl.trim() || undefined : undefined,
                },
                bio: v.bio.trim() || undefined,
                avatarUrl: avatar && avatar !== autoFilled.current.avatarUrl ? avatar : undefined,
                subscriberCount: v.subscribers.trim() || undefined,
                socials: { x: v.x.trim(), facebook: v.facebook.trim(), instagram: v.instagram.trim(), twitch: v.twitch.trim() },
                note: v.note.trim() || undefined,
                contact: v.contact.trim() || undefined,
                turnstileToken: token,
            });
            setDone(v.name.trim());
        } catch (e) {
            const code = e instanceof SubmitError ? e.code : 'generic';
            if (code === 'exists' && e instanceof SubmitError && e.data?.vtuber) setExisting(e.data.vtuber as { name: string; slug: string });
            setServerError(t(`contribute.error.${code}`, { defaultValue: t('contribute.error.generic') }));
        } finally {
            // token 只能用一次：不論成敗都換新的
            turnstile.current?.reset();
        }
    };

    if (done) {
        return (
            <div role="status" className="mx-auto flex max-w-lg flex-col items-center gap-3 rounded-2xl border border-border px-6 py-14 text-center">
                <CheckCircle2 className="size-10 text-emerald-500" aria-hidden="true" />
                <h2 className="text-xl font-bold">{t('contribute.successTitle')}</h2>
                <p className="text-sm text-muted-foreground">{t('contribute.successBody', { name: done })}</p>
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                    <Button
                        variant="outline"
                        onClick={() => {
                            reset(EMPTY);
                            autoFilled.current = { name: '', avatarUrl: '' };
                            setDone(null);
                            setExisting(null);
                        }}
                    >
                        {t('contribute.successAgain')}
                    </Button>
                    <Button asChild>
                        <RouteLink to="schedule">{t('contribute.backToSchedule')}</RouteLink>
                    </Button>
                </div>
            </div>
        );
    }

    const lookupError =
        lookup.status === 'error'
            ? t(`contribute.error.${lookup.code === 'not_found' ? 'youtube_not_found' : lookup.code === 'fetch_failed' ? 'youtube_fetch_failed' : lookup.code}`, {
                  defaultValue: t('contribute.error.youtube_fetch_failed'),
              })
            : undefined;
    const needsEvidence = values.nationality !== 'TW';
    const required = { required: t('contribute.required') };
    const maxLen = (max: number) => ({ maxLength: { value: max, message: t('contribute.tooLong', { max }) } });

    return (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-5">
                <SectionHeading>{t('contribute.section.channel')}</SectionHeading>
                <Field
                    id="cf-youtube"
                    label={t('contribute.youtubeUrl')}
                    required
                    error={errors.youtubeUrl?.message || lookupError}
                    hint={lookup.status === 'loading' ? t('contribute.lookingUp') : lookup.status === 'found' && lookup.result.channel.title ? t('contribute.found', { title: lookup.result.channel.title }) : t('contribute.youtubeUrlHint')}
                >
                    {(aria) => (
                        <div className="relative">
                            <Input {...aria} inputMode="url" autoComplete="off" maxLength={300} placeholder={t('contribute.youtubeUrlPlaceholder')} {...register('youtubeUrl', { ...required, ...maxLen(300) })} />
                            {lookup.status === 'loading' && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />}
                        </div>
                    )}
                </Field>

                {existing && (
                    <div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
                        <AlertTriangle size={16} className="shrink-0 text-amber-500" aria-hidden="true" />
                        <span className="flex-1">
                            {t('contribute.exists', { name: existing.name })}
                            <span className="block text-xs text-muted-foreground">{t('contribute.existsHint')}</span>
                        </span>
                        <RouteLink to={schedulePersonPage(existing.slug)} className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline">
                            {t('contribute.existsAction')}
                            <ExternalLink size={13} aria-hidden="true" />
                        </RouteLink>
                    </div>
                )}
                {!existing && lookup.status === 'found' && lookup.result.pending && (
                    <p role="status" className="rounded-xl border border-border bg-foreground/[0.03] px-4 py-3 text-sm text-muted-foreground">{t('contribute.pending')}</p>
                )}

                <SectionHeading>{t('contribute.section.profile')}</SectionHeading>
                <div className="grid gap-5 sm:grid-cols-2">
                    <Field id="cf-name" label={t('contribute.name')} required error={errors.name?.message}>
                        {(aria) => <Input {...aria} maxLength={100} placeholder={t('contribute.namePlaceholder')} {...register('name', { ...required, ...maxLen(100) })} />}
                    </Field>
                    <Field id="cf-nationality" label={t('contribute.nationality')} required hint={t('contribute.nationalityHint')}>
                        {(aria) => (
                            <Controller
                                control={control}
                                name="nationality"
                                render={({ field }) => (
                                    <Select value={field.value} onValueChange={field.onChange}>
                                        <SelectTrigger {...aria} className="w-full">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {NATIONALITIES.map((n) => (
                                                <SelectItem key={n} value={n}>
                                                    {t(`nationality.${n}`)}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                )}
                            />
                        )}
                    </Field>
                </div>
                {needsEvidence && (
                    <Field id="cf-evidence" label={t('contribute.evidence')} required error={errors.evidenceUrl?.message}>
                        {(aria) => (
                            <Input
                                {...aria}
                                inputMode="url"
                                maxLength={2048}
                                placeholder={t('contribute.evidencePlaceholder')}
                                {...register('evidenceUrl', {
                                    validate: (v) => (getValues('nationality') === 'TW' ? true : !v.trim() ? t('contribute.required') : isHttpUrl(v) || t('contribute.invalidUrl')),
                                })}
                            />
                        )}
                    </Field>
                )}

                <fieldset className="space-y-2">
                    <legend className="text-sm font-medium">{t('contribute.affiliation')}</legend>
                    <Controller
                        control={control}
                        name="affiliation"
                        render={({ field }) => (
                            <RadioGroup value={field.value} onValueChange={field.onChange} className="flex flex-wrap gap-x-5 gap-y-2">
                                {(['personal', 'agency', 'circle'] as const).map((a) => (
                                    <label key={a} className="inline-flex cursor-pointer items-center gap-2 text-sm">
                                        <RadioGroupItem value={a} />
                                        {t(`contribute.affiliation.${a}`)}
                                    </label>
                                ))}
                            </RadioGroup>
                        )}
                    />
                </fieldset>
                {values.affiliation !== 'personal' && (
                    <div>
                        <Field id="cf-group" label={t('contribute.groupName')} required error={errors.groupName?.message}>
                            {(aria) => (
                                <>
                                    <Input
                                        {...aria}
                                        list="cf-group-options"
                                        maxLength={100}
                                        placeholder={t('contribute.groupNamePlaceholder')}
                                        {...register('groupName', {
                                            ...maxLen(100),
                                            validate: (v) => getValues('affiliation') === 'personal' || !!v.trim() || t('contribute.required'),
                                        })}
                                    />
                                    <datalist id="cf-group-options">
                                        {groups
                                            .filter((g) => g.kind === 'agency' || g.kind === 'circle')
                                            .map((g) => (
                                                <option key={g.name} value={g.name} />
                                            ))}
                                    </datalist>
                                </>
                            )}
                        </Field>
                        {/* live region 要先在畫面上，內容出現時螢幕閱讀器才會唸 */}
                        <p aria-live="polite" className="text-xs text-muted-foreground [&:not(:empty)]:mt-1.5">
                            {newGroup ? t('contribute.newGroup') : ''}
                        </p>
                        {newGroup && newGroup.similar.length > 0 && (
                            <div role="group" aria-labelledby="cf-group-similar" className="mt-2 flex flex-wrap items-center gap-2">
                                <span id="cf-group-similar" className="text-xs text-muted-foreground">{t('contribute.similarGroups')}</span>
                                {newGroup.similar.map((g) => (
                                    <Button key={g.name} type="button" variant="outline" size="sm" onClick={() => pickGroup(g.name)} className="h-auto min-h-8 max-w-full whitespace-normal break-all py-1 text-left">
                                        {g.name}
                                    </Button>
                                ))}
                            </div>
                        )}
                        {newGroup && (
                            <div className="mt-5">
                                <Field id="cf-group-url" label={t('contribute.groupUrl')} error={errors.groupUrl?.message}>
                                    {(aria) => (
                                        <Input
                                            {...aria}
                                            inputMode="url"
                                            maxLength={2048}
                                            placeholder="https://…"
                                            {...register('groupUrl', {
                                                validate: (v) =>
                                                    !findNewGroup(getValues('affiliation'), getValues('groupName'), groups, groupsStatus) || !v.trim() || isHttpUrl(v) || t('contribute.invalidUrl'),
                                            })}
                                        />
                                    )}
                                </Field>
                            </div>
                        )}
                    </div>
                )}

                <Field id="cf-bio" label={t('contribute.bio')} error={errors.bio?.message}>
                    {(aria) => <Textarea {...aria} rows={4} maxLength={500} placeholder={t('contribute.bioPlaceholder')} {...register('bio', maxLen(500))} />}
                </Field>
                <div className="grid gap-5 sm:grid-cols-2">
                    <Field id="cf-avatar" label={t('contribute.avatar')} error={errors.avatarUrl?.message}>
                        {(aria) => (
                            <Input
                                {...aria}
                                inputMode="url"
                                maxLength={2048}
                                placeholder="https://yt3.googleusercontent.com/…"
                                {...register('avatarUrl', { validate: (v) => !v.trim() || YT_AVATAR.test(v.trim()) || t('contribute.error.invalid_avatar') })}
                            />
                        )}
                    </Field>
                    <Field id="cf-subs" label={t('contribute.subscribers')} hint={t('contribute.subscribersHint')} error={errors.subscribers?.message}>
                        {(aria) => <Input {...aria} maxLength={20} placeholder={t('contribute.subscribersPlaceholder')} {...register('subscribers', maxLen(20))} />}
                    </Field>
                </div>

                <SectionHeading>{t('contribute.section.social')}</SectionHeading>
                <div className="grid gap-4 sm:grid-cols-2">
                    {(['x', 'twitch', 'facebook', 'instagram'] as const).map((k) => (
                        <Field key={k} id={`cf-${k}`} label={t(`contribute.social.${k}`)} error={errors[k]?.message}>
                            {(aria) => (
                                <Input
                                    {...aria}
                                    autoComplete="off"
                                    maxLength={300}
                                    placeholder={k === 'facebook' ? 'https://www.facebook.com/…' : k === 'twitch' ? 'twitch.tv/…' : '@…'}
                                    {...register(k, maxLen(300))}
                                />
                            )}
                        </Field>
                    ))}
                </div>

                <SectionHeading>{t('contribute.section.more')}</SectionHeading>
                <Field id="cf-note" label={t('contribute.note')} error={errors.note?.message}>
                    {(aria) => <Textarea {...aria} rows={3} maxLength={500} placeholder={t('contribute.notePlaceholder')} {...register('note', maxLen(500))} />}
                </Field>
                <Field id="cf-contact" label={t('contribute.contact')} hint={t('contribute.contactHint')} error={errors.contact?.message}>
                    {(aria) => <Input {...aria} autoComplete="email" maxLength={200} {...register('contact', maxLen(200))} />}
                </Field>

                <div className="flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-end sm:justify-between">
                    <TurnstileWidget ref={turnstile} onToken={setToken} />
                    <Button type="submit" size="lg" disabled={isSubmitting || token === null || !!existing || lookup.status === 'loading'} className="gap-2 sm:ml-auto">
                        {isSubmitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
                        {t(isSubmitting ? 'contribute.submitting' : 'contribute.submit')}
                    </Button>
                </div>
                {serverError && <p role="alert" className="text-sm text-destructive">{serverError}</p>}
            </form>

            {/* 只渲染一份：桌機在右側、手機在表單下方 */}
            <ContributePreviewCard data={preview} />
        </div>
    );
}

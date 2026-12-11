// Data report "Taiwanese VTuber debut trends" copy. Every number is interpolated from the snapshot in src/data/reports;
// after the quarterly re-run, re-check the qualitative claims (weekend debuts dominate, July peaks, older cohorts stream less, …).
export default {
    'crumb': 'Taiwanese VTuber debut trends',
    'hero.title': 'How many Taiwanese VTubers debut each year? A timeline of {{withDebut}} debuts',
    'hero.subtitle': 'Of the {{total}} Taiwanese VTubers listed on MultiStream Hub, {{withDebut}} have a recorded debut date. We broke them down by year, month and day of the week, and checked how many from each year are still streaming.',
    'asOf': 'Data snapshot: {{generated}}. Updated every quarter.',

    'summary.1': 'From {{firstFull}} to {{lastFull}}, about {{fullAvg}} Taiwanese VTubers debuted each year; the busiest year was {{peakYear}} with {{peakYearN}}.',
    'summary.2': 'Debuts cluster at the weekend: Friday to Sunday account for {{weekendShare}}, and Saturday alone for {{satShare}}.',
    'summary.3': 'Of those who debuted in {{firstFull}}, {{firstLive}} streamed in the last 30 days; for the {{lastFull}} cohort it is {{lastLive}}.',
    'summary.4': '{{both}} have both a YouTube and a Twitch channel, {{ytOnly}} are YouTube only, and just {{twOnly}} are Twitch only.',

    'method.title': 'Where the data comes from',
    'method.p1': 'The MultiStream Hub VTuber roster lists {{total}} VTubers marked as Taiwanese. Debut dates come from a public list of Taiwanese VTubers plus our own curation; {{withDebut}} ({{debutCoverage}}) have one, ranging from {{fromYear}} to {{toMonth}}.',
    'method.p2': '“Streamed in the last 30 days” is based on the latest stream the stream schedule detected; “graduated” is the status on the roster. “Corporate” uses the same definition as the Agency filter on the stream schedule: signed to an agency, including collaborating talents.',

    'years.title': 'How many Taiwanese VTubers debut each year?',
    'years.p1': 'Since {{firstFull}}, at least {{fullMin}} newcomers have debuted every year. {{peakYear}} was the busiest ({{peakYearN}}), with a slight decline since, to {{lastFullN}} in {{lastFull}}; the list is updated with a delay, so recent years may be undercounted. The {{lastYear}} list is still being filled in, so it cannot be compared with earlier years.',
    'years.caption': 'Debuts per year (VTubers with a debut date)',
    'years.partial': '{{year}} (partial)',
    'col.year': 'Debut year',
    'col.debuts': 'Debuts',

    'when.title': 'Which months and weekdays are most popular?',
    'when.p1': 'Debut dates lean heavily towards the weekend: about {{weekdayAvg}} a day on average from Monday to Thursday, {{sat}} on Saturdays, and {{weekendShare}} from Friday to Sunday. A debut stream wants as many viewers as possible, and the weekend is the usual choice.',
    'when.dowCaption': 'Debuts by day of the week',
    'col.dow': 'Day',
    'when.p2': 'By month, using the full years {{monthFrom}}–{{monthTo}}: {{monthPeak}} has the most debuts ({{monthPeakN}}) and {{monthLow}} the fewest ({{monthLowN}}). June to August and December are busier, around the summer and year-end holidays.',
    'when.monthCaption': 'Debuts by month ({{monthFrom}}–{{monthTo}})',
    'col.month': 'Month',

    'cohort.title': 'How many are still streaming after debut?',
    'cohort.p1': 'The table groups VTubers by debut year. “Streamed in the last 30 days” is the share the stream schedule saw live in the 30 days before the snapshot; “graduated” is the share marked as graduated on the roster.',
    'cohort.caption': 'Where each debut year stands today',
    'col.live30': 'Streamed in last 30 days',
    'col.graduated': 'Graduated',
    'col.corporate': 'Corporate share',
    'cohort.p2': 'Between {{firstFull}} and {{lastFull}}, the earlier the debut, the fewer are still streaming: {{firstLive}} of the {{firstFull}} cohort streamed recently and {{firstGrad}} have graduated, versus {{lastLive}} and {{lastGrad}} for {{lastFull}}. Those who neither graduated nor streamed may be on hiatus, on another platform, or simply undetected; this data cannot tell them apart. Only {{earlyN}} debuted before {{firstFull}} in total, so figures for those years swing easily.',

    'corp.title': 'How many are corporate?',
    'corp.p1': 'The roster currently lists {{corp}} corporate VTubers, about {{corpShare}}. By debut year, corporate talents were {{corpFirst}} of the {{firstFull}} cohort and {{corpLast}} of {{lastFull}}; Taiwan’s VTuber scene is still mostly independent. This follows the roster: graduated talents still count under their former agency, while those who left and kept streaming as independents count as independent; there are only a handful of the latter.',

    'platform.title': 'YouTube or Twitch?',
    'platform.p1': '{{both}} of Taiwanese VTubers have channels on both platforms, {{ytOnly}} are YouTube only, and only {{twOnlyN}} ({{twOnly}}) are Twitch only. Having a channel does not mean streaming on both, but almost everyone keeps a home on YouTube.',
    'platform.caption': 'Platform mix of Taiwanese VTubers',
    'col.platform': 'Platform',
    'col.vtubers': 'VTubers',
    'platform.both': 'YouTube + Twitch',
    'platform.youtubeOnly': 'YouTube only',
    'platform.twitchOnly': 'Twitch only',
    'platform.none': 'No active channel',

    'meaning.title': 'What this means',
    'meaning.p1': 'For viewers: at least {{fullMin}} newcomers debut every year, mostly at the weekend. If you want to catch a debut, the weekend stream schedule is the best place to look.',
    'meaning.p2': 'For VTubers planning a debut: Saturday is the most crowded debut day and far fewer debut on weekdays, so there is less competition. This is inferred from debut counts alone; we have no viewer numbers for debut streams to show which day works better.',

    'limits.1': 'It only covers Taiwanese VTubers listed on MultiStream Hub with a debut date ({{debutCoverage}}); those without one are not in the yearly figures.',
    'limits.2': 'The {{lastYear}} list lags behind, so recent debuts are missing and that year is left out of the comparisons.',
    'limits.3': '“Graduated” comes from the roster status; VTubers on hiatus without a graduation announcement are not counted.',
    'limits.4': '“Streamed in the last 30 days” relies on the stream schedule; YouTube surprise streams without a waiting room may be missed, so the real share is somewhat higher.',

    'faq.q1': 'How many VTubers debut in Taiwan each year?',
    'faq.a1': 'Across {{withDebut}} Taiwanese VTubers with a debut date, about {{fullAvg}} debuted each year from {{firstFull}} to {{lastFull}}; the busiest year was {{peakYear}} with {{peakYearN}}.',
    'faq.q2': 'Which day do VTubers usually debut?',
    'faq.a2': 'Saturday. Friday to Sunday account for {{weekendShare}} of debuts, and Saturday alone for {{satShare}}.',
    'faq.q3': 'How many are still streaming a few years after debut?',
    'faq.a3': '{{firstLive}} of those who debuted in {{firstFull}} streamed in the last 30 days, versus {{lastLive}} of the {{lastFull}} cohort.',

    'cta.title': 'Discover recent debuts',
    'cta.subtitle': 'The Taiwanese VTuber directory lists recently active VTubers by agency, group and independents; the stream schedule shows who is live.',
    'cta.vtubers': 'Browse the VTuber directory',
    'cta.schedule': 'Open the stream schedule',
};

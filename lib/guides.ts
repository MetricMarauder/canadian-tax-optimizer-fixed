import { PROVINCES, type ProvinceCode } from '@/lib/tax/config';

/** Date shown on guides. Update when their content or the tax data they quote changes. */
export const GUIDES_UPDATED = 'December 1, 2026';

export type GuideLink = { href: string; title: string; description: string };

/** Written guides and data pages, in the order they appear on /guides. */
export const GUIDES: GuideLink[] = [
  {
    href: '/guides/federal-tax-brackets',
    title: 'Federal tax brackets for 2025 and 2026',
    description: 'Canada’s federal income tax rates, the basic personal amount, and how brackets actually work.',
  },
  {
    href: '/guides/basic-personal-amount',
    title: 'Basic personal amount by province (2025 and 2026)',
    description: 'How much income each province and territory lets you earn before provincial tax applies.',
  },
  {
    href: '/guides/cpp-ei-rates',
    title: 'CPP and EI contribution rates for 2025 and 2026',
    description: 'Maximum pensionable and insurable earnings, contribution rates, and how they affect your refund.',
  },
  {
    href: '/guides/spousal-rrsp',
    title: 'Spousal RRSP: which spouse should contribute?',
    description: 'How a spousal RRSP works, who gets the deduction, and the three-year withdrawal rule.',
  },
  {
    href: '/guides/fhsa-vs-rrsp',
    title: 'FHSA vs RRSP for your first home',
    description: 'Limits, deductions and withdrawals compared, and how to use both for one home.',
  },
  {
    href: '/guides/tuition-transfer',
    title: 'Transferring tuition credits to a spouse or parent',
    description: 'Who can receive tuition credits, the $5,000 limit, and when carrying forward is better.',
  },
  {
    href: '/guides/donations-couples',
    title: 'Claiming charitable donations as a couple',
    description: 'Why pooling donations on one return gets a bigger credit, and how the $200 threshold works.',
  },
  {
    href: '/guides/canada-workers-benefit',
    title: 'Canada Workers Benefit: amounts and eligibility',
    description: 'Maximum amounts, income ranges and the disability supplement for low-income workers.',
  },
  {
    href: '/guides/why-refund-different',
    title: 'Why your refund is different from what you expected',
    description: 'The common reasons a refund comes in lower, or a balance owing shows up.',
  },
];

export function provinceSlug(code: ProvinceCode): string {
  const p = PROVINCES.find((x) => x.code === code)!;
  return p.name.toLowerCase().replace(/[^a-z]+/g, '-');
}

export function provinceFromSlug(slug: string): ProvinceCode | undefined {
  return PROVINCES.find((p) => provinceSlug(p.code) === slug)?.code;
}

export const provinceGuideHref = (code: ProvinceCode) => `/guides/tax-brackets/${provinceSlug(code)}`;

export const money = (n: number) => `$${Math.round(n).toLocaleString('en-CA')}`;

/** 0.0505 → "5.05%", 0.14 → "14%". */
export const pct = (r: number) => `${Number((r * 100).toFixed(3))}%`;

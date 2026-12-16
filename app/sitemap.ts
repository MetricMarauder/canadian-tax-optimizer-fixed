import type { MetadataRoute } from 'next';
import { GUIDES, provinceGuideHref } from '@/lib/guides';
import { SITE_URL } from '@/lib/site';
import { PROVINCES } from '@/lib/tax/config';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const page = (path: string, priority: number, changeFrequency: 'monthly' | 'yearly' = 'yearly') => ({
    url: `${SITE_URL}${path}`,
    changeFrequency,
    priority,
  });
  return [
    page('/', 1, 'monthly'),
    page('/rrsp-vs-tfsa', 0.9, 'monthly'),
    page('/guides', 0.8, 'monthly'),
    ...GUIDES.map((g) => page(g.href, 0.7)),
    ...PROVINCES.map((p) => page(provinceGuideHref(p.code), 0.7)),
    page('/about', 0.4),
    page('/privacy', 0.2),
    page('/disclaimer', 0.2),
    page('/contact', 0.2),
  ];
}

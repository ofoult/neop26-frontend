import { routing, type Locale } from '@/i18n/routing';

/**
 * Locales that stay live for visitors but are kept out of search indexes:
 * their pages carry `noindex, follow`, and they're left out of the sitemap and
 * of every page's hreflang alternates. Chosen on 2026-12-22 from 90 days of
 * GA4 + Search Console data (22 Sep–20 Dec): together they brought ~13% of
 * Google + AI-assistant visits and ~7% of ticket clicks, for ~36% of the
 * sitemap's URLs. To bring one back, remove it from this list — nothing else
 * needs to change.
 */
export const NOINDEX_LOCALES: readonly Locale[] = ['nl', 'hu', 'hr', 'he', 'sv'];

/** Locales whose pages search engines may index (sitemap + hreflang). */
export const INDEXED_LOCALES: readonly Locale[] = routing.locales.filter((l) => !NOINDEX_LOCALES.includes(l));

export function isIndexedLocale(locale: string): boolean {
  return (INDEXED_LOCALES as readonly string[]).includes(locale);
}

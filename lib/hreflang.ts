import { routing } from '@/i18n/routing';
import { INDEXED_LOCALES } from '@/lib/indexedLocales';

// Open Graph wants a `language_TERRITORY` locale tag, not a bare language code.
const OG_LOCALE: Record<string, string> = {
  en: 'en_US',
  fr: 'fr_FR',
  es: 'es_ES',
  de: 'de_DE',
  he: 'he_IL',
};

export function ogLocale(locale: string): string {
  return OG_LOCALE[locale] ?? locale;
}

export function ogAlternateLocales(locale: string): string[] {
  return routing.locales.filter((l) => l !== locale).map(ogLocale);
}

/**
 * Prefixes `path` (e.g. "/event/foo-123") with `locale`, mirroring the app's
 * `localePrefix: 'as-needed'` routing — the default locale stays unprefixed,
 * and "/" becomes the bare locale prefix (e.g. "/fr").
 */
export function localePath(path: string, locale: string): string {
  if (locale === routing.defaultLocale) return path;
  // The locale home is `/fr`, not `/fr/`: the trailing-slash form 308s to it,
  // so using it in canonicals, hreflang and the sitemap pointed Google at a redirect.
  return path === '/' ? `/${locale}` : `/${locale}${path}`;
}

/**
 * hreflang alternates for `path` across every indexed locale (plus
 * x-default; see lib/indexedLocales.ts for the noindex ones), as paths relative to metadataBase — for `Metadata.alternates.languages`.
 */
export function hreflangAlternates(path: string): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const locale of INDEXED_LOCALES) {
    languages[locale] = localePath(path, locale);
  }
  languages['x-default'] = path;
  return languages;
}

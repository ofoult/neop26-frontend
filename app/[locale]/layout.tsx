import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { Instrument_Serif, Schibsted_Grotesk } from 'next/font/google';
import Script from 'next/script';
import '../globals.css';
import { Chrome } from '@/components/Chrome';
import { CurrencyProvider } from '@/lib/currency';
import { SITE_URL } from '@/lib/site';
import { Analytics } from '@vercel/analytics/next';
import { routing, type Locale } from '@/i18n/routing';
import { isRtlLocale } from '@/lib/rtl';
import { ogAlternateLocales, ogLocale } from '@/lib/hreflang';
import { isIndexedLocale } from '@/lib/indexedLocales';

const sans = Schibsted_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800', '900'],
  variable: '--font-sans',
  display: 'swap',
});

const serif = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-serif',
  display: 'swap',
});

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

// Title/description are localized via the `Metadata` namespace (see
// messages/*.json) so pages that don't define their own generateMetadata —
// home, browse, checkout, confirmation — get real per-locale copy instead of
// English text under a translated hreflang. `openGraph.locale`/`alternateLocale`
// are also set here since they're valid for every page regardless of path;
// canonical/hreflang alternates are deliberately NOT set at this level
// (they're path-specific — set only by pages that define their own
// generateMetadata, e.g. the home page and event/performer/venue detail
// pages, so routes without their own metadata keep behaving exactly as
// before rather than inheriting an incorrect "/" canonical).
export async function generateMetadata({ params }: { params: { locale: string } }): Promise<Metadata> {
  const { locale } = params;
  const t = await getTranslations({ locale, namespace: 'Metadata' });
  const title = t('title');
  const description = t('description');
  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: title,
      template: '%s | neop',
    },
    description,
    openGraph: {
      siteName: 'neop',
      title,
      description,
      url: '/',
      type: 'website',
      locale: ogLocale(locale),
      alternateLocale: ogAlternateLocales(locale),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
    // Live for visitors, kept out of search indexes (lib/indexedLocales.ts).
    // Pages that set their own `robots` (past events) are already noindex.
    ...(isIndexedLocale(locale) ? {} : { robots: { index: false, follow: true } }),
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { locale: string };
}) {
  const { locale } = params;
  if (!routing.locales.includes(locale as Locale)) {
    notFound();
  }

  // Enables static rendering for this locale segment (see next-intl docs).
  setRequestLocale(locale);

  const messages = await getMessages();
  const dir = isRtlLocale(locale) ? 'rtl' : 'ltr';

  return (
    <html lang={locale} dir={dir} className={`${sans.variable} ${serif.variable}`}>
      <head>
        <Script async src="https://www.googletagmanager.com/gtag/js?id=G-2QQYVYSB98" strategy="afterInteractive" />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());

            gtag('config', 'G-2QQYVYSB98');
          `}
        </Script>
        {/* Microsoft Clarity (session recordings / heatmaps), set up from Bing Webmaster Tools. */}
        <Script id="microsoft-clarity" strategy="afterInteractive">
          {`
            (function(c,l,a,r,i,t,y){
                c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i+"?ref=bwt";
                y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
            })(window, document, "clarity", "script", "z8kdhq64hi");
          `}
        </Script>
      </head>
      <body>
        <div id="root" style={{ minHeight: '100vh' }}>
          <NextIntlClientProvider messages={messages}>
            <CurrencyProvider>
              <Chrome>{children}</Chrome>
            </CurrencyProvider>
          </NextIntlClientProvider>
        </div>
        <Analytics />
      </body>
    </html>
  );
}

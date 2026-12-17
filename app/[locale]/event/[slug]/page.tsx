import type { Metadata } from 'next';
import { Link } from '@/i18n/navigation';
import { notFound, permanentRedirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';
import { CountryFlag } from '@/components/Flag';
import { Icon } from '@/components/Icon';
import { Skeleton } from '@/components/Skeleton';
import { EventAbout } from '@/components/EventAbout';
import { TicketsAndSeatingPlan } from '@/components/TicketsAndSeatingPlan';
import { fetchEvent, fetchEventListings, fetchEventSeatingPlan, fetchPerformerEvents, fetchSeatingPlanSvgMarkup, fetchSubtypes } from '@/lib/api';
import { categoryById } from '@/lib/categories';
import { countryCodeFor } from '@/lib/countryCodes';
import { fmtDateLong, fmtTime, isPastEvent } from '@/lib/format';
import { breadcrumbJsonLd, eventJsonLd, jsonLdScript } from '@/lib/jsonld';
import { hreflangAlternates, localePath, ogAlternateLocales, ogLocale } from '@/lib/hreflang';
import { eventHref, parseIdFromSlugParam, performerHref, slugify } from '@/lib/slug';
import { findSubcategory, toSubcategories } from '@/lib/subcategories';
import { SITE_URL } from '@/lib/site';
import type { NeopEvent } from '@/lib/types';

export const revalidate = 120;

/** Shared by the page and generateMetadata; Next.js dedupes the identical fetch(). */
async function loadEvent(slug: string): Promise<NeopEvent> {
  const id = parseIdFromSlugParam(slug);
  if (!id) notFound();
  const ev = await fetchEvent(id, revalidate); // null only on a real 404; API errors throw
  if (!ev) notFound();

  // Note: because this route has a loading.tsx, Next.js starts streaming the
  // loading fallback (200) before this async function resolves, so by the
  // time permanentRedirect() throws, the response is already committed to
  // 200 and Next downgrades it to a 0-delay <meta http-equiv="refresh">
  // instead of a real 308 — Google explicitly treats a 0-delay meta refresh
  // the same as a permanent redirect, so this still consolidates correctly
  // for crawling purposes even though the raw HTTP status isn't 3xx. Only
  // non-canonical URL variants (bare legacy ids, stale slug text) hit this
  // path — the sitemap and all internal links always use the canonical form.
  const canonical = eventHref(ev);
  if (`/event/${slug}` !== canonical) permanentRedirect(canonical);

  return ev;
}

export async function generateMetadata({ params }: { params: { locale: string; slug: string } }): Promise<Metadata> {
  setRequestLocale(params.locale);
  const ev = await loadEvent(params.slug);
  const t = await getTranslations({ locale: params.locale, namespace: 'Event' });
  const title = t('metaTitle', { title: ev.title, venue: ev.venue, city: ev.city });
  // ev.blurb already names the venue/city, so just append the date rather
  // than repeating "at venue, city" — keeps this under Google's ~155-160
  // char truncation point instead of padding it with duplicate info.
  // Note: ev.blurb itself comes from the Gigsberg feed and is English-only
  // regardless of locale — translating vendor content is out of scope here,
  // only the date suffix is locale-aware.
  const description = `${ev.blurb} ${fmtDateLong(ev.date, params.locale)}.`.slice(0, 160);
  const path = eventHref(ev);
  const canonical = localePath(path, params.locale);

  return {
    title,
    description,
    alternates: { canonical, languages: hreflangAlternates(path) },
    // A past event's page stays reachable (old links, the performer's other
    // dates) but no longer belongs in Google's index: nothing is on sale.
    ...(isPastEvent(ev.date) ? { robots: { index: false, follow: true } } : {}),
    // openGraph/twitter titles aren't run through the root layout's title
    // template, so they need the "| neop" suffix spelled out explicitly.
    openGraph: {
      title: `${title} | neop`,
      description,
      url: canonical,
      images: ev.image ? [{ url: ev.image }] : undefined,
      type: 'website',
      locale: ogLocale(params.locale),
      alternateLocale: ogAlternateLocales(params.locale),
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} | neop`,
      description,
      images: ev.image ? [{ url: ev.image, width: 1200, height: 630 }] : undefined,
    },
  };
}

export default async function EventPage({ params }: { params: { locale: string; slug: string } }) {
  setRequestLocale(params.locale);
  // Only the core event record gates the first paint — everything else
  // (ticket categories, the seating-plan SVG, "more like this") streams in
  // afterward via its own Suspense boundary, so a slow Gigsberg listing/SVG
  // fetch no longer blocks the hero from appearing.
  const ev = await loadEvent(params.slug);

  const tCat = await getTranslations({ locale: params.locale, namespace: 'Categories' });
  const cat = categoryById(ev.category);
  const countryCode = countryCodeFor(ev.country);
  const canonicalUrl = `${SITE_URL}${eventHref(ev)}`;
  const breadcrumb = breadcrumbJsonLd([
    { name: 'neop', url: `${SITE_URL}${localePath('/', params.locale)}` },
    ...(cat ? [{ name: tCat(cat.id), url: `${SITE_URL}${localePath(`/browse/${cat.id}`, params.locale)}` }] : []),
    { name: ev.title },
  ]);

  // Genre link: the genre's subcategory page when it resolves to one (same
  // slug rules as /browse/[slug]), else the category page. A failed subtypes
  // fetch just falls back to the category.
  const subs = await fetchSubtypes().then(toSubcategories).catch(() => []);
  const subcat = findSubcategory(subs, slugify(ev.genre));
  const genreHref = `/browse/${subcat && subcat.categoryId === ev.category ? subcat.slug : ev.category}`;

  return (
    <div>
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumb) }}
      />
      {/* hero */}
      <div style={{ position: 'relative', marginTop: '-88px' }}>
        <div style={{ position: 'relative', maxWidth: 'var(--maxw)', margin: '0 auto', padding: '104px 28px 4px' }}>
          {/* One discreet breadcrumb line: category > genre > artist. Gives the
              page internal links (and Google a visible trail matching the
              BreadcrumbList JSON-LD) without taking room from booking. */}
          <nav className="event-crumb" aria-label="Breadcrumb">
            {cat && <Link href={`/browse/${cat.id}`}>{tCat(cat.id)}</Link>}
            {cat && <span aria-hidden="true">›</span>}
            <Link href={genreHref}>{ev.genre}</Link>
            {ev.performerId && (
              <>
                <span aria-hidden="true">›</span>
                <Link href={performerHref(ev.performerId, ev.artist)}>{ev.artist}</Link>
              </>
            )}
          </nav>
          <h1 className="serif" style={{ fontSize: 'clamp(26px,3.6vw,44px)', margin: 0, lineHeight: 1.05, letterSpacing: '-0.01em' }}>
            {ev.performerId ? (
              <Link href={performerHref(ev.performerId, ev.artist)} className="focus-ring event-title-link">
                {ev.title}
              </Link>
            ) : (
              ev.title
            )}
          </h1>
          <div
            style={{
              display: 'flex',
              gap: '6px 18px',
              marginTop: 10,
              flexWrap: 'wrap',
              color: 'rgba(255,255,255,.9)',
              fontSize: 13,
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Icon name="cal" size={14} /> {fmtDateLong(ev.date, params.locale)}
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Icon name="clock" size={14} /> {fmtTime(ev.date, params.locale)}
            </span>
            <span className="event-meta-venue" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Icon name="pin" size={14} /> {ev.venue}, {ev.city}
            </span>
            {ev.country && (
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {countryCode && <CountryFlag code={countryCode} width={14} />}
                {/* Responsive: flag only (the name is hidden) to save room. */}
                <span className={countryCode ? 'event-meta-country-name' : undefined}>{ev.country}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* body */}
      <div style={{ maxWidth: 'var(--maxw)', margin: '0 auto', padding: '4px 28px 0' }}>
        {isPastEvent(ev.date) ? (
          // Past event: no ticket picker, no Event/Offer JSON-LD (it would
          // advertise an in-stock offer for a show that already happened), just
          // a clear "ended" notice and the about block's links to other dates.
          <PastEventNotice ev={ev} locale={params.locale} genreHref={genreHref} />
        ) : (
          /* tickets (left) + seating plan (right) */
          <Suspense fallback={<TicketsAndSeatingPlanSkeleton />}>
            <TicketsAndSeatingPlanData ev={ev} eventId={ev.id} canonicalUrl={canonicalUrl} locale={params.locale} genreHref={genreHref} />
          </Suspense>
        )}
      </div>
    </div>
  );
}

/**
 * Fetches + renders the ticket picker and seating plan; streamed in via
 * Suspense above. Also emits the event's Offer/AggregateOffer JSON-LD here
 * (rather than synchronously in EventPage) since it's the same `categories`
 * fetch that feeds the ticket picker's own price display — reusing it keeps
 * the structured data in sync with what's on the page and avoids a second
 * blocking fetch just for SEO markup.
 */
async function TicketsAndSeatingPlanData({
  ev,
  eventId,
  canonicalUrl,
  locale,
  genreHref,
}: {
  ev: NeopEvent;
  eventId: string;
  canonicalUrl: string;
  locale: string;
  genreHref: string;
}) {
  const [categories, seatingPlan, performer] = await Promise.all([
    fetchEventListings(eventId, revalidate),
    fetchEventSeatingPlan(eventId),
    // Only feeds the collapsed "about" block, so a failure must never break the page.
    ev.performerId ? fetchPerformerEvents(ev.performerId).catch(() => null) : Promise.resolve(null),
  ]);
  const svgMarkup = seatingPlan ? await fetchSeatingPlanSvgMarkup(seatingPlan.svgUrl) : null;
  return (
    <>
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: jsonLdScript(eventJsonLd(ev, canonicalUrl, locale, categories)) }}
      />
      <TicketsAndSeatingPlan ev={ev} categories={categories} seatingPlan={seatingPlan} svgMarkup={svgMarkup}>
        <EventAbout ev={ev} performer={performer} genreHref={genreHref} locale={locale} />
      </TicketsAndSeatingPlan>
    </>
  );
}

/**
 * Shown instead of the ticket picker once the event is over: says so plainly,
 * links to the performer's page for their upcoming dates, and keeps the about
 * block (blurb, bio, other dates) so the page still leads somewhere useful.
 */
async function PastEventNotice({ ev, locale, genreHref }: { ev: NeopEvent; locale: string; genreHref: string }) {
  const t = await getTranslations({ locale, namespace: 'Event' });
  const performer = ev.performerId ? await fetchPerformerEvents(ev.performerId).catch(() => null) : null;
  const artistName = performer?.performer.name || ev.artist;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, padding: '18px 0 8px' }}>
      <div style={{ borderRadius: 22, background: 'var(--bg-2)', border: '1px solid var(--border)', padding: 22 }}>
        <h2 style={{ margin: 0, fontSize: 20 }}>{t('endedTitle')}</h2>
        <p style={{ margin: '8px 0 0', color: 'var(--dim)' }}>{t('endedBody')}</p>
        {ev.performerId && (
          <p style={{ margin: '12px 0 0' }}>
            <Link href={performerHref(ev.performerId, artistName)} className="focus-ring">
              {t('allArtistDates', { artist: artistName })}
            </Link>
          </p>
        )}
      </div>
      <EventAbout ev={ev} performer={performer} genreHref={genreHref} locale={locale} />
    </div>
  );
}

/** Roughly matches TicketsAndSeatingPlan's 400px + 1fr layout to minimize shift when it swaps in. */
function TicketsAndSeatingPlanSkeleton() {
  return (
    <div className="tickets-plan-grid has-plan">
      <div className="tickets-plan-tickets">
        <div style={{ borderRadius: 22, background: 'var(--bg-2)', border: '1px solid var(--border)', padding: 22 }}>
          <Skeleton style={{ height: 13, width: 110, marginBottom: 18 }} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ borderRadius: 16, border: '1px solid var(--border)', padding: '16px 18px' }}>
                <Skeleton style={{ height: 16, width: '55%', marginBottom: 10 }} />
                <Skeleton style={{ height: 12, width: '35%' }} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="tickets-plan-seatmap">
        <Skeleton style={{ height: 26, width: 170, marginBottom: 18 }} />
        <Skeleton style={{ height: 520, borderRadius: 18 }} />
      </div>
    </div>
  );
}

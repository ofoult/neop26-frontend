import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { fmtDateLong } from '@/lib/format';
import { eventHref, performerHref } from '@/lib/slug';
import type { ApiPerformerResponse, NeopEvent } from '@/lib/types';

/**
 * "About this event" block shown at the end of the ticket list, closed by
 * default so the page stays focused on booking. It is server-rendered inside
 * a native <details>, so its text and links are in the HTML Google crawls
 * even while collapsed: a short description, the performer's bio, and links
 * to the performer's other dates and to the event's category/genre page.
 *
 * Added back after the Oct 8 2026 redesign removed the blurb and the
 * genre/artist links from event pages, which left ~500k near-identical pages
 * (title + date + tickets only) and coincided with the Search Console drop.
 */
export async function EventAbout({
  ev,
  performer,
  genreHref,
  locale,
}: {
  ev: NeopEvent;
  performer: ApiPerformerResponse | null;
  genreHref: string;
  locale: string;
}) {
  const t = await getTranslations({ locale, namespace: 'Event' });
  const bio = performer?.performer.bio?.trim() ?? '';
  const bioShort = bio.length > 420 ? `${bio.slice(0, 420).replace(/\s+\S*$/, '')}…` : bio;
  const artistName = performer?.performer.name || ev.artist;
  const others = (performer?.events ?? []).filter((e) => e.id !== ev.id && e.event_date).slice(0, 5);

  return (
    <details className="event-about">
      <summary className="focus-ring">{t('aboutTitle')}</summary>
      <div className="event-about-body">
        <p>{ev.blurb}</p>
        {bioShort && <p>{bioShort}</p>}

        {others.length > 0 && (
          <>
            <h2>{t('otherDates', { artist: artistName })}</h2>
            <ul>
              {others.map((e) => (
                <li key={e.id}>
                  <Link href={eventHref({ id: e.id, title: e.name ?? '', artist: artistName, city: e.city ?? '' })}>
                    {[e.venue, e.city].filter(Boolean).join(', ') || e.name}
                  </Link>
                  <span>{fmtDateLong(e.event_date as string, locale)}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="event-about-links">
          {ev.performerId && <Link href={performerHref(ev.performerId, artistName)}>{t('allArtistDates', { artist: artistName })}</Link>}
          <Link href={genreHref}>{t('moreGenre', { genre: ev.genre })}</Link>
        </div>
      </div>
    </details>
  );
}

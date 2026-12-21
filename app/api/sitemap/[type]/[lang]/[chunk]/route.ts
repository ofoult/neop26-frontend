// One chunk of one resource type in one language, e.g. type=performer,
// lang=fr, chunk=3 → sitemap-performer-fr-3.xml (see middleware.ts's rewrite
// and lib/sitemap.ts's filename scheme). Each <url> is a single localized
// <loc> — no hreflang alternates (see lib/sitemap.ts's CHUNK_SIZE comment
// for why those were dropped).

import { API_BASE } from '@/lib/api';
import { routing } from '@/i18n/routing';
import { localePath } from '@/lib/hreflang';
import { eventHref, performerHref, venueHref } from '@/lib/slug';
import { SITE_URL } from '@/lib/site';
import {
  allSitemapChunks,
  CHUNK_SIZE,
  getSitemapCounts,
  onSitemapBackendError,
  SITEMAP_FETCH_INIT,
  SITEMAP_RESOURCE_TYPES,
  type SitemapResourceType,
} from '@/lib/sitemap';
import { renderUrlset, xmlResponse, type SitemapUrlEntry } from '@/lib/sitemapXml';

// Anything not pre-rendered by generateStaticParams below (a guessed chunk
// number, an unsupported type/lang) 404s instead of falling back to
// rendering on demand — keeps every visitor and crawler request served from
// the static cache, never dependent on the backend being awake.
export const dynamicParams = false;

// Rebuilt at most hourly (lib/sitemap.ts's SITEMAP_REVALIDATE_SECONDS; Next
// needs the literal here). Without it, each file kept its build-time content
// until the next deploy, whatever POST /api/revalidate-sitemap did.
export const revalidate = 3600;

// One spare chunk per type beyond today's count, so growth past a chunk
// boundary between deploys doesn't 404 the new file that the index lists.
const SPARE_CHUNKS = 1;

interface Params {
  type: string;
  lang: string;
  chunk: string;
}

interface SitemapEventRow {
  id: number;
  name: string | null;
  performer1: string | null;
  performer2: string | null;
  city: string | null;
  event_date: string | null;
  source_updated_at: string | null;
}

interface SitemapPerformerRow {
  id: number;
  name: string | null;
}

interface SitemapVenueRow {
  id: number;
  name: string | null;
}

export async function generateStaticParams(): Promise<Params[]> {
  const counts = await getSitemapCounts();
  return allSitemapChunks(counts, SPARE_CHUNKS).map((c) => ({ type: c.type, lang: c.lang, chunk: String(c.chunkOneBased) }));
}

function isResourceType(value: string): value is SitemapResourceType {
  return (SITEMAP_RESOURCE_TYPES as string[]).includes(value);
}

// Gigsberg's feed carries a few internal test listings (e.g. "Zuzu - only for
// test", Rome). They are not real events, so keep them out of the sitemap.
// Matched narrowly on purpose: a bare "test" would also catch cricket Test matches.
const TEST_LISTING = /only[\s-]*for[\s-]*test/i;

function isTestListing(e: SitemapEventRow): boolean {
  return [e.name, e.performer1, e.performer2].some((v) => v != null && TEST_LISTING.test(v));
}

/**
 * One page of rows from a backend /sitemap/* list. On failure (unreachable,
 * non-2xx, unreadable body) onSitemapBackendError throws at runtime, so Next
 * keeps the previous copy of this file; during `next build` it yields [].
 */
async function fetchSitemapItems<T>(resource: 'performers' | 'venues' | 'events', offset: number): Promise<T[]> {
  const path = `/sitemap/${resource}?offset=${offset}&limit=${CHUNK_SIZE}`;
  try {
    const res = await fetch(`${API_BASE}${path}`, SITEMAP_FETCH_INIT);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { items } = (await res.json()) as { items: T[] };
    if (!Array.isArray(items)) throw new Error('no items array');
    return items;
  } catch (err) {
    onSitemapBackendError(path, err);
    return [];
  }
}

// Performer and venue rows carry no modification date, so they get no
// <lastmod>: stamping each with the sitemap's build time told Google that all
// ~6k pages per language changed every day, which teaches it to ignore lastmod.
async function performerEntries(offset: number, lang: string): Promise<SitemapUrlEntry[]> {
  const items = await fetchSitemapItems<SitemapPerformerRow>('performers', offset);
  return items.map((p) => ({
    loc: `${SITE_URL}${localePath(performerHref(p.id, p.name), lang)}`,
    changefreq: 'daily',
    priority: 1,
  }));
}

async function venueEntries(offset: number, lang: string): Promise<SitemapUrlEntry[]> {
  const items = await fetchSitemapItems<SitemapVenueRow>('venues', offset);
  return items.map((v) => ({
    loc: `${SITE_URL}${localePath(venueHref(v.id, v.name), lang)}`,
    changefreq: 'daily',
    priority: 1,
  }));
}

async function eventEntries(offset: number, lang: string, buildLastmod: string): Promise<SitemapUrlEntry[]> {
  const items = await fetchSitemapItems<SitemapEventRow>('events', offset);
  return items.filter((e) => !isTestListing(e)).map((e) => {
    const artist = e.performer1 || e.name || 'event';
    const title = e.name || artist;
    const path = eventHref({ id: e.id, title, artist, city: e.city || '' });
    return {
      loc: `${SITE_URL}${localePath(path, lang)}`,
      lastmod: e.source_updated_at ? new Date(e.source_updated_at).toISOString() : buildLastmod,
      changefreq: 'daily',
      priority: 1,
    };
  });
}

export async function GET(_request: Request, { params }: { params: Params }) {
  const { type, lang, chunk } = params;
  const chunkOneBased = Number(chunk);
  if (!isResourceType(type) || !(routing.locales as readonly string[]).includes(lang) || !Number.isInteger(chunkOneBased) || chunkOneBased < 1) {
    return new Response('Not found', { status: 404 });
  }

  const offset = (chunkOneBased - 1) * CHUNK_SIZE;
  const lastmod = new Date().toISOString();
  const entries =
    type === 'performer'
      ? await performerEntries(offset, lang)
      : type === 'venue'
        ? await venueEntries(offset, lang)
        : await eventEntries(offset, lang, lastmod);

  return xmlResponse(renderUrlset(entries));
}

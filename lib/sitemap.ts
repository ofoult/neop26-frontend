// Shared building blocks for the whole sitemap architecture: resource
// counts, chunk sizing, and the public filename scheme
// (sitemap-{type}-{lang}-{chunk}.xml). Used by app/api/sitemap/index/route.ts
// (lists every child file), app/api/sitemap/[type]/[lang]/[chunk]/route.ts
// (generates one), middleware.ts (parses an incoming request's filename back
// into type/lang/chunk to rewrite it to the right route), and
// app/api/revalidate-sitemap/route.ts (enumerates every file to warm after
// invalidation). Keeping it all in one module is what stops those pieces
// from independently recomputing the same thing and drifting apart.

import { API_BASE } from '@/lib/api';
import { routing } from '@/i18n/routing';
import { INDEXED_LOCALES } from '@/lib/indexedLocales';

export const SITEMAP_TAG = 'sitemap';

// How often (seconds) the sitemap files and the backend data behind them may
// be rebuilt. Route handlers that serve a sitemap file export
// `revalidate = 3600` (Next needs a literal there, so it can't reference this
// constant). Time-based, because Next 14 never applies revalidateTag() to a
// cached route-handler response (only to fetch and page entries) — the files
// stayed frozen at their build-time content until the next deploy. A file is
// rebuilt in the background on the first request after it expires; the
// backend fetches below use the same window, and Next refetches a stale one
// in the foreground during that rebuild, so the new file holds fresh data.
// POST /api/revalidate-sitemap still drops the cached fetches right away.
export const SITEMAP_REVALIDATE_SECONDS = 3600;

/** `fetch` options for every backend call behind a sitemap file. */
export const SITEMAP_FETCH_INIT = { next: { revalidate: SITEMAP_REVALIDATE_SECONDS, tags: [SITEMAP_TAG] } };

/**
 * Called when a backend call behind a sitemap file fails. At runtime it
 * throws: Next then keeps serving the previous copy of the file and retries
 * shortly after, instead of caching (and handing Google) an empty sitemap.
 * During `next build` it lets the caller degrade to an empty list instead, so
 * a backend outage can't fail the image build; the empty file is replaced at
 * its first hourly rebuild.
 */
export function onSitemapBackendError(what: string, cause?: unknown): void {
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  throw new Error(`Sitemap: backend call failed (${what})`, { cause });
}

export type SitemapResourceType = 'performer' | 'event' | 'venue';
export const SITEMAP_RESOURCE_TYPES: SitemapResourceType[] = ['performer', 'event', 'venue'];

export interface SitemapCounts {
  events: number;
  performers: number;
  venues: number;
}

/** Coerces a possibly-missing/non-numeric count (e.g. a field a not-yet-deployed
 * backend doesn't return yet) to a safe integer, so it can never poison the
 * chunk-count math downstream with NaN. */
export function safeCount(n: unknown): number {
  return Number.isFinite(n) ? (n as number) : 0;
}

// Never throws: the sitemap index, the warm-up route and generateStaticParams
// all need an answer, so an unreachable backend degrades to an empty catalogue.
export async function getSitemapCounts(): Promise<SitemapCounts> {
  try {
    const res = await fetch(`${API_BASE}/sitemap/counts`, SITEMAP_FETCH_INIT);
    if (!res.ok) return { events: 0, performers: 0, venues: 0 };
    const raw = (await res.json()) as Partial<SitemapCounts>;
    return { events: safeCount(raw.events), performers: safeCount(raw.performers), venues: safeCount(raw.venues) };
  } catch {
    // Backend unreachable (e.g. a sleeping free-tier instance during a
    // build) — degrade to an empty catalogue rather than failing the whole
    // build/request; every resource type still gets its one (empty) chunk
    // per language so the id space stays stable.
    return { events: 0, performers: 0, venues: 0 };
  }
}

export function countFor(counts: SitemapCounts, type: SitemapResourceType): number {
  if (type === 'performer') return counts.performers;
  if (type === 'venue') return counts.venues;
  return counts.events;
}

// Each <url> entry is now just a <loc> (+ <lastmod> for events) — hreflang
// alternates were dropped from the sitemap entirely (every page already sets
// its own hreflang tags independently in its own <head> via
// lib/hreflang.ts's hreflangAlternates, used from every locale page's
// generateMetadata — Google treats sitemap-hreflang and HTML-head-hreflang as
// equivalent, redundant signals, so nothing is lost). That makes entries tiny
// compared to the old alternates-laden design, so files can hold far more
// before hitting any size cap. 45,000 stays just under the sitemap
// protocol's own 50,000 URL/file limit (sitemaps.org) with margin, and even
// at a generous ~200 bytes/entry that's only ~9MB/file — nowhere near
// Vercel's 19.07MB prerendered-response cap.
export const CHUNK_SIZE = 45_000;

/** At least 1, so every (type, lang) pair always has a chunk 1 even when empty. */
export function chunkCount(total: number): number {
  return Math.max(1, Math.ceil(total / CHUNK_SIZE));
}

export interface SitemapChunkRef {
  type: SitemapResourceType;
  lang: string;
  chunkOneBased: number;
}

/**
 * Every (type, lang, chunk) tuple that needs its own sitemap file, given resource counts.
 * `spareChunks` adds that many extra (empty for now) chunk numbers per type: the chunk
 * route pre-renders them at build time so a catalogue that grows past a chunk boundary
 * between two deploys already has its next file (the index lists only the real ones).
 */
export function allSitemapChunks(counts: SitemapCounts, spareChunks = 0): SitemapChunkRef[] {
  const out: SitemapChunkRef[] = [];
  for (const type of SITEMAP_RESOURCE_TYPES) {
    const chunks = chunkCount(countFor(counts, type)) + spareChunks;
    // Noindex locales (lib/indexedLocales.ts) get no sitemap files at all.
    for (const lang of INDEXED_LOCALES) {
      for (let chunkOneBased = 1; chunkOneBased <= chunks; chunkOneBased++) {
        out.push({ type, lang, chunkOneBased });
      }
    }
  }
  return out;
}

export function sitemapFilename(type: SitemapResourceType, lang: string, chunkOneBased: number): string {
  return `sitemap-${type}-${lang}-${chunkOneBased}.xml`;
}

const FILENAME_RE = /^sitemap-(performer|event|venue)-([a-z]{2})-(\d+)\.xml$/;

/** Parses a request path (no leading slash) back into (type, lang, chunk), or null if it doesn't match. */
export function parseSitemapFilename(pathWithoutLeadingSlash: string): SitemapChunkRef | null {
  const match = pathWithoutLeadingSlash.match(FILENAME_RE);
  if (!match) return null;
  const [, type, lang, chunk] = match;
  if (!(routing.locales as readonly string[]).includes(lang)) return null;
  return { type: type as SitemapResourceType, lang, chunkOneBased: Number(chunk) };
}

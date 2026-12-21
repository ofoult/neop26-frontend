import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { SITE_URL } from '@/lib/site';
import { allSitemapChunks, getSitemapCounts, sitemapFilename, SITEMAP_TAG } from '@/lib/sitemap';

/**
 * On-demand trigger for the sitemap routes (see app/api/sitemap/,
 * app/robots.ts). Called by the backend's daily sync and availability jobs
 * (backend/src/sync/revalidate.ts) once new data has landed in Postgres.
 *
 * `revalidateTag` drops the cached *backend fetches* behind the sitemap. It
 * does not touch the cached sitemap files themselves: Next 14 never checks
 * tags on a cached route-handler response, so those are rebuilt on their own
 * hourly timer instead (`revalidate = 3600` in each route, see
 * lib/sitemap.ts's SITEMAP_REVALIDATE_SECONDS) and pick up the fresh data at
 * their next rebuild. The self-fetch below still requests every file — it
 * starts that rebuild for any file whose hour is already up, and fills in
 * files that aren't cached yet — via the same lib/sitemap.ts filename list.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret || request.headers.get('x-revalidate-secret') !== secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  revalidateTag(SITEMAP_TAG);

  let warmed = 0;
  try {
    const counts = await getSitemapCounts();
    const chunkUrls = allSitemapChunks(counts).map(
      (c) => `${SITE_URL}/${sitemapFilename(c.type, c.lang, c.chunkOneBased)}`,
    );
    const urls = [`${SITE_URL}/robots.txt`, `${SITE_URL}/sitemap.xml`, `${SITE_URL}/sitemap-static.xml`, ...chunkUrls];
    await Promise.all(urls.map((url) => fetch(url, { cache: 'no-store' })));
    warmed = urls.length;
  } catch {
    // Best-effort: if warm-up fails, the tag is still invalidated, so the
    // routes just fall back to regenerating lazily on the next request.
  }

  return NextResponse.json({ revalidated: true, warmed, now: Date.now() });
}

import "server-only";
import { fetchPublicPageHtml } from "./page-fetch";
import { htmlToText } from "./html-text";

// ── Same-origin site crawl ───────────────────────────────────────────────────

export interface CrawlResult {
  /** Title of the start page (falls back to later pages if the start page has none). */
  title: string;
  /** All crawled page texts joined with "--- PAGE: <url>" separators. */
  text: string;
  /** URLs whose text made it into the output, in crawl order. */
  pages: string[];
  /** Pages skipped (fetch failure or empty extractable text). */
  failed: number;
}

const CRAWL_DEFAULT_MAX_PAGES = 8;
const CRAWL_PAGE_CHARS = 20_000;
const CRAWL_TOTAL_CHARS = 60_000;
const CRAWL_CONCURRENCY = 2;

const SKIP_LINK_RE = /^(?:mailto:|tel:|sms:|javascript:|data:|blob:)/i;
// Binary/asset targets the text fetcher would reject anyway — skip them up
// front so they don't burn attempts and inflate the failed count.
const NON_HTML_EXT_RE =
  /\.(?:jpg|jpeg|png|gif|webp|avif|svg|ico|bmp|tiff?|pdf|zip|gz|tgz|rar|7z|mp[34]|m4a|wav|ogg|webm|mov|avi|mkv|css|js|mjs|json|xml|rss|atom|woff2?|ttf|otf|eot|docx?|xlsx?|pptx?|dmg|exe|apk)$/i;

const A_TAG_RE = /<a\b([^>]*)>/gi;
const HREF_ATTR_RE = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;

/**
 * Absolute <a href> targets on the page that stay inside `allowedOrigin`.
 * Resolved against the page's own (final) URL; fragments, non-HTTP schemes and
 * asset extensions are dropped.
 */
function extractSameOriginLinks(html: string, baseUrl: URL, allowedOrigin: string): string[] {
  const found: string[] = [];
  for (const tag of html.matchAll(A_TAG_RE)) {
    const href = (tag[1] ?? "").match(HREF_ATTR_RE);
    if (!href) continue;
    const raw = (href[1] ?? href[2] ?? href[3] ?? "").trim();
    if (!raw || raw.startsWith("#") || SKIP_LINK_RE.test(raw)) continue;
    let link: URL;
    try {
      link = new URL(raw, baseUrl);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(link.protocol)) continue;
    if (link.origin !== allowedOrigin) continue;
    if (NON_HTML_EXT_RE.test(link.pathname)) continue;
    found.push(link.toString());
  }
  return found;
}

/** Dedupe key: origin + path (trailing slash stripped) + sorted query. Fragments dropped. */
function normalizeCrawlUrl(u: URL): string {
  let path = u.pathname;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  const query = [...u.searchParams.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("&");
  return `${u.origin}${path}${query ? `?${query}` : ""}`;
}

/**
 * Breadth-first same-origin crawl for website ingestion. Fetches the start
 * page, follows same-origin <a> links (deduped by normalized URL) up to
 * `maxPages` pages (start included) with at most 2 fetches in flight. Each
 * page contributes ≤ 20k chars, the combined text is capped at
 * `maxTotalChars`. Failed pages are skipped and counted in `failed`.
 *
 * `fetchPage` injects a page transport (tests / custom caching): when given it
 * replaces the network fetch, but only pages whose transport returns raw HTML
 * (i.e. the built-in fetcher) can seed link discovery.
 */
export async function crawlSite(
  startUrl: string,
  opts: {
    maxPages?: number;
    maxTotalChars?: number;
    fetchPage?: (u: string) => Promise<{ title: string; text: string } | null>;
  } = {},
): Promise<CrawlResult> {
  const maxPages = Math.max(1, Math.min(opts.maxPages ?? CRAWL_DEFAULT_MAX_PAGES, CRAWL_DEFAULT_MAX_PAGES));
  const maxTotalChars = opts.maxTotalChars ?? CRAWL_TOTAL_CHARS;
  const injected = opts.fetchPage;

  let start: URL;
  try {
    start = new URL(startUrl);
  } catch {
    throw new Error("INVALID_URL");
  }
  if (!/^https?:$/.test(start.protocol)) throw new Error("INVALID_URL");

  const loadPage = async (
    url: string,
    isStart: boolean,
  ): Promise<{ title: string; text: string; html?: string; finalUrl?: string } | null> => {
    try {
      if (injected) {
        const page = await injected(url);
        if (!page && isStart) throw new Error("FETCH_FAILED");
        return page;
      }
      const page = await fetchPublicPageHtml(url);
      return { title: page.title, text: htmlToText(page.html), html: page.html, finalUrl: page.finalUrl };
    } catch (e) {
      // The start page failing IS the request failing — surface the real error
      // code (BLOCKED_HOST, FETCH_TIMEOUT, …) so the API maps it to copy.
      // Later pages fail silently and are counted in `failed`.
      if (isStart) throw e;
      return null;
    }
  };

  // Start page first — its FINAL url (after redirects) anchors the same-origin
  // gate and is the base for its relative links.
  const startPage = await loadPage(start.toString(), true);
  if (!startPage) throw new Error("FETCH_FAILED");
  const startBase = new URL(startPage.finalUrl ?? start.toString());
  const startOrigin = startBase.origin;

  const queued = new Set<string>([normalizeCrawlUrl(startBase)]);
  // The start page is admitted below — the queue only holds discovered links.
  const queue: string[] = [];

  const pages: string[] = [];
  const texts: string[] = [];
  let title = startPage.title;
  let failed = 0;
  let totalChars = 0;
  let attempted = 1; // the start page

  const discover = (html: string, pageUrl: string): void => {
    if (attempted >= maxPages || totalChars >= maxTotalChars) return;
    for (const href of extractSameOriginLinks(html, new URL(pageUrl), startOrigin)) {
      let link: URL;
      try {
        link = new URL(href);
      } catch {
        continue;
      }
      const key = normalizeCrawlUrl(link);
      if (!queued.has(key)) {
        queued.add(key);
        queue.push(link.toString());
      }
    }
  };

  // Store one fetched page: cap its text, respect the global budget, count
  // empties as failures. Fully synchronous — safe between worker awaits.
  const admit = (page: { title: string; text: string }, url: string, html?: string, finalUrl?: string): void => {
    const clean = page.text.slice(0, CRAWL_PAGE_CHARS);
    if (!clean.trim()) {
      failed += 1; // fetched, but nothing indexable came out of it
    } else {
      const kept = clean.slice(0, Math.max(0, maxTotalChars - totalChars));
      pages.push(url);
      texts.push(kept);
      totalChars += kept.length;
      if (!title) title = page.title;
    }
    if (html && finalUrl) discover(html, finalUrl);
  };

  admit(startPage, startBase.toString(), startPage.html, startPage.finalUrl);

  // Two workers share the queue; the attempted/totalChars gates are checked
  // and bumped synchronously before any await, so the pool can't overshoot.
  const worker = async (): Promise<void> => {
    for (;;) {
      if (attempted >= maxPages || totalChars >= maxTotalChars) return;
      const url = queue.shift();
      if (url === undefined) return;
      attempted += 1;
      const page = await loadPage(url, false);
      if (!page) {
        failed += 1;
        continue;
      }
      admit(page, url, page.html, page.finalUrl);
    }
  };
  await Promise.all(Array.from({ length: CRAWL_CONCURRENCY }, () => worker()));

  return {
    title,
    text: texts.map((t, i) => (i === 0 ? t : `\n\n--- PAGE: ${pages[i]} ---\n\n${t}`)).join(""),
    pages,
    failed,
  };
}

import "server-only";
import { db } from "@/lib/db";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { chunkText, buildEmbedding, hashContent, tokenize, EMBEDDING_MODEL, invalidateRagCache } from "./rag";
import { HttpError } from "./http";
import { API_ERROR_CODES } from "@/lib/types";

export interface IngestResult {
  charCount: number;
  chunkCount: number;
  language: "ar" | "en" | "mixed";
}

function detectLang(text: string): "ar" | "en" | "mixed" {
  const ar = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const en = (text.match(/[A-Za-z]/g) ?? []).length;
  if (ar > 20 && en > 50) return "mixed";
  return ar > en ? "ar" : "en";
}

/** Synchronous ingestion pipeline: extract → chunk → embed → index (sandbox scale). */
export async function ingestSource(sourceId: string, rawText: string, meta: { sizeBytes?: number } = {}): Promise<IngestResult> {
  const source = await db.knowledgeSource.findUnique({ where: { id: sourceId } });
  if (!source) throw new Error("source not found");
  await db.knowledgeSource.update({ where: { id: sourceId }, data: { status: "PROCESSING" } });

  try {
    const text = rawText.replace(/\u0000/g, "").trim();
    if (!text || text.length < 10) throw new Error("NO_TEXT");
    if (text.length > 400_000) throw new Error("TOO_LARGE");

    const pieces = chunkText(text);
    if (pieces.length === 0) throw new Error("NO_TEXT");

    // Build every chunk payload BEFORE touching the existing index — a failure
    // here (embedding, hashing, allocation) must leave the previous READY
    // chunks intact: TEXT/FAQ sources store no raw text, so reprocess could
    // never recover them after a half-failed re-ingest.
    const rows = pieces.map((content, idx) => {
      const { vector, terms } = buildEmbedding(content);
      return {
        sourceId,
        orgId: source.orgId,
        agentId: source.agentId,
        idx,
        content,
        embedding: JSON.stringify(vector),
        embeddingModel: EMBEDDING_MODEL,
        terms,
        hash: hashContent(content),
      };
    });

    // Idempotent re-processing: swap the old index for the new one atomically.
    await db.$transaction([
      db.knowledgeChunk.deleteMany({ where: { sourceId } }),
      db.knowledgeChunk.createMany({ data: rows }),
    ]);

    const language = detectLang(text);
    await db.knowledgeSource.update({
      where: { id: sourceId },
      data: {
        status: "READY",
        error: null,
        charCount: text.length,
        sizeBytes: meta.sizeBytes ?? Buffer.byteLength(text),
        language,
        lastProcessedAt: new Date(),
      },
    });
    invalidateRagCache(source.orgId); // PERF-1: chunk rows were swapped
    return { charCount: text.length, chunkCount: pieces.length, language };
  } catch (e) {
    const code = e instanceof Error ? e.message : "UNKNOWN";
    const messages: Record<string, string> = {
      NO_TEXT: "لم نتمكن من استخراج نص قابل للقراءة من هذا المصدر. جرّب ملفًا نصيًا أو الصق المحتوى يدويًا.",
      TOO_LARGE: "حجم المحتوى يتجاوز الحد المسموح (400 ألف حرف). قسّم الملف أو أزل الأجزاء غير المهمة.",
    };
    await db.knowledgeSource.update({
      where: { id: sourceId },
      data: { status: "FAILED", error: messages[code] ?? "فشل المعالجة — أعد المحاولة أو أضف المصدر بصيغة أخرى." },
    });
    throw e;
  }
}

/**
 * Re-embed one source's chunks from their stored content — no raw text needed
 * (TEXT/FAQ sources never store it). Used by reindexOrgStale when the
 * retrieval engine version changed; chunk boundaries are preserved, only the
 * vector payload is rebuilt.
 *
 * DB-3 (audit): the per-chunk `for…await update` loop was O(N) round-trips AND
 * non-atomic — a mid-loop failure left the source half-migrated (some chunks
 * on the new engine version, some on the old) while retrieve() filters by
 * embeddingModel, silently serving a partial index. Same atomic swap as
 * ingestSource: build every row up front (preserving idx order, content,
 * stored hash — only embedding/terms/embeddingModel are recomputed), then
 * transactional deleteMany + createMany. Chunk ids change, which is safe:
 * nothing references chunk ids durably (citations carry sourceId+idx).
 */
export async function reindexSourceEmbeddings(sourceId: string): Promise<number> {
  const chunks = await db.knowledgeChunk.findMany({
    where: { sourceId },
    select: { idx: true, content: true, hash: true, orgId: true, agentId: true },
    orderBy: { idx: "asc" },
  });
  if (chunks.length === 0) return 0;

  const rows = chunks.map((c) => {
    const { vector, terms } = buildEmbedding(c.content);
    return {
      sourceId,
      orgId: c.orgId,
      agentId: c.agentId,
      idx: c.idx,
      content: c.content,
      embedding: JSON.stringify(vector),
      embeddingModel: EMBEDDING_MODEL,
      terms,
      hash: c.hash,
    };
  });

  await db.$transaction([
    db.knowledgeChunk.deleteMany({ where: { sourceId } }),
    db.knowledgeChunk.createMany({ data: rows }),
  ]);
  invalidateRagCache(chunks[0].orgId); // PERF-1: chunk rows were swapped
  return chunks.length;
}

/**
 * Re-embed every source in an org whose chunks carry an outdated
 * embeddingModel stamp. Called by POST /api/knowledge/reindex after a
 * retrieval-engine upgrade (EMBEDDING_MODEL bump in rag.ts).
 */
export async function reindexOrgStale(orgId: string): Promise<{ sources: number; chunks: number }> {
  const stale = await db.knowledgeChunk.groupBy({
    by: ["sourceId"],
    where: { orgId, embeddingModel: { not: EMBEDDING_MODEL } },
  });
  let chunks = 0;
  for (const s of stale) {
    chunks += await reindexSourceEmbeddings(s.sourceId);
  }
  return { sources: stale.length, chunks };
}

/** HTML → readable text with tag stripping. */
export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article|br)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#\d+;/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const BLOCKED_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^0\./,
  /^\[?::1\]?$/,
  /\.local$/i,
  /^metadata\./i,
];

/** IPv4/IPv6 private, link-local, loopback, CGNAT and reserved ranges (incl. IPv4-mapped IPv6). */
function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    // IPv4-mapped (::ffff:0:0/96) and IPv4-compatible (::/96) literals embed an
    // IPv4 address in the low 32 bits. WHATWG URL canonicalization emits the
    // hex-compressed form (`::ffff:a00:1` for `::ffff:10.0.0.1`), while raw
    // input may use the dotted-quad style — normalize BOTH to dotted-quad and
    // recurse into the IPv4 branch (ISSUE-039: the dotted-only regex let the
    // hex-canonical form bypass the blocklist).
    const mapped = lower.match(/^::(?:ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mapped) return isPrivateIp(mapped[1]);
    const mappedHex = lower.match(/^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mappedHex) {
      const hi = parseInt(mappedHex[1], 16);
      const lo = parseInt(mappedHex[2], 16);
      return isPrivateIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
    }
    if (/^f[cd][0-9a-f]{2}:/.test(lower)) return true; // fc00::/7 unique-local
    if (/^fe[89ab][0-9a-f]{2}:/.test(lower)) return true; // fe80::/10 link-local
    return false;
  }
  if (isIP(ip) !== 4) return true; // unknown family → fail closed
  const [a, b] = ip.split(".").map(Number);
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true; // loopback/private/reserved
  if (a === 169 && b === 254) return true; // link-local (cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

/**
 * Synchronous SSRF guard for USER-REGISTERED webhook endpoint URLs (create +
 * update). Webhook URLs are stored and later dereferenced by the SERVER
 * (emitWebhooks/testWebhook), so a registered `http://169.254.169.254/…` or
 * `http://localhost:8080/admin` would let any ADMIN-privileged user pivot into
 * the internal network from the delivery path.
 *
 * Unlike `fetchPublicPage` (which re-validates every resolved hop at fetch
 * time), this is a hostname-RANGE check only: it rejects non-HTTP(S) schemes,
 * localhost/`.local`/`metadata.*` hostnames and private/loopback/link-local/
 * CGNAT/metadata IP literals (incl. IPv4-mapped IPv6). Full DNS resolution at
 * registration is deliberately optional (DNS is mutable — the durable defense
 * stays the per-hop fetch check); this baseline is the required synchronous
 * gate both webhook routes call before persisting a URL.
 */
export function assertSafeWebhookUrl(rawUrl: string): void {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new HttpError(API_ERROR_CODES.VALIDATION, "عنوان الويب هوك غير صالح", 400);
  }
  if (!/^https?:$/.test(u.protocol)) {
    throw new HttpError(API_ERROR_CODES.VALIDATION, "روابط الويب هوك يجب أن تستخدم HTTP أو HTTPS فقط", 400);
  }
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    BLOCKED_HOST_PATTERNS.some((p) => p.test(host)) ||
    (isIP(host) === 4 || isIP(host) === 6 ? isPrivateIp(host) : false)
  ) {
    throw new HttpError(
      API_ERROR_CODES.VALIDATION,
      "روابط الويب هوك يجب أن تشير إلى نطاق عام — العناوين الداخلية أو المحلية غير مسموحة",
      400,
    );
  }
}

/**
 * Validate a hop BEFORE fetching it: WHATWG URL normalization already turns
 * shorthand/decimal/octal IPv4 literals into dotted quads, so an isIP check
 * catches every literal form; hostnames are resolved and every resolved
 * address must be public.
 */
async function assertPublicHop(u: URL): Promise<void> {
  if (BLOCKED_HOST_PATTERNS.some((p) => p.test(u.hostname))) throw new Error("BLOCKED_HOST");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) {
    if (isPrivateIp(host)) throw new Error("BLOCKED_HOST");
    return;
  }
  let addrs;
  try {
    addrs = await lookup(host, { all: true });
  } catch {
    throw new Error("DNS_FAILED");
  }
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) throw new Error("BLOCKED_HOST");
}

/**
 * Audit r2 (SEC-1): shared SSRF-guarded outbound fetch for ALL server-side
 * dereferences of stored/configurable URLs — webhook deliver/test and agent
 * custom actions, in addition to the knowledge crawler below. Registration
 * (`assertSafeWebhookUrl`) is a hostname-RANGE gate only; DNS is mutable, so
 * the durable defense is here: every hop is resolved and checked, and
 * redirects are followed manually so a public host cannot 302 into
 * 169.254.169.254 / 127.0.0.1 / internal names mid-delivery.
 *
 * Returns the final non-redirect Response (or the redirect response when no
 * location header is present). Throws on blocked/DNS-invalid hops — callers
 * treat any throw as a transport failure (status 0), which drives the
 * existing failCount/auto-quarantine bookkeeping unchanged.
 */
export async function guardedPublicFetch(
  rawUrl: string,
  init: { method: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal; maxHops?: number },
): Promise<Response> {
  let first: URL;
  try {
    first = new URL(rawUrl);
  } catch {
    throw new Error("INVALID_URL");
  }
  if (!/^https?:$/.test(first.protocol)) throw new Error("INVALID_URL");
  const maxHops = init.maxHops ?? 4;
  let current = first.toString();
  let hopOrigin = first.origin;
  for (let hop = 0; ; hop++) {
    const u = new URL(current);
    if (!/^https?:$/.test(u.protocol)) throw new Error("INVALID_URL");
    await assertPublicHop(u);
    if (hop >= maxHops) throw new Error("TOO_MANY_REDIRECTS");
    // R3 (SEC-1): a CROSS-ORIGIN redirect hop must not re-send the caller's
    // sensitive headers (webhook HMAC signature, custom-action Authorization)
    // to the new origin — unlike a browser, this manual loop re-attaches
    // init.headers verbatim on every hop. Re-send only what the body needs
    // the destination to parse. Same-origin hops keep the caller's headers.
    const headers =
      u.origin === hopOrigin
        ? init.headers
        : init.body != null && init.headers
          ? Object.fromEntries(Object.entries(init.headers).filter(([k]) => k.toLowerCase() === "content-type"))
          : undefined;
    hopOrigin = u.origin;
    const res = await fetch(current, {
      method: init.method,
      headers,
      body: init.body,
      signal: init.signal,
      redirect: "manual",
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return res;
      current = new URL(loc, current).toString();
      continue;
    }
    return res;
  }
}

interface PublicPageHtml {
  /** URL after following redirects — the correct base for resolving relative links. */
  finalUrl: string;
  title: string;
  html: string;
}

/** SSRF-guarded fetch of a public page's raw HTML (shared by fetchPublicPage + crawlSite). */
async function fetchPublicPageHtml(rawUrl: string): Promise<PublicPageHtml> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("INVALID_URL");
  }
  if (!/^https?:$/.test(url.protocol)) throw new Error("INVALID_URL");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    // redirect: "manual" — every hop is re-validated, otherwise a public page
    // could 302 into 169.254.169.254 / 127.0.0.1 / internal hostnames.
    const MAX_HOPS = 4;
    let current = url.toString();
    for (let hop = 0; ; hop++) {
      const u = new URL(current);
      if (!/^https?:$/.test(u.protocol)) throw new Error("INVALID_URL");
      await assertPublicHop(u);
      if (hop >= MAX_HOPS) throw new Error("TOO_MANY_REDIRECTS");

      const res = await fetch(current, {
        signal: controller.signal,
        redirect: "manual",
        headers: { "user-agent": "WasilAI-KnowledgeBot/1.0 (+https://wasil.ai)", accept: "text/html,*/*" },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) throw new Error(`FETCH_${res.status}`);
        current = new URL(loc, current).toString();
        continue;
      }
      if (!res.ok) throw new Error(`FETCH_${res.status}`);
      const ct = res.headers.get("content-type") ?? "";
      if (!/text\/html|text\/plain|application\/xhtml/.test(ct)) throw new Error("UNSUPPORTED_CONTENT");
      // Stream the body with a hard byte cap — buffering the whole response
      // first (arrayBuffer) lets a huge origin OOM the server before the size
      // check ever runs.
      const MAX_BYTES = 2_000_000;
      const declared = Number(res.headers.get("content-length") ?? "0");
      if (declared > MAX_BYTES) throw new Error("TOO_LARGE");
      if (!res.body) throw new Error("FETCH_FAILED");
      const reader = res.body.getReader();
      const parts: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_BYTES) {
          await reader.cancel().catch(() => {});
          throw new Error("TOO_LARGE");
        }
        parts.push(value);
      }
      const bodyBytes = new Uint8Array(total);
      let off = 0;
      for (const p of parts) {
        bodyBytes.set(p, off);
        off += p.byteLength;
      }
      const html = new TextDecoder("utf-8").decode(bodyBytes);
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? titleMatch[1].trim().slice(0, 200) : u.hostname;
      return { finalUrl: current, title, html };
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : "FETCH_FAILED";
    if (msg === "ABORT_ERR" || msg.includes("abort")) throw new Error("FETCH_TIMEOUT");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** SSRF-guarded public page fetch for website ingestion. */
export async function fetchPublicPage(rawUrl: string): Promise<{ title: string; text: string }> {
  const page = await fetchPublicPageHtml(rawUrl);
  return { title: page.title, text: htmlToText(page.html) };
}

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

export function termsPreview(text: string, max = 12): string[] {
  return [...new Set(tokenize(text))].slice(0, max);
}

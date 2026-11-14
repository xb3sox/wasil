import "server-only";
import { assertPublicHop } from "./fetch-guard";
import { htmlToText } from "./html-text";

interface PublicPageHtml {
  /** URL after following redirects — the correct base for resolving relative links. */
  finalUrl: string;
  title: string;
  html: string;
}

/** SSRF-guarded fetch of a public page's raw HTML (shared by fetchPublicPage + crawlSite). */
export async function fetchPublicPageHtml(rawUrl: string): Promise<PublicPageHtml> {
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

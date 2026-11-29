/**
 * Pure helpers for the three-step "new agent" flow (start, preview, go live).
 * The step and the created agent live in the URL so the flow is deep-linkable,
 * survives back/forward and resumes after a refresh.
 */

export const AGENT_LANGUAGES = ["ar", "en"] as const;
export type AgentLanguage = (typeof AGENT_LANGUAGES)[number];

export const FLOW_STEPS = ["start", "preview", "live"] as const;
export type FlowStep = (typeof FLOW_STEPS)[number];

/** After this long the "reading your site" state says it is taking a while. */
export const CRAWL_SLOW_AFTER_MS = 45_000;

const MAX_URL_LENGTH = 2048;
const HOSTNAME_PATTERN =
  /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]{2,}$/;

export type WebsiteUrlCheck =
  | { ok: true; url: string; hostname: string }
  | { ok: false; reason: "empty" | "invalid" };

/**
 * Accepts what people paste ("example.sa", "www.example.sa/about",
 * "https://example.sa") and returns a canonical https/http URL. A missing
 * scheme defaults to https. Hosts the crawler can never read (no dot, IP
 * literals, credentials, other schemes) are rejected here; the server still
 * applies its own SSRF guard.
 */
export function normalizeWebsiteUrl(raw: string): WebsiteUrlCheck {
  const value = raw.trim();
  if (!value) return { ok: false, reason: "empty" };
  if (value.length > MAX_URL_LENGTH || /\s/.test(value)) {
    return { ok: false, reason: "invalid" };
  }

  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(value);
  if (hasScheme && !/^https?:\/\//i.test(value)) {
    return { ok: false, reason: "invalid" };
  }

  let parsed: URL;
  try {
    parsed = new URL(hasScheme ? value : `https://${value}`);
  } catch {
    return { ok: false, reason: "invalid" };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: "invalid" };
  }
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!HOSTNAME_PATTERN.test(hostname) || /^[\d.]+$/.test(hostname)) {
    return { ok: false, reason: "invalid" };
  }

  parsed.hash = "";
  parsed.hostname = hostname;
  return { ok: true, url: parsed.toString(), hostname };
}

/** "www.example.sa" -> "example.sa": the agent's first name until the site title arrives. */
export function nameFromHostname(hostname: string): string {
  return hostname.replace(/^www\./, "").slice(0, 100);
}

/**
 * "Acme Dental | Riyadh clinic" -> "Acme Dental". Returns null when nothing
 * usable is left, so the hostname name is kept.
 */
export function cleanSiteTitle(
  title: string | null | undefined,
): string | null {
  if (!title) return null;
  const first = title
    .split(/\s+[|\-–—·:]\s+/)[0]
    ?.replace(/\s+/g, " ")
    .trim();
  if (!first || first.length < 2) return null;
  return first.slice(0, 100);
}

export function isAgentLanguage(value: unknown): value is AgentLanguage {
  return value === "ar" || value === "en";
}

export interface FlowParams {
  step: FlowStep;
  agentId: string | null;
  language: AgentLanguage;
  /** The website the agent was created from, when there is one. */
  site: string | null;
}

/**
 * Reads the flow from the query string. Unknown steps fall back to "start",
 * and the later steps need an agent, so a hand-edited URL never shows a
 * preview with nothing behind it.
 */
export function parseFlowParams(
  params: Pick<URLSearchParams, "get">,
  fallbackLanguage: AgentLanguage,
): FlowParams {
  const rawStep = params.get("step");
  const agentId = params.get("agent")?.trim() || null;
  const rawLanguage = params.get("lang");
  const rawSite = params.get("site");
  const site = rawSite ? normalizeWebsiteUrl(rawSite) : null;

  const step: FlowStep =
    FLOW_STEPS.find((candidate) => candidate === rawStep) ?? "start";

  return {
    step: agentId ? step : "start",
    agentId,
    language: isAgentLanguage(rawLanguage) ? rawLanguage : fallbackLanguage,
    site: site?.ok ? site.url : null,
  };
}

export function buildFlowSearch(params: FlowParams): string {
  const search = new URLSearchParams();
  search.set("step", params.step);
  if (params.agentId) search.set("agent", params.agentId);
  search.set("lang", params.language);
  if (params.site) search.set("site", params.site);
  return `?${search.toString()}`;
}

export type CrawlState =
  | { status: "idle" }
  | { status: "queued"; url: string }
  /** `restored`: rebuilt from the stored source after a refresh, not a live request. */
  | { status: "reading"; url: string; slow: boolean; restored?: boolean }
  | { status: "done"; url: string; pagesCount: number; skippedCount: number }
  | { status: "failed"; url: string; reason: string }
  /** After a refresh: the request was lost and no source exists yet. */
  | { status: "unknown"; url: string };

export interface StoredWebsiteSource {
  status: string;
  pagesCount: number | null;
  errorMessage: string | null;
}

export type CrawlAction =
  | { type: "queue"; url: string }
  | { type: "start" }
  | { type: "slow" }
  | { type: "succeed"; pagesCount: number; skippedCount: number }
  | { type: "fail"; reason: string }
  | { type: "restore"; url: string; source: StoredWebsiteSource | null }
  | { type: "reset" };

export function crawlReducer(
  state: CrawlState,
  action: CrawlAction,
): CrawlState {
  switch (action.type) {
    case "queue":
      return { status: "queued", url: action.url };
    case "start":
      return state.status === "queued"
        ? { status: "reading", url: state.url, slow: false }
        : state;
    case "slow":
      return state.status === "reading" ? { ...state, slow: true } : state;
    case "succeed":
      return state.status === "reading" || state.status === "queued"
        ? {
            status: "done",
            url: state.url,
            pagesCount: action.pagesCount,
            skippedCount: action.skippedCount,
          }
        : state;
    case "fail":
      return state.status === "reading" || state.status === "queued"
        ? { status: "failed", url: state.url, reason: action.reason }
        : state;
    case "restore": {
      // A request running in this tab is the better source of truth.
      const restorable =
        state.status === "idle" ||
        state.status === "unknown" ||
        (state.status === "reading" && state.restored === true);
      if (!restorable) return state;
      const { source, url } = action;
      if (!source) return { status: "unknown", url };
      if (source.status === "ready") {
        return {
          status: "done",
          url,
          pagesCount: source.pagesCount ?? 0,
          skippedCount: 0,
        };
      }
      if (source.status === "failed") {
        return { status: "failed", url, reason: source.errorMessage ?? "" };
      }
      return { status: "reading", url, slow: false, restored: true };
    }
    case "reset":
      return { status: "idle" };
  }
}

/**
 * Pure locale resolution (no env, no server). Precedence, highest first:
 * URL prefix, then locale cookie, then Accept-Language, then the default.
 */

const pathLocale = (pathname: string | undefined, locales: readonly string[]) =>
  locales.find((l) => pathname === `/${l}` || pathname?.startsWith(`/${l}/`));

const parseCookie = (cookie: string | null | undefined, name: string) =>
  cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)
    .trim();

/** Highest-q supported language from an Accept-Language header. */
const parseAcceptLanguage = (
  header: string | null | undefined,
  locales: readonly string[],
) =>
  (header ?? "")
    .split(",")
    .map((entry, index) => {
      const [tag = "", ...params] = entry.trim().split(";");
      const q = params.find((p) => p.trim().startsWith("q="));
      return {
        base: tag.trim().toLowerCase().split("-")[0],
        q: q ? Number(q.trim().slice(2)) : 1,
        index,
      };
    })
    .filter((l) => l.base && l.q > 0 && locales.includes(l.base))
    .sort((a, b) => b.q - a.q || a.index - b.index)[0]?.base;

export const resolveLocale = ({
  pathname,
  cookie,
  acceptLanguage,
  locales,
  defaultLocale,
}: {
  pathname?: string;
  /** Raw `Cookie` header value or just the locale cookie value. */
  cookie?: string | null;
  acceptLanguage?: string | null;
  locales: readonly string[];
  defaultLocale: string;
}): string =>
  pathLocale(pathname, locales) ??
  (cookie && locales.includes(cookie.trim()) ? cookie.trim() : undefined) ??
  parseAcceptLanguage(acceptLanguage, locales) ??
  defaultLocale;

export const getCookieValue = parseCookie;

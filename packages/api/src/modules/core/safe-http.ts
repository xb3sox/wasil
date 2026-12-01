import { lookup as dnsLookup } from "node:dns/promises";
import * as http from "node:http";
import * as https from "node:https";
import { isIP } from "node:net";

import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import type { LookupAddress, LookupOptions } from "node:dns";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const METHOD_DOWNGRADE_STATUSES = new Set([301, 302, 303]);
const SENSITIVE_HEADERS = new Set([
  "authorization",
  "cookie",
  "proxy-authorization",
]);
const METHOD_DOWNGRADE_REMOVE_HEADERS = new Set([
  "content-length",
  "content-type",
]);
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_REDIRECTS = 5;

export interface SafeHttpRequestDispatchInput {
  url: URL;
  method: "GET" | "POST" | "PUT" | "PATCH" | "HEAD";
  headers: Record<string, string>;
  body?: string;
  pinnedAddress: string;
  pinnedFamily: 4 | 6;
  timeoutMs: number;
  maxBytes: number;
  lookup: (
    hostname: string,
    options: LookupOptions,
    callback: (
      err: NodeJS.ErrnoException | null,
      address: string | LookupAddress[],
      family?: number,
    ) => void,
  ) => void;
}

export interface SafeHttpRawResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  bodyBuffer: Buffer;
}

export interface SafeHttpDeps {
  resolveDns?: (hostname: string) => Promise<LookupAddress[]>;
  requestImpl?: (
    input: SafeHttpRequestDispatchInput,
  ) => Promise<SafeHttpRawResponse>;
}

function isPrivateOrReservedIpv4Octets(
  a: number,
  b: number,
  c: number,
): boolean {
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true; // Multicast + reserved
  return false;
}

function parseIpv4Parts(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => Number.parseInt(p, 10));
  if (
    nums.some(
      (n, idx) =>
        Number.isNaN(n) || String(n) !== parts[idx] || n < 0 || n > 255,
    )
  ) {
    return null;
  }
  return [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0, nums[3] ?? 0];
}

function parseHextetList(raw: string): number[] | null {
  if (raw === "") return [];
  const rawParts = raw.split(":");
  const groups: number[] = [];

  for (let i = 0; i < rawParts.length; i++) {
    const part = rawParts[i] ?? "";
    if (part.includes(".")) {
      if (i !== rawParts.length - 1) return null;
      const v4 = parseIpv4Parts(part);
      if (!v4) return null;
      groups.push(((v4[0] << 8) | v4[1]) >>> 0, ((v4[2] << 8) | v4[3]) >>> 0);
      continue;
    }
    if (!/^[0-9a-f]{1,4}$/i.test(part)) return null;
    groups.push(Number.parseInt(part, 16));
  }

  return groups;
}

function parseIpv6Groups(raw: string): number[] | null {
  const compressionSplit = raw.split("::");
  if (compressionSplit.length > 2) return null;

  if (compressionSplit.length === 1) {
    const full = parseHextetList(raw);
    return full && full.length === 8 ? full : null;
  }

  const left = parseHextetList(compressionSplit[0] ?? "");
  const right = parseHextetList(compressionSplit[1] ?? "");
  if (!left || !right) return null;

  const zeroCount = 8 - (left.length + right.length);
  if (zeroCount < 1) return null;

  return [...left, ...Array.from({ length: zeroCount }, () => 0), ...right];
}

function embeddedIpv4IsPrivate(highGroup: number, lowGroup: number): boolean {
  const a = (highGroup >> 8) & 0xff;
  const b = highGroup & 0xff;
  const c = (lowGroup >> 8) & 0xff;
  return isPrivateOrReservedIpv4Octets(a, b, c);
}

function isPrivateOrReservedIpv6Groups(g: number[]): boolean {
  const [g0 = 0, g1 = 0, g2 = 0, g3 = 0, g4 = 0, g5 = 0, g6 = 0, g7 = 0] = g;

  // ::/96 (unspecified ::, loopback ::1, and IPv4-compatible ::a.b.c.d)
  if (g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) {
    return true;
  }
  // ::ffff:0:0/96 (IPv4-mapped)
  if (
    g0 === 0 &&
    g1 === 0 &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0xffff
  ) {
    return embeddedIpv4IsPrivate(g6, g7);
  }
  // ::ffff:0:0:0/96 (IPv4-translated)
  if (
    g0 === 0 &&
    g1 === 0 &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0xffff &&
    g5 === 0
  ) {
    return embeddedIpv4IsPrivate(g6, g7);
  }
  // 64:ff9b::/96 (NAT64 well-known prefix)
  if (
    g0 === 0x0064 &&
    g1 === 0xff9b &&
    g2 === 0 &&
    g3 === 0 &&
    g4 === 0 &&
    g5 === 0
  ) {
    return embeddedIpv4IsPrivate(g6, g7);
  }
  // 64:ff9b:1::/48 (NAT64 local-use)
  if (g0 === 0x0064 && g1 === 0xff9b && g2 === 0x0001) return true;
  // 100::/64 (discard-only)
  if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return true;
  // 2001::/32 (Teredo tunneling)
  if (g0 === 0x2001 && g1 === 0) return true;
  // 2001:2::/48 (Benchmarking)
  if (g0 === 0x2001 && g1 === 0x0002 && g2 === 0) return true;
  // 2001:10::/28 (ORCHID)
  if (g0 === 0x2001 && (g1 & 0xfff0) === 0x0010) return true;
  // 2001:db8::/32 (Documentation)
  if (g0 === 0x2001 && g1 === 0x0db8) return true;
  // 2002::/16 (6to4 embedding IPv4 across g1, g2)
  if (g0 === 0x2002) {
    return embeddedIpv4IsPrivate(g1, g2);
  }
  // fc00::/7 (Unique Local Addresses)
  if ((g0 & 0xfe00) === 0xfc00) return true;
  // fe80::/10 (Link-Local)
  if ((g0 & 0xffc0) === 0xfe80) return true;
  // fec0::/10 (Deprecated Site-Local)
  if ((g0 & 0xffc0) === 0xfec0) return true;
  // ff00::/8 (Multicast)
  if ((g0 & 0xff00) === 0xff00) return true;

  return false;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const withoutBrackets =
    rawIp.startsWith("[") && rawIp.endsWith("]") ? rawIp.slice(1, -1) : rawIp;
  const withoutZone = (withoutBrackets.split("%")[0] ?? "")
    .trim()
    .replace(/\.+$/, "")
    .toLowerCase();
  if (!withoutZone) return true;

  const v4Direct = parseIpv4Parts(withoutZone);
  if (v4Direct) {
    return isPrivateOrReservedIpv4Octets(v4Direct[0], v4Direct[1], v4Direct[2]);
  }

  const v6Groups = parseIpv6Groups(withoutZone);
  if (v6Groups) {
    return isPrivateOrReservedIpv6Groups(v6Groups);
  }

  // Unrecognized or non-IP input: fail closed
  return true;
}

export function matchesHostPattern(hostname: string, pattern: string): boolean {
  const normalizedHost = hostname.trim().replace(/\.+$/, "").toLowerCase();
  const normalizedPattern = pattern.trim().replace(/\.+$/, "").toLowerCase();
  if (!normalizedPattern) return false;
  if (normalizedPattern.startsWith("*.")) {
    const suffix = normalizedPattern.slice(2);
    if (!suffix || !suffix.includes(".")) return false;
    return normalizedHost === suffix || normalizedHost.endsWith(`.${suffix}`);
  }
  return normalizedHost === normalizedPattern;
}

/** getaddrinfo/resolver codes meaning "this name has no address". */
const HOST_NOT_FOUND_CODES = new Set([
  "ENOTFOUND",
  "ENODATA",
  "EAI_NONAME",
  "EAI_NODATA",
]);

function isHostNotFoundError(error: unknown): boolean {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? error.code
      : undefined;
  return typeof code === "string" && HOST_NOT_FOUND_CODES.has(code);
}

async function defaultResolveDns(hostname: string): Promise<LookupAddress[]> {
  return dnsLookup(hostname, { all: true });
}

export async function resolveAndValidatePublicUrl(
  rawUrl: string,
  options: { requireHttps?: boolean; allowedHosts?: string[] } = {},
  deps: { resolveDns?: (hostname: string) => Promise<LookupAddress[]> } = {},
): Promise<{
  url: URL;
  pinnedAddress: string;
  pinnedFamily: 4 | 6;
  pinnedAddresses: LookupAddress[];
}> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "ssrf.invalid_url",
      message: "Invalid target URL",
    });
  }

  const allowedProtocols = options.requireHttps
    ? ["https:"]
    : ["http:", "https:"];
  if (!allowedProtocols.includes(parsedUrl.protocol)) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "ssrf.blocked_protocol",
      message: `URL protocol ${parsedUrl.protocol} is not permitted`,
    });
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "ssrf.blocked_credentials",
      message: "Embedded URL credentials are not permitted",
    });
  }

  const rawHost = parsedUrl.hostname.toLowerCase();
  const unbracketed =
    rawHost.startsWith("[") && rawHost.endsWith("]")
      ? rawHost.slice(1, -1)
      : rawHost;
  const cleanHost = unbracketed.replace(/\.+$/, "");

  if (!cleanHost) {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "ssrf.invalid_url",
      message: "URL hostname is required",
    });
  }

  if (
    cleanHost === "localhost" ||
    cleanHost.endsWith(".localhost") ||
    cleanHost.endsWith(".local") ||
    cleanHost.endsWith(".internal")
  ) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "ssrf.blocked_private_host",
      message: "Local or internal hostnames are blocked",
    });
  }

  if (options.allowedHosts) {
    const isAllowlisted = options.allowedHosts.some((pattern) =>
      matchesHostPattern(cleanHost, pattern),
    );
    if (!isAllowlisted) {
      throw new HttpException(HttpStatusCode.FORBIDDEN, {
        code: "ssrf.host_not_allowlisted",
        message: "Target host is not in the configured allowlist",
      });
    }
  }

  if (isIP(cleanHost) !== 0) {
    if (isPrivateOrReservedIp(cleanHost)) {
      throw new HttpException(HttpStatusCode.FORBIDDEN, {
        code: "ssrf.blocked_private_ip",
        message: "Private, loopback, or metadata IP addresses are blocked",
      });
    }
    const family: 4 | 6 = isIP(cleanHost) === 6 ? 6 : 4;
    return {
      url: parsedUrl,
      pinnedAddress: cleanHost,
      pinnedFamily: family,
      pinnedAddresses: [{ address: cleanHost, family }],
    };
  }

  const resolveDns = deps.resolveDns ?? defaultResolveDns;
  let resolved: LookupAddress[];
  try {
    resolved = await resolveDns(cleanHost);
  } catch (error) {
    // A name that does not exist is the caller's mistake (typed 4xx, like an
    // empty answer); a resolver outage is not, and stays a server error.
    if (isHostNotFoundError(error)) {
      throw new HttpException(HttpStatusCode.FORBIDDEN, {
        code: "ssrf.dns_resolution_failed",
        message: "Hostname could not be resolved",
      });
    }
    throw error;
  }
  if (resolved.length === 0) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "ssrf.dns_resolution_failed",
      message: "Hostname could not be resolved",
    });
  }

  for (const entry of resolved) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new HttpException(HttpStatusCode.FORBIDDEN, {
        code: "ssrf.blocked_private_ip",
        message: "Resolved IP address belongs to a private or reserved network",
      });
    }
  }

  const primary = resolved[0];
  if (!primary) {
    throw new HttpException(HttpStatusCode.FORBIDDEN, {
      code: "ssrf.dns_resolution_failed",
      message: "Hostname resolved with no addresses",
    });
  }

  return {
    url: parsedUrl,
    pinnedAddress: primary.address,
    pinnedFamily: primary.family === 6 ? 6 : 4,
    pinnedAddresses: resolved.map((entry) => ({
      address: entry.address,
      family: entry.family === 6 ? 6 : 4,
    })),
  };
}

async function defaultNodeRequestImpl(
  input: SafeHttpRequestDispatchInput,
): Promise<SafeHttpRawResponse> {
  return new Promise<SafeHttpRawResponse>((resolve, reject) => {
    const isHttps = input.url.protocol === "https:";
    const defaultPort = isHttps ? 443 : 80;
    const port = input.url.port
      ? Number.parseInt(input.url.port, 10)
      : defaultPort;
    const path = `${input.url.pathname}${input.url.search}`;
    const cleanHost = input.url.hostname
      .replace(/^\[|\]$/g, "")
      .replace(/\.+$/, "");

    const baseHeaders = stripHeadersByName(
      input.headers,
      new Set(["content-length"]),
    );
    if (input.body !== undefined) {
      baseHeaders["content-length"] = String(
        Buffer.byteLength(input.body, "utf8"),
      );
    }

    const requestOptions: https.RequestOptions = {
      protocol: input.url.protocol,
      hostname: input.url.hostname,
      port,
      path,
      method: input.method,
      headers: baseHeaders,
      agent: false,
      lookup: input.lookup,
      ...(isHttps && isIP(cleanHost) === 0 ? { servername: cleanHost } : {}),
    };

    let settled = false;
    const finishError = (err: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadlineTimer);
      reject(
        err instanceof Error ? err : new Error("Safe HTTP request failed"),
      );
    };

    const transport = isHttps ? https : http;
    const req = transport.request(requestOptions, (res) => {
      const contentLengthHeader = res.headers["content-length"];
      if (typeof contentLengthHeader === "string") {
        const declared = Number.parseInt(contentLengthHeader, 10);
        if (Number.isFinite(declared) && declared > input.maxBytes) {
          req.destroy(
            new HttpException(HttpStatusCode.PAYLOAD_TOO_LARGE, {
              code: "http.response_too_large",
              message: "Remote response exceeds size limit",
            }),
          );
          return;
        }
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;

      res.on("data", (chunk: Buffer) => {
        if (settled) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buf.byteLength;
        if (totalBytes > input.maxBytes) {
          req.destroy(
            new HttpException(HttpStatusCode.PAYLOAD_TOO_LARGE, {
              code: "http.response_too_large",
              message: "Remote response exceeds size limit",
            }),
          );
          return;
        }
        chunks.push(buf);
      });

      res.on("end", () => {
        if (settled) return;
        settled = true;
        clearTimeout(deadlineTimer);
        const normalizedHeaders: Record<string, string | string[] | undefined> =
          {};
        for (const [k, v] of Object.entries(res.headers)) {
          normalizedHeaders[k.toLowerCase()] = v;
        }
        resolve({
          status: res.statusCode ?? 0,
          headers: normalizedHeaders,
          bodyBuffer: Buffer.concat(chunks),
        });
      });

      res.on("error", finishError);
    });

    const deadlineTimer = setTimeout(() => {
      req.destroy(
        new HttpException(HttpStatusCode.GATEWAY_TIMEOUT, {
          code: "http.timeout",
          message: "Remote request timed out",
        }),
      );
    }, input.timeoutMs);

    req.on("error", finishError);

    if (input.body !== undefined) {
      req.write(input.body);
    }
    req.end();
  });
}

function getHeaderSingleValue(
  headers: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const value = headers[key.toLowerCase()];
  if (Array.isArray(value)) return value[0];
  return value;
}

function stripHeadersByName(
  headers: Record<string, string>,
  namesToRemove: Set<string>,
): Record<string, string> {
  const cleaned: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    if (!namesToRemove.has(k.toLowerCase())) {
      cleaned[k] = v;
    }
  }
  return cleaned;
}

export async function safeHttpRequest(
  input: {
    url: string;
    method?: "GET" | "POST" | "PUT" | "PATCH" | "HEAD";
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
    sameOriginOnly?: boolean;
    requireHttps?: boolean;
    allowedHosts?: string[];
  },
  deps: SafeHttpDeps = {},
): Promise<{
  url: string;
  status: number;
  headers: Record<string, string | string[] | undefined>;
  bodyBuffer: Buffer;
  pinnedAddress: string;
}> {
  const totalTimeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const deadlineMs = Date.now() + totalTimeoutMs;
  const maxBytes = input.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = input.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const requestImpl = deps.requestImpl ?? defaultNodeRequestImpl;

  let currentRawUrl = input.url;
  let currentMethod = input.method ?? "GET";
  let currentHeaders: Record<string, string> = { ...input.headers };
  let currentBody = input.body;
  let initialOrigin: string | null = null;

  for (let redirectHop = 0; redirectHop <= maxRedirects; redirectHop++) {
    const remainingTimeoutMs = deadlineMs - Date.now();
    if (remainingTimeoutMs <= 0) {
      throw new HttpException(HttpStatusCode.GATEWAY_TIMEOUT, {
        code: "http.timeout",
        message: "Remote request deadline exceeded",
      });
    }

    const validated = await resolveAndValidatePublicUrl(
      currentRawUrl,
      {
        requireHttps: input.requireHttps,
        allowedHosts: input.allowedHosts,
      },
      { resolveDns: deps.resolveDns },
    );

    if (initialOrigin === null) {
      initialOrigin = validated.url.origin;
    } else if (input.sameOriginOnly && validated.url.origin !== initialOrigin) {
      throw new HttpException(HttpStatusCode.FORBIDDEN, {
        code: "ssrf.cross_origin_redirect",
        message: "Cross-origin redirects are not permitted",
      });
    }

    const pinnedLookup: SafeHttpRequestDispatchInput["lookup"] = (
      _hostname,
      options,
      callback,
    ) => {
      if (typeof options === "object" && options !== null && options.all) {
        callback(null, validated.pinnedAddresses);
        return;
      }
      callback(null, validated.pinnedAddress, validated.pinnedFamily);
    };

    const response = await requestImpl({
      url: validated.url,
      method: currentMethod,
      headers: currentHeaders,
      body: currentBody,
      pinnedAddress: validated.pinnedAddress,
      pinnedFamily: validated.pinnedFamily,
      timeoutMs: Math.max(1, deadlineMs - Date.now()),
      maxBytes,
      lookup: pinnedLookup,
    });

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = getHeaderSingleValue(response.headers, "location");
      if (!location) {
        return {
          url: validated.url.toString(),
          status: response.status,
          headers: response.headers,
          bodyBuffer: response.bodyBuffer,
          pinnedAddress: validated.pinnedAddress,
        };
      }
      if (redirectHop >= maxRedirects) {
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          code: "http.too_many_redirects",
          message: "Maximum redirect hops exceeded",
        });
      }

      let nextUrl: URL;
      try {
        nextUrl = new URL(location, validated.url);
      } catch {
        throw new HttpException(HttpStatusCode.BAD_GATEWAY, {
          code: "http.invalid_redirect",
          message: "Remote server returned malformed redirect location",
        });
      }

      if (input.sameOriginOnly && nextUrl.origin !== initialOrigin) {
        throw new HttpException(HttpStatusCode.FORBIDDEN, {
          code: "ssrf.cross_origin_redirect",
          message: "Cross-origin redirects are not permitted",
        });
      }

      if (nextUrl.origin !== validated.url.origin) {
        currentHeaders = stripHeadersByName(currentHeaders, SENSITIVE_HEADERS);
      }

      if (
        METHOD_DOWNGRADE_STATUSES.has(response.status) &&
        currentMethod !== "GET" &&
        currentMethod !== "HEAD"
      ) {
        currentMethod = "GET";
        currentBody = undefined;
        currentHeaders = stripHeadersByName(
          currentHeaders,
          METHOD_DOWNGRADE_REMOVE_HEADERS,
        );
      }

      currentRawUrl = nextUrl.toString();
      continue;
    }

    return {
      url: validated.url.toString(),
      status: response.status,
      headers: response.headers,
      bodyBuffer: response.bodyBuffer,
      pinnedAddress: validated.pinnedAddress,
    };
  }

  throw new HttpException(HttpStatusCode.BAD_REQUEST, {
    code: "http.too_many_redirects",
    message: "Maximum redirect hops exceeded",
  });
}

import * as z from "zod";

const apiErrorBodySchema = z.object({
  code: z.string().optional(),
  message: z.string().optional(),
  errorMessage: z.string().optional(),
});

/** A failed API call with the error code and the (server-translated) message. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function toApiError(res: Response): Promise<ApiError> {
  const parsed = apiErrorBodySchema.safeParse(
    await res.json().catch(() => null),
  );
  const body = parsed.success ? parsed.data : {};
  return new ApiError(
    res.status,
    body.code,
    body.errorMessage ?? body.message ?? "",
  );
}

export type ApiErrorKind =
  | "verifyEmail"
  | "forbidden"
  | "crawlEmpty"
  | "siteNotFound"
  | "siteTimeout"
  | "siteBlocked"
  | "siteUnreadable"
  | "agentQuota"
  | "sourceLimit"
  | "storageQuota"
  | "network"
  | "server";

/**
 * Maps an API failure to the message the create flow shows. The API answers
 * both "email not verified" and "missing permission" with `error.forbidden`,
 * so the caller passes whether the signed-in user is verified.
 */
export function classifyApiError(
  error: unknown,
  { emailVerified }: { emailVerified: boolean | undefined },
): ApiErrorKind {
  if (!(error instanceof ApiError)) return "network";
  const code = error.code ?? "";
  if (error.status === 403 && code === "error.forbidden") {
    return emailVerified === false ? "verifyEmail" : "forbidden";
  }
  if (code === "knowledge.crawl_empty") return "crawlEmpty";
  if (code === "ssrf.dns_resolution_failed") return "siteNotFound";
  if (code === "http.timeout") return "siteTimeout";
  if (code.startsWith("ssrf.")) return "siteBlocked";
  if (code.startsWith("http.")) return "siteUnreadable";
  if (code === "billing.agent_quota_exceeded") return "agentQuota";
  if (code === "knowledge.source_limit_reached") return "sourceLimit";
  if (code === "billing.storage_quota_exceeded") return "storageQuota";
  return "server";
}

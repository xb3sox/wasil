/** A failed API call, with the HTTP status and API error code kept. */
export class RecordsApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = "RecordsApiError";
  }
}

interface ApiResponse<T> {
  ok: boolean;
  status: number;
  json: () => Promise<T>;
}

/**
 * Like `handle` from `@workspace/api/utils`, but keeps the status and error
 * code so the UI can show a translated message for 403/409/422.
 */
export async function unwrap<T>(request: Promise<ApiResponse<T>>): Promise<T> {
  const res = await request;
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const error = (body ?? {}) as { code?: string; message?: string };
    throw new RecordsApiError(
      res.status,
      error.code,
      error.message ?? `Request failed (${res.status})`,
    );
  }
  return body as T;
}

export type RecordsErrorKey =
  | "errorForbidden"
  | "errorConflict"
  | "errorNotFound"
  | "errorTimeRequired"
  | "errorTimeTaken"
  | "errorInvalidAssignee"
  | "errorIdentityRequired"
  | "errorGeneric";

/** Maps an API failure to a translation key in the `records.*` namespace. */
export function errorKeyFor(error: {
  status?: number;
  code?: string;
}): RecordsErrorKey {
  switch (error.code) {
    case "appointment.time_required":
      return "errorTimeRequired";
    case "appointment.time_taken":
      return "errorTimeTaken";
    case "lead.invalid_assignee":
      return "errorInvalidAssignee";
    case "lead.identity_required":
      return "errorIdentityRequired";
  }
  switch (error.status) {
    case 403:
      return "errorForbidden";
    case 404:
      return "errorNotFound";
    case 409:
      return "errorConflict";
    default:
      return "errorGeneric";
  }
}

export function errorKeyOf(error: unknown): RecordsErrorKey {
  return errorKeyFor(
    error instanceof RecordsApiError
      ? { status: error.status, code: error.code }
      : {},
  );
}

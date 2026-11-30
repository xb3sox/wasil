import { describe, expect, it } from "vitest";

import { errorKeyFor, errorKeyOf, RecordsApiError } from "./errors";

describe("errorKeyFor", () => {
  it("maps statuses to translation keys", () => {
    expect(errorKeyFor({ status: 403 })).toBe("errorForbidden");
    expect(errorKeyFor({ status: 404 })).toBe("errorNotFound");
    expect(errorKeyFor({ status: 409 })).toBe("errorConflict");
    expect(errorKeyFor({ status: 500 })).toBe("errorGeneric");
    expect(errorKeyFor({})).toBe("errorGeneric");
  });

  it("prefers specific API codes over the status", () => {
    expect(
      errorKeyFor({ status: 422, code: "appointment.time_required" }),
    ).toBe("errorTimeRequired");
    expect(errorKeyFor({ status: 422, code: "lead.invalid_assignee" })).toBe(
      "errorInvalidAssignee",
    );
    expect(errorKeyFor({ status: 422, code: "lead.identity_required" })).toBe(
      "errorIdentityRequired",
    );
    expect(
      errorKeyFor({ status: 409, code: "appointment.invalid_transition" }),
    ).toBe("errorConflict");
    expect(errorKeyFor({ status: 409, code: "appointment.time_taken" })).toBe(
      "errorTimeTaken",
    );
  });

  it("reads the status from an API error and ignores other errors", () => {
    expect(errorKeyOf(new RecordsApiError(409, undefined, "x"))).toBe(
      "errorConflict",
    );
    expect(errorKeyOf(new Error("network"))).toBe("errorGeneric");
  });
});

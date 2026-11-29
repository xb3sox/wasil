import { describe, expect, it } from "vitest";

import { appointmentStatusEnum } from "@workspace/db/schema";
import {
  APPOINTMENT_STATUSES,
  APPOINTMENT_TRANSITIONS,
} from "@workspace/shared/constants";

describe("shared appointment transition table", () => {
  it("lists exactly the database statuses", () => {
    expect([...APPOINTMENT_STATUSES].sort()).toEqual(
      [...appointmentStatusEnum.enumValues].sort(),
    );
  });

  it("only moves between known statuses", () => {
    for (const rule of Object.values(APPOINTMENT_TRANSITIONS)) {
      expect(APPOINTMENT_STATUSES).toContain(rule.to);
      for (const from of rule.from)
        expect(APPOINTMENT_STATUSES).toContain(from);
    }
  });
});

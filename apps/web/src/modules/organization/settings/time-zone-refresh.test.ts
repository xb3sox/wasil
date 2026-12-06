import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("~/config/app", () => ({ appConfig: {} }));
vi.mock("~/config/paths", () => ({ pathsConfig: {} }));
vi.mock("~/lib/api/client", () => ({ api: {} }));
vi.mock("~/lib/auth/client", () => ({ authClient: {} }));

import { appointments } from "~/modules/appointments/lib/api";
import { organization } from "~/modules/organization/lib/api";

import { refreshAfterTimeZoneChange } from "./time-zone-refresh";

describe("refreshAfterTimeZoneChange", () => {
  it("invalidates the time zone and this workspace's appointment queries", async () => {
    const client = new QueryClient();
    const zone = organization.queries.timeZone("org-1").queryKey;
    const list = [...appointments.key("org-1"), "list", {}];
    const detail = appointments.queries.detail("org-1", "a-1").queryKey;
    const other = [...appointments.key("org-2"), "list", {}];
    for (const key of [zone, list, detail, other]) client.setQueryData(key, {});

    await refreshAfterTimeZoneChange(client, "org-1");

    const isInvalidated = (key: readonly unknown[]) =>
      client.getQueryState(key)?.isInvalidated;
    expect(isInvalidated(zone)).toBe(true);
    expect(isInvalidated(list)).toBe(true);
    expect(isInvalidated(detail)).toBe(true);
    expect(isInvalidated(other)).toBe(false);
  });
});

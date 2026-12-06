// @vitest-environment jsdom
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EmptyState } from "@workspace/ui-web/empty-state";
import { ErrorRetry } from "@workspace/ui-web/error-retry";
import { PermissionDenied } from "@workspace/ui-web/permission-denied";
import { TableSkeleton } from "@workspace/ui-web/table-skeleton";

const ORGANIZATION_ROOT = join(
  __dirname,
  "../../../app/[locale]/dashboard/[organization]",
);
const STATE_FILES = ["loading.tsx", "error.tsx", "not-found.tsx"];

const render = (node: React.ReactElement) => {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(node);
  return host;
};

describe("dashboard segment states", () => {
  const segments = [
    ".",
    ...readdirSync(ORGANIZATION_ROOT, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name),
  ];

  it.each(segments)("%s has loading, error and not-found", (segment) => {
    const missing = STATE_FILES.filter(
      (file) => !existsSync(join(ORGANIZATION_ROOT, segment, file)),
    );
    expect(missing).toEqual([]);
  });
});

describe("state kit", () => {
  it("EmptyState renders title, description and action", () => {
    const host = render(
      <EmptyState title="No leads" description="Nothing yet">
        <button type="button">{"Create"}</button>
      </EmptyState>,
    );
    expect(host.querySelector("h2")?.textContent).toBe("No leads");
    expect(host.textContent).toContain("Nothing yet");
    expect(host.querySelector("button")?.textContent).toBe("Create");
  });

  it("ErrorRetry announces the error and offers a retry", () => {
    const host = render(
      <ErrorRetry
        title="Could not load"
        retryLabel="Try again"
        onRetry={() => undefined}
      />,
    );
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(host.querySelector("button")?.textContent).toBe("Try again");
  });

  it("PermissionDenied renders its message", () => {
    const host = render(<PermissionDenied title="No access" />);
    expect(host.querySelector("h2")?.textContent).toBe("No access");
  });

  it("TableSkeleton is a labelled status with the requested shape", () => {
    const host = render(<TableSkeleton label="Loading" rows={3} columns={4} />);
    const status = host.querySelector('[role="status"]');
    expect(status?.querySelector(".sr-only")?.textContent).toBe("Loading");
    expect(host.querySelectorAll("[data-skeleton-row]")).toHaveLength(3);
    expect(host.querySelector("[data-skeleton-row]")?.children).toHaveLength(4);
  });
});

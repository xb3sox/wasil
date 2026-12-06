// @vitest-environment jsdom
import { Suspense } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { Spinner } from "@workspace/ui-web/spinner";
import { TableSkeleton } from "@workspace/ui-web/table-skeleton";

import InboxLayout from "~/app/[locale]/dashboard/[organization]/inbox/layout";
import InboxLoading from "~/app/[locale]/dashboard/[organization]/inbox/loading";
import { SegmentErrorBoundary } from "~/modules/common/states/segment-error-boundary";

vi.mock("@workspace/i18n", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("~/lib/auth/server", () => ({
  getSession: vi.fn<() => Promise<null>>(),
}));
vi.mock("~/modules/inbox/components/inbox-view", () => ({
  InboxView: () => null,
}));
vi.mock("~/modules/common/states/segment-loading", () => ({
  SegmentLoading: () => null,
}));

const render = (node: React.ReactElement) => {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(node);
  return host;
};

describe("inbox segment wiring", () => {
  // `loading.tsx` and `error.tsx` only wrap a layout's `children`; the inbox
  // layout renders its shell itself, so it must wrap the shell in both.
  it("wraps the shell in the inbox error boundary and skeleton", () => {
    const tree = InboxLayout();
    expect(tree.type).toBe(SegmentErrorBoundary);
    const suspense = (tree.props as { children: React.ReactElement }).children;
    expect(suspense.type).toBe(Suspense);
    const { fallback } = suspense.props as { fallback: React.ReactElement };
    expect(fallback.type).toBe(InboxLoading);
  });
});

describe("nested loading regions", () => {
  it("an unlabelled TableSkeleton is hidden from assistive tech", () => {
    const host = render(<TableSkeleton rows={2} />);
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(host.querySelector(".sr-only")).toBeNull();
    expect(host.firstElementChild?.getAttribute("aria-hidden")).toBe("true");
  });

  it("Spinner keeps caller classes and aria-hidden on its only element", () => {
    const host = render(<Spinner aria-hidden className="ms-auto" />);
    const svg = host.firstElementChild;
    expect(host.children).toHaveLength(1);
    expect(svg?.tagName.toLowerCase()).toBe("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("class")).toContain("ms-auto");
  });
});

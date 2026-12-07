// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { MemberRole, roles } from "@workspace/auth";

import { KnowledgeSourceList } from "./knowledge-source-list";

import type { KnowledgeSource } from "../lib/knowledge-api";

const activeRole = vi.hoisted(() => ({ current: "member" }));

vi.mock("@workspace/i18n", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));
vi.mock("~/modules/organization/hooks/use-active-organization", () => ({
  useActiveOrganization: () => ({
    activeMember: { role: activeRole.current },
  }),
}));
// The real role table, without the auth client's runtime config.
vi.mock("~/lib/auth/client", () => ({
  authClient: {
    organization: {
      checkRolePermission: ({
        permissions,
        role,
      }: {
        permissions: Record<string, string[]>;
        role: keyof typeof roles;
      }) => roles[role].authorize(permissions).success,
    },
  },
}));

const base = {
  totalChunks: 3,
  totalTokens: 100,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  metadata: null,
};

const SOURCES: KnowledgeSource[] = [
  { ...base, id: "f", name: "doc.pdf", type: "file", status: "failed" },
  { ...base, id: "q", name: "FAQ", type: "qa", status: "ready" },
];

const render = (role: string) => {
  activeRole.current = role;
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <KnowledgeSourceList
      sources={SOURCES}
      now={Date.parse("2026-01-01T00:00:00.000Z")}
      retryingIds={new Set()}
      canSchedule={true}
      savingScheduleIds={new Set()}
      onScheduleChange={() => undefined}
      onRetry={() => undefined}
      onEdit={() => undefined}
      onDelete={() => undefined}
    />,
  );
  const labels = [...host.querySelectorAll("button")].map(
    (button) => button.getAttribute("aria-label") ?? button.textContent,
  );
  return { host, labels };
};

describe("KnowledgeSourceList actions", () => {
  it("shows a member the list without Retry, Edit or Delete", () => {
    const { host, labels } = render(MemberRole.MEMBER);
    expect(host.querySelectorAll("li")).toHaveLength(2);
    expect(labels).not.toContain("agents.sources.list.retry");
    expect(labels).not.toContain("agents.sources.list.edit");
    expect(labels).not.toContain("agents.sources.list.delete");
  });

  it.each([MemberRole.ADMIN, MemberRole.OWNER])(
    "shows an %s Retry, Edit and Delete",
    (role) => {
      const { labels } = render(role);
      expect(labels).toContain("agents.sources.list.retry");
      expect(labels).toContain("agents.sources.list.edit");
      expect(
        labels.filter((label) => label === "agents.sources.list.delete"),
      ).toHaveLength(2);
    },
  );
});

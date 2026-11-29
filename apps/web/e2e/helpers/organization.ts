import type { Page } from "@playwright/test";

/** Best-effort cleanup so reused local databases do not pile up orgs. */
export const deleteOrganization = async (page: Page, slug: string) => {
  const origin = new URL(page.url()).origin;
  const list = await page.request.get("/api/auth/organization/list");
  const orgs = list.ok()
    ? ((await list.json()) as { id: string; slug: string }[])
    : [];
  const id = orgs.find((org) => org.slug === slug)?.id;
  if (id) {
    await page.request.post("/api/auth/organization/delete", {
      data: { organizationId: id },
      headers: { origin },
    });
  }
};

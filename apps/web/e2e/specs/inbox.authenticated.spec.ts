import { expect, test } from "@playwright/test";

import { localized } from "../constants";
import { seedContactConversation, seedNotification } from "../helpers/database";
import { watchPageHealth } from "../helpers/page-health";
import { postInbox, withWorkspace } from "../helpers/workspace";

const CONTACT = {
  name: "Huda Customer",
  phone: "+966501234567",
  email: "huda@example.com",
};

test("inbox thread: contact panel, labels, canned reply, shortcuts and a phone-width sheet", async ({
  page,
}) => {
  const health = watchPageHealth(page);
  await withWorkspace(page, "inbox", async ({ id, agentId, routes }) => {
    const conversationId = await seedContactConversation({
      workspaceId: id,
      agentId,
      ...CONTACT,
    });
    await postInbox(page, id, "labels", { name: "VIP", color: "success" });
    await postInbox(page, id, "canned-responses", {
      title: "Opening hours",
      body: "We are open daily from 9 to 5.",
    });
    await postInbox(page, id, "canned-responses", {
      title: "Refund policy",
      body: "Refunds take five working days.",
    });

    // The contact panel is an inline column from 2xl; narrower is a sheet.
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto(localized(routes.inbox.conversation(conversationId)));
    // The thread is fetched on the client, so it only renders once React
    // has hydrated: everything below is safe to click.
    await expect(
      page.getByRole("heading", { name: CONTACT.name, level: 2 }),
    ).toBeVisible();

    // Contact panel (inline-end column at desktop width).
    const panel = page.getByRole("complementary", { name: "Contact details" });
    await expect(panel.getByText(CONTACT.phone)).toBeVisible();
    await expect(panel.getByText(CONTACT.email)).toBeVisible();
    await expect(
      panel.getByRole("button", { name: "Copy Phone" }),
    ).toBeVisible();

    // Collapsing the panel is remembered: the server renders it closed.
    const toggle = page.getByRole("button", { name: "Contact details" });
    await toggle.click();
    await expect(panel).toBeHidden();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: CONTACT.name, level: 2 }),
    ).toBeVisible();
    await expect(panel).toBeHidden();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    // Labels: add, see it on the thread and in the list, then remove.
    const labels = page.getByRole("group", { name: "Labels" });
    await page.getByRole("button", { name: "Edit labels" }).click();
    const vip = page.getByRole("checkbox", { name: "VIP" });
    await vip.click();
    await expect(labels.getByText("VIP")).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Labels" }).getByText("VIP"),
    ).toBeVisible();
    await vip.click();
    await expect(labels.getByText("VIP")).toHaveCount(0);
    await page.keyboard.press("Escape");

    // Canned reply: "/" opens the picker, typing narrows it, Enter inserts.
    // Not by role: while the picker is open the box is a combobox.
    const reply = page.getByLabel("Reply to customer");
    await reply.click();
    await reply.fill("/");
    await expect(
      page.getByRole("option", { name: /Refund policy/ }),
    ).toBeVisible();
    await reply.pressSequentially("open");
    await expect(page.getByRole("option")).toHaveCount(1);
    await reply.press("Enter");
    await expect(reply).toHaveValue("We are open daily from 9 to 5.");
    await expect(page.getByRole("option")).toHaveCount(0);

    // Shortcuts: "r" focuses the reply box from the page; "?" lists them.
    await page.getByRole("heading", { name: CONTACT.name, level: 2 }).focus();
    await page.keyboard.press("r");
    await expect(reply).toBeFocused();
    await page.getByRole("heading", { name: CONTACT.name, level: 2 }).focus();
    await page.keyboard.press("?");
    const help = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(help).toBeVisible();
    await expect(help.getByText("Next conversation")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(help).toBeHidden();

    // Phone width: the details open in a sheet and focus returns on close.
    await page.setViewportSize({ width: 375, height: 812 });
    const open = page.getByRole("button", { name: "Contact details" });
    await open.click();
    const sheet = page.getByRole("dialog", { name: "Contact details" });
    await expect(sheet.getByText(CONTACT.phone)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(open).toBeFocused();

    expect(health.errors).toEqual([]);
  });
});

test("notification bell: zero, then one unread, then read", async ({
  page,
}) => {
  const health = watchPageHealth(page);
  await withWorkspace(page, "bell", async ({ id, agentId, routes }) => {
    await page.goto(localized(routes.index));
    await expect(
      page.getByRole("button", { name: "Notifications", exact: true }),
    ).toBeVisible();

    const conversationId = await seedContactConversation({
      workspaceId: id,
      agentId,
      ...CONTACT,
    });
    await seedNotification({
      workspaceId: id,
      type: "escalation",
      title: "A conversation needs a teammate",
      resourceRef: conversationId,
    });
    await page.reload();

    const bell = page.getByRole("button", {
      name: "Notifications, 1 unread",
    });
    await expect(bell).toBeVisible();
    await bell.click();
    const row = page.getByRole("link", {
      name: /A conversation needs a teammate/,
    });
    await expect(row).toHaveAttribute("href", new RegExp(`${conversationId}$`));

    await page.getByRole("button", { name: "Mark all as read" }).click();
    await expect(
      page.getByRole("button", { name: "Notifications", exact: true }),
    ).toBeVisible();

    expect(health.errors).toEqual([]);
  });
});

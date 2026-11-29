import { describe, expect, it } from "vitest";

import {
  AGENT_SLUG_PATTERN,
  buildAgentSlug,
  insertAgentWithSlug,
  insertWithGeneratedSlug,
  isAgentSlugConflict,
  latinSlugBase,
  randomSlugSuffix,
} from "./slug";

const slugConflict = () =>
  Object.assign(new Error("duplicate key"), {
    cause: { code: "23505", constraint_name: "agent_workspace_slug_idx" },
  });

describe("agent slug generation", () => {
  it.each([
    ["Arabic only", "مساعد خدمة العملاء", "agent-"],
    ["mixed Arabic and Latin", "مساعد Acme الذكي 24", "acme-24-"],
    ["emoji only", "🤖✨", "agent-"],
    ["emoji with Latin", "Support 🤖 Bot", "support-bot-"],
    ["accented Latin", "Café Société", "cafe-societe-"],
    ["punctuation only", "---", "agent-"],
  ])("%s gives a valid slug", (_label, name, prefix) => {
    const slug = buildAgentSlug(name, "7f3k2");
    expect(slug).toBe(`${prefix}7f3k2`);
    expect(slug).toMatch(AGENT_SLUG_PATTERN);
  });

  it("keeps a very long name inside the 64-character limit", () => {
    const slug = buildAgentSlug("customer-support ".repeat(20), "abcde");
    expect(slug.length).toBeLessThanOrEqual(64);
    expect(slug).toMatch(AGENT_SLUG_PATTERN);
    expect(latinSlugBase("a".repeat(200)).length).toBe(40);
  });

  it("never leaves a trailing dash after truncation", () => {
    const base = latinSlugBase(`${"a".repeat(39)} b`);
    expect(base.endsWith("-")).toBe(false);
  });

  it("random suffixes are 5 lowercase alphanumerics", () => {
    for (let i = 0; i < 50; i += 1) {
      expect(randomSlugSuffix()).toMatch(/^[a-z0-9]{5}$/);
    }
  });
});

describe("slug conflict handling", () => {
  it("recognises the slug unique violation, directly or wrapped", () => {
    expect(isAgentSlugConflict(slugConflict())).toBe(true);
    expect(isAgentSlugConflict({ code: "23505" })).toBe(true);
    expect(
      isAgentSlugConflict({
        cause: { code: "23505", constraint_name: "agent_pkey" },
      }),
    ).toBe(false);
    expect(isAgentSlugConflict(new Error("boom"))).toBe(false);
  });

  it("retries with a fresh suffix when the generated slug is taken", async () => {
    const suffixes = ["aaaaa", "bbbbb"];
    const tried: string[] = [];
    const result = await insertWithGeneratedSlug(
      "مساعد",
      async (slug) => {
        tried.push(slug);
        if (slug === "agent-aaaaa") throw slugConflict();
        return slug;
      },
      () => suffixes.shift() ?? "zzzzz",
    );
    expect(tried).toEqual(["agent-aaaaa", "agent-bbbbb"]);
    expect(result).toBe("agent-bbbbb");
  });

  it("gives up with a 409 after repeated conflicts", async () => {
    await expect(
      insertWithGeneratedSlug("x", () => Promise.reject(slugConflict())),
    ).rejects.toMatchObject({ code: "agent.slug_conflict" });
  });

  it("does not retry unrelated errors", async () => {
    let calls = 0;
    await expect(
      insertWithGeneratedSlug("x", () => {
        calls += 1;
        return Promise.reject(new Error("db down"));
      }),
    ).rejects.toThrow("db down");
    expect(calls).toBe(1);
  });

  it("keeps an explicit slug and maps its conflict to 409", async () => {
    await expect(
      insertAgentWithSlug({ name: "x", slug: "support" }, (slug) =>
        Promise.resolve(slug),
      ),
    ).resolves.toBe("support");
    await expect(
      insertAgentWithSlug({ name: "x", slug: "support" }, () =>
        Promise.reject(slugConflict()),
      ),
    ).rejects.toMatchObject({ code: "agent.slug_conflict" });
  });
});

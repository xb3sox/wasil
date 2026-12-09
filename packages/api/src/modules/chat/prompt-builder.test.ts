import { describe, expect, it } from "vitest";

import {
  buildGroundedSystemPrompt,
  buildReplyStyleInstruction,
  extractPromptVariables,
  findUnknownPromptVariables,
  interpolatePromptVariables,
} from "./prompt-builder";

/**
 * Pure prompt pieces (issue #101): template variables are expanded before
 * the model call, and the reply-style setting changes the system prompt.
 */

describe("prompt variables", () => {
  it("expands known variables and keeps unknown placeholders", () => {
    expect(
      interpolatePromptVariables("Welcome to {company_name}, {city}! {x}", {
        company_name: "Wasil",
        city: " Riyadh ",
      }),
    ).toBe("Welcome to Wasil, Riyadh! {x}");
  });

  it("leaves a placeholder whose value is blank", () => {
    expect(interpolatePromptVariables("Hi {name}", { name: "   " })).toBe(
      "Hi {name}",
    );
  });

  it("expands every occurrence of a repeated variable", () => {
    expect(interpolatePromptVariables("{a} and {a}", { a: "one" })).toBe(
      "one and one",
    );
  });

  it("lists variables once and flags undefined ones", () => {
    const template = "{company_name} {hours} {hours} {phone}";
    expect(extractPromptVariables(template)).toEqual([
      "company_name",
      "hours",
      "phone",
    ]);
    expect(
      findUnknownPromptVariables(template, { hours: "9-5", phone: "" }),
    ).toEqual(["phone"]);
  });
});

describe("reply style", () => {
  it("asks for Saudi dialect, MSA or the customer's own register", () => {
    expect(buildReplyStyleInstruction("saudi")).toMatch(/Saudi/);
    expect(buildReplyStyleInstruction("msa")).toMatch(/Modern Standard Arabic/);
    expect(buildReplyStyleInstruction("mirror")).toMatch(/mirror|match/i);
  });

  it("changes the grounded system prompt", () => {
    const base = {
      baseInstructions: "You help customers.",
      refusalPhrase: "I don't know.",
      chunks: [],
    };
    const saudi = buildGroundedSystemPrompt({ ...base, replyStyle: "saudi" });
    const msa = buildGroundedSystemPrompt({ ...base, replyStyle: "msa" });
    expect(saudi).not.toBe(msa);
    expect(saudi).toContain(buildReplyStyleInstruction("saudi"));
    expect(msa).toContain(buildReplyStyleInstruction("msa"));
  });

  it("adds no style line when none is set", () => {
    const prompt = buildGroundedSystemPrompt({
      baseInstructions: "x",
      refusalPhrase: "y",
      chunks: [],
    });
    expect(prompt).not.toContain("ARABIC REGISTER");
  });
});

describe("web search rule (issue #509)", () => {
  const base = {
    baseInstructions: "Be kind.",
    refusalPhrase: "I can't say.",
    chunks: [],
  };

  it("tells the model when to search and to cite page URLs", () => {
    const prompt = buildGroundedSystemPrompt({ ...base, hasWebSearch: true });
    expect(prompt).toContain("5. <context> has no answer");
    expect(prompt).toContain("WebSearch");
    expect(prompt).toContain("full URL");
    expect(prompt).toContain('respond ONLY with: "I can\'t say."');
  });

  it("numbers the rule after the action rule, and is absent by default", () => {
    expect(
      buildGroundedSystemPrompt({
        ...base,
        hasActionTools: true,
        hasWebSearch: true,
      }),
    ).toContain("6. <context> has no answer");
    expect(buildGroundedSystemPrompt(base)).not.toContain("WebSearch");
  });
});

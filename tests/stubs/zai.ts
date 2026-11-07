// Test stub for z-ai-web-dev-sdk (aliased in vitest.config.ts). The suite
// pins security/quota/tenancy behavior and must never reach a real LLM —
// any accidental AI call fails loudly instead of hanging or burning tokens.
class ZAIStub {
  static async create(): Promise<never> {
    throw new Error("[tests] z-ai-web-dev-sdk is stubbed — AI calls must not run in the regression suite");
  }

  chat = {
    completions: {
      create: async () => {
        throw new Error("[tests] AI calls are stubbed — AI calls must not run in the regression suite");
      },
    },
  };
}

export default ZAIStub;

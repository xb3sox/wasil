import { generateText } from "ai";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NodeEnv } from "@workspace/shared/constants";

import {
  OPENAI_DEFAULT_BASE_URL,
  resolveAiConfig,
  resolveEmbeddingModel,
  resolveLanguageModel,
  resolveSourceEmbeddingModel,
  validateAiConfig,
} from "../modules/ai/provider";
import {
  calculateModelCostUsd,
  isPricedModel,
} from "../modules/chat/model-gateway";
import { EmbeddingProviderError } from "../modules/core/contracts";
import { createOpenAIEmbeddingProvider } from "../modules/knowledge/embeddings";

const WORKSPACE_ID = "org_ai_provider_test";

/** Records each provider request; answers 500 so no real call is needed. */
function capture() {
  const urls: string[] = [];
  const headers: string[] = [];
  const fetchSpy = vi.fn<typeof fetch>((input, init) => {
    urls.push(String(input instanceof Request ? input.url : input));
    headers.push(new Headers(init?.headers).get("authorization") ?? "");
    return Promise.resolve(new Response("{}", { status: 500 }));
  });
  return { urls, headers, fetch: fetchSpy };
}

/** Imports a module graph fresh against the given env values. */
async function loadWithEnv<T>(
  path: string,
  values: Record<string, unknown>,
): Promise<T> {
  vi.resetModules();
  vi.doMock("../env", () => ({
    env: { TRUSTED_PROXY_PROVIDER: "none", ...values },
  }));
  return (await import(path)) as T;
}

describe("resolveAiConfig", () => {
  it("defaults to OpenAI names and the offline path without a key outside production", () => {
    const config = resolveAiConfig({ NODE_ENV: NodeEnv.DEVELOPMENT });
    expect(config).toMatchObject({
      baseURL: OPENAI_DEFAULT_BASE_URL,
      compatibleEndpoint: false,
      chatProvider: "offline",
      chatModel: "gpt-4o-mini",
      utilityModel: "gpt-4o-mini",
      embeddingProvider: "offline",
      embeddingModel: "text-embedding-3-small",
      embeddingDimensions: 1536,
    });
    expect(validateAiConfig(config)).toEqual([]);
  });

  it("goes live for both with a key, and never falls back silently in production", () => {
    expect(
      resolveAiConfig({ NODE_ENV: NodeEnv.TEST, OPENAI_API_KEY: "sk-test" }),
    ).toMatchObject({ chatProvider: "openai", embeddingProvider: "openai" });
    expect(resolveAiConfig({ NODE_ENV: NodeEnv.PRODUCTION })).toMatchObject({
      chatProvider: "unconfigured",
      embeddingProvider: "unconfigured",
    });
  });

  it("honours explicit providers, a compatible base URL and separate models", () => {
    const config = resolveAiConfig({
      NODE_ENV: NodeEnv.PRODUCTION,
      OPENAI_API_KEY: "ollama",
      AI_BASE_URL: "http://localhost:11434/v1/",
      AI_CHAT_MODEL: "qwen3:4b",
      AI_UTILITY_MODEL: "qwen2.5:3b",
      AI_EMBEDDING_PROVIDER: "offline",
      AI_EMBEDDING_DIMENSIONS: "1536",
    });
    expect(config).toMatchObject({
      baseURL: "http://localhost:11434/v1",
      compatibleEndpoint: true,
      chatProvider: "openai",
      chatModel: "qwen3:4b",
      utilityModel: "qwen2.5:3b",
      embeddingProvider: "offline",
      embeddingDimensions: 1536,
    });
    expect(validateAiConfig(config)).toEqual([]);
    // Explicit offline in production is allowed: the operator declared it.
    expect(
      resolveAiConfig({
        NODE_ENV: NodeEnv.PRODUCTION,
        AI_CHAT_PROVIDER: "offline",
      }).chatProvider,
    ).toBe("offline");
  });

  it("rejects a stored-dimension mismatch and a live provider without a key", () => {
    const mismatch = validateAiConfig(
      resolveAiConfig({
        OPENAI_API_KEY: "k",
        AI_EMBEDDING_MODEL: "qwen3-embedding:0.6b",
        AI_EMBEDDING_DIMENSIONS: 1024,
      }),
    );
    expect(mismatch).toHaveLength(1);
    expect(mismatch[0]).toMatch(/AI_EMBEDDING_DIMENSIONS=1024.*vector\(1536\)/);

    expect(
      validateAiConfig(
        resolveAiConfig({
          AI_CHAT_PROVIDER: "openai",
          AI_EMBEDDING_PROVIDER: "openai",
        }),
      ),
    ).toEqual([
      expect.stringMatching(/AI_CHAT_PROVIDER=openai needs OPENAI_API_KEY/),
      expect.stringMatching(
        /AI_EMBEDDING_PROVIDER=openai needs OPENAI_API_KEY/,
      ),
    ]);
  });

  it("keeps migrated OpenAI embedding models only on api.openai.com", () => {
    const openai = resolveAiConfig({ OPENAI_API_KEY: "k" });
    const local = resolveAiConfig({
      OPENAI_API_KEY: "k",
      AI_BASE_URL: "http://localhost:11434/v1",
      AI_EMBEDDING_MODEL: "local-1536",
    });
    expect(resolveSourceEmbeddingModel("text-embedding-3-large", openai)).toBe(
      "text-embedding-3-large",
    );
    expect(resolveSourceEmbeddingModel("text-embedding-3-small", local)).toBe(
      "local-1536",
    );
    expect(resolveSourceEmbeddingModel("text-embedding-3-large", local)).toBe(
      "local-1536",
    );
    expect(resolveSourceEmbeddingModel(null, openai)).toBe(
      "text-embedding-3-small",
    );
  });
});

describe("provider factory requests", () => {
  it("sends chat to Chat Completions at a compatible base URL with the key", async () => {
    const spy = capture();
    const config = resolveAiConfig({
      OPENAI_API_KEY: "local-key",
      AI_BASE_URL: "http://localhost:11434/v1",
    });
    await expect(
      generateText({
        model: resolveLanguageModel("qwen3:4b", config, { fetch: spy.fetch }),
        prompt: "hi",
        maxRetries: 0,
      }),
    ).rejects.toBeInstanceOf(Error);
    expect(spy.urls).toEqual(["http://localhost:11434/v1/chat/completions"]);
    expect(spy.headers).toEqual(["Bearer local-key"]);
  });

  it("keeps the Responses API on OpenAI itself", async () => {
    const spy = capture();
    const config = resolveAiConfig({ OPENAI_API_KEY: "sk-test" });
    await expect(
      generateText({
        model: resolveLanguageModel("gpt-4o-mini", config, {
          fetch: spy.fetch,
        }),
        prompt: "hi",
        maxRetries: 0,
      }),
    ).rejects.toBeInstanceOf(Error);
    expect(spy.urls).toEqual([`${OPENAI_DEFAULT_BASE_URL}/responses`]);
  });

  it("sends embeddings to the configured base URL", async () => {
    const spy = capture();
    const config = resolveAiConfig({
      OPENAI_API_KEY: "k",
      AI_BASE_URL: "https://gateway.example/v1",
    });
    const model = resolveEmbeddingModel("local-1536", config, {
      fetch: spy.fetch,
    });
    if (typeof model === "string") throw new Error("expected a model object");
    await expect(
      model.doEmbed({ values: ["hello"], abortSignal: undefined }),
    ).rejects.toBeInstanceOf(Error);
    expect(spy.urls).toEqual(["https://gateway.example/v1/embeddings"]);
  });
});

describe("embedding dimension safety", () => {
  it("never stores a wrong-sized vector and sends `dimensions` only to text-embedding-3", async () => {
    const calls: Array<{ providerOptions?: unknown }> = [];
    const provider = createOpenAIEmbeddingProvider("local-model", 1536, {
      embedManyFn: (options) => {
        calls.push({ providerOptions: options.providerOptions });
        return Promise.resolve({ embeddings: [[0.1, 0.2, 0.3]] });
      },
    });
    await expect(
      provider.generateEmbeddings({
        workspaceId: WORKSPACE_ID,
        texts: ["hello"],
      }),
    ).rejects.toThrow(EmbeddingProviderError);
    expect(calls).toEqual([{ providerOptions: undefined }]);
  });
});

describe("unknown-model metering", () => {
  it("records unknown models at cost 0 instead of guessing a price", () => {
    expect(isPricedModel("qwen3:4b-instruct-2507-q4_K_M")).toBe(false);
    expect(
      calculateModelCostUsd("qwen3:4b-instruct-2507-q4_K_M", 1000, 500),
    ).toBe(0);
    expect(isPricedModel("gpt-4o-mini")).toBe(true);
    expect(calculateModelCostUsd("gpt-4o-mini", 1000, 500)).toBe(0.00045);
  });
});

describe("startup and production behaviour", () => {
  afterEach(() => {
    vi.doUnmock("../env");
    vi.resetModules();
  });

  it("refuses to start with an embedding model of another dimension", async () => {
    await expect(
      loadWithEnv("../modules/ai/provider", {
        NODE_ENV: NodeEnv.PRODUCTION,
        OPENAI_API_KEY: "k",
        AI_EMBEDDING_MODEL: "qwen3-embedding:0.6b",
        AI_EMBEDDING_DIMENSIONS: 1024,
      }),
    ).rejects.toThrow(/Invalid AI provider configuration[\s\S]*vector\(1536\)/);
  });

  it("answers a translated 503 instead of a canned reply in production without a provider", async () => {
    const gateway = await loadWithEnv<
      typeof import("../modules/chat/model-gateway")
    >("../modules/chat/model-gateway", { NODE_ENV: NodeEnv.PRODUCTION });
    let thrown: unknown;
    try {
      gateway.createDefaultModelGateway();
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toMatchObject({
      status: 503,
      code: "common:error.assistantNotConfigured",
    });

    const embeddings = await import("../modules/knowledge/embeddings");
    await expect(
      embeddings.createDefaultEmbeddingProvider().generateEmbeddings({
        workspaceId: WORKSPACE_ID,
        texts: ["hello"],
      }),
    ).rejects.toThrow(/No embedding provider is configured/);
  });

  it("stops a chat turn before anything is stored", async () => {
    const service = await loadWithEnv<typeof import("../modules/chat/service")>(
      "../modules/chat/service",
      { NODE_ENV: NodeEnv.PRODUCTION },
    );
    await expect(
      service.executeGroundedChatTurn({
        // Never read: the check runs before the agent or database is touched.
        foundAgent: {} as never,
        workspaceId: WORKSPACE_ID,
        visitorId: "v",
        channel: "widget",
        messages: [{ role: "user", content: "hello" }],
      }),
    ).rejects.toMatchObject({
      status: 503,
      code: "common:error.assistantNotConfigured",
    });
  }, 60_000);

  it("keeps the deterministic gateway in development without a key", async () => {
    const gateway = await loadWithEnv<
      typeof import("../modules/chat/model-gateway")
    >("../modules/chat/model-gateway", { NODE_ENV: NodeEnv.DEVELOPMENT });
    const stream = await gateway.createDefaultModelGateway().streamText({
      workspaceId: WORKSPACE_ID,
      agentId: "agt_x",
      model: "gpt-4o-mini",
      temperature: 0.2,
      maxTokens: 100,
      systemInstructions: "none",
      messages: [{ role: "user", content: "hi" }],
    });
    let text = "";
    for await (const delta of stream.textStream) text += delta;
    expect(text).toBe("I could not verify that from the available sources.");
  });
});

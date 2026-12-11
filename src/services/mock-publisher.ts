import type { Platform } from "@prisma/client";

export class MockProviderTransientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MockProviderTransientError";
  }
}

export interface MockPublishInput {
  postId: string;
  platform: Platform;
  caption: string;
  hashtags: string[];
  cta: string;
  attempt: number;
  simulateFailure?: boolean;
}

export interface MockPublishResult {
  provider: "MOCK_FACEBOOK_GRAPH_API" | "MOCK_INSTAGRAM_GRAPH_API";
  isMock: true;
  externalPostId: string;
  publishedAt: string;
  renderedText: string;
}

export async function publishToMockProvider(input: MockPublishInput): Promise<MockPublishResult> {
  // Realistic simulated network latency
  await new Promise((resolve) => setTimeout(resolve, 350));

  if (input.simulateFailure && input.attempt === 1) {
    throw new MockProviderTransientError(
      `[MOCK ${input.platform}] Simulated 429 transient rate-limit on attempt #1 — BullMQ will retry automatically.`
    );
  }

  const prefix = input.platform === "FACEBOOK" ? "fb_mock" : "ig_mock";
  const suffix = `${input.postId.slice(-6)}_${Date.now().toString(36)}`;

  return {
    provider: input.platform === "FACEBOOK" ? "MOCK_FACEBOOK_GRAPH_API" : "MOCK_INSTAGRAM_GRAPH_API",
    isMock: true,
    externalPostId: `${prefix}_${suffix}`,
    publishedAt: new Date().toISOString(),
    renderedText: `${input.caption}\n\n${input.cta}\n\n${input.hashtags.join(" ")}`.trim(),
  };
}

import { describe, expect, it } from "vitest";
import { Platform } from "@prisma/client";
import { MockProviderTransientError, publishToMockProvider } from "@/services/mock-publisher";

describe("Mock Social Publishing Provider", () => {
  it("simulates transient failure on attempt 1 and succeeds on attempt 2", async () => {
    await expect(
      publishToMockProvider({
        postId: "post-abc",
        platform: Platform.FACEBOOK,
        caption: "Hello world",
        hashtags: ["#Test"],
        cta: "Visit us",
        attempt: 1,
        simulateFailure: true,
      })
    ).rejects.toBeInstanceOf(MockProviderTransientError);

    const res = await publishToMockProvider({
      postId: "post-abc",
      platform: Platform.FACEBOOK,
      caption: "Hello world",
      hashtags: ["#Test"],
      cta: "Visit us",
      attempt: 2,
      simulateFailure: true,
    });

    expect(res.isMock).toBe(true);
    expect(res.provider).toBe("MOCK_FACEBOOK_GRAPH_API");
    expect(res.externalPostId).toMatch(/^fb_mock_/);
  });
});

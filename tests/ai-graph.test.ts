import { describe, expect, it, vi } from "vitest";
import { GenerateInputSchema, runSocialContentGraph, type StructuredModelAdapter } from "@/services/ai-graph";

const sampleInput = {
  businessName: "GreenBean Roasters",
  businessDetails: "Small-batch specialty coffee roaster in Austin, TX. Free local delivery over $35.",
  topic: "Weekend Ethiopian Roast",
  targetAudience: "Austin coffee lovers",
  tone: "Warm",
  platforms: ["FACEBOOK", "INSTAGRAM"] as Array<"FACEBOOK" | "INSTAGRAM">,
};

describe("LangGraph AI Content & Claim Validation Pipeline", () => {
  it("passes directly when generated claims are grounded in business details", async () => {
    const adapter: StructuredModelAdapter = {
      generate: vi.fn().mockResolvedValue({
        caption: "Fresh Ethiopian beans roasted in Austin! Free local delivery over $35.",
        hashtags: ["AustinCoffee", "#SingleOrigin"],
        cta: "Order today for Austin delivery.",
        claimsMade: ["Roasted in Austin", "Free local delivery over $35"],
      }),
      validate: vi.fn().mockResolvedValue({
        isGrounded: true,
        unsupportedClaims: [],
      }),
    };

    const result = await runSocialContentGraph(sampleInput, adapter);

    expect(result.isGrounded).toBe(true);
    expect(result.claimWarnings).toEqual([]);
    expect(result.repairAttempts).toBe(0);
    expect(result.hashtags).toEqual(["#AustinCoffee", "#SingleOrigin"]);
    expect(adapter.generate).toHaveBeenCalledTimes(1);
    expect(adapter.validate).toHaveBeenCalledTimes(1);
  });

  it("triggers conditional repair node when unsupported claims are detected and re-validates", async () => {
    const adapter: StructuredModelAdapter = {
      generate: vi
        .fn()
        .mockResolvedValueOnce({
          caption: "Get 50% off our award-winning Austin coffee today!",
          hashtags: ["#Coffee"],
          cta: "Claim 50% off now.",
          claimsMade: ["50% off", "award-winning"],
        })
        .mockResolvedValueOnce({
          caption: "Enjoy fresh small-batch Austin coffee roasted this week!",
          hashtags: ["#Coffee", "#Austin"],
          cta: "Order over $35 for free local delivery.",
          claimsMade: ["Small-batch Austin coffee", "Free local delivery over $35"],
        }),
      validate: vi
        .fn()
        .mockResolvedValueOnce({
          isGrounded: false,
          unsupportedClaims: [
            { claim: "50% off", reason: "No 50% discount is mentioned in business details." },
          ],
        })
        .mockResolvedValueOnce({
          isGrounded: true,
          unsupportedClaims: [],
        }),
    };

    const result = await runSocialContentGraph(sampleInput, adapter);

    expect(result.repairAttempts).toBe(1);
    expect(result.isGrounded).toBe(true);
    expect(result.claimWarnings).toEqual([]);
    expect(adapter.generate).toHaveBeenCalledTimes(2);
    expect(adapter.validate).toHaveBeenCalledTimes(2);
  });

  it("retains claimWarnings if unsupported claims persist after max repair attempts", async () => {
    const adapter: StructuredModelAdapter = {
      generate: vi.fn().mockResolvedValue({
        caption: "World's #1 certified organic coffee!",
        hashtags: ["#Coffee", "#Best"],
        cta: "Shop now!",
        claimsMade: ["World's #1", "certified organic"],
      }),
      validate: vi.fn().mockResolvedValue({
        isGrounded: false,
        unsupportedClaims: [
          { claim: "World's #1", reason: "Unsubstantiated superlative." },
        ],
      }),
    };

    const result = await runSocialContentGraph(sampleInput, adapter);

    expect(result.repairAttempts).toBe(1);
    expect(result.isGrounded).toBe(false);
    expect(result.claimWarnings).toHaveLength(1);
  });

  it("validates API input schema via Zod", () => {
    const invalid = GenerateInputSchema.safeParse({
      businessName: "A",
      businessDetails: "short",
      topic: "x",
      targetAudience: "y",
      tone: "z",
      platforms: [],
    });
    expect(invalid.success).toBe(false);
  });
});

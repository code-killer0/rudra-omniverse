import { describe, expect, it, vi } from "vitest";
import { AIMessage } from "@langchain/core/messages";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import {
  buildViralOptimizerGraph,
  runViralOptimizerGraph,
  type ViralModelAdapter,
  type ViralOptimizerInput,
} from "@/services/viral-graph";

const sampleInput: ViralOptimizerInput = {
  businessName: "MAYA AI",
  businessDetails: "AI-powered voice workforce platform for customer support with seamless human escalation.",
  topic: "AI Voice Agents for Startups",
  targetAudience: "Startup founders",
  tone: "Conversational & confident",
  currentCaption: "MAYA AI automates customer support with AI voice agents.",
  currentCta: "Learn more about MAYA AI.",
  currentHashtags: ["#VoiceAI", "#CustomerSupport"],
  platforms: ["FACEBOOK", "INSTAGRAM"],
};

describe("LangGraph Viral Optimizer (Tool Calling + FB/IG Split + Claim Check)", () => {
  it("invokes search tool via ToolNode, generates distinct FB & IG variants, and validates claims", async () => {
    const fakeSearchTool = tool(
      async ({ query }: { query: string }) =>
        JSON.stringify([
          { title: `Viral thread on ${query}`, source: "HN", engagementHint: "120 points" },
        ]),
      {
        name: "search_viral_domain_trends",
        description: "Mock trend tool",
        schema: z.object({ query: z.string() }),
      }
    );

    const researchInvoke = vi
      .fn()
      .mockResolvedValueOnce(
        new AIMessage({
          content: "",
          tool_calls: [
            {
              id: "call_1",
              name: "search_viral_domain_trends",
              args: { query: "AI voice agents customer support" },
            },
          ],
        })
      )
      .mockResolvedValueOnce(
        new AIMessage("Top viral hooks focus on eliminating repetitive hold queues while keeping human escalation.")
      );

    const adapter: ViralModelAdapter = {
      researchInvoke,
      rewrite: vi.fn().mockResolvedValue({
        viralInsights: {
          summary: "High-performing posts open with customer frustration and highlight human handoff.",
          hooksApplied: ["Relatable pain opener", "Human-in-the-loop contrast"],
          sources: [{ title: "Viral thread on AI voice agents customer support" }],
        },
        facebook: {
          caption: "Founders: tired of repetitive support queues? MAYA AI handles customer calls naturally and escalates to humans when needed.",
          cta: "See how MAYA AI supports your team.",
          hashtags: ["StartupSupport", "VoiceAI"],
          claimsMade: ["Handles customer calls naturally", "Escalates to humans when needed"],
        },
        instagram: {
          caption: "Stop losing callers to hold music.\n\nMAYA AI answers naturally.\nEscalates to humans fast.",
          cta: "Save this for your CX stack.",
          hashtags: ["#VoiceAI", "#Founders", "#CXAutomation", "#AIWorkforce", "#Startups"],
          claimsMade: ["Answers naturally", "Escalates to humans"],
        },
      }),
      validate: vi.fn().mockResolvedValue({
        isGrounded: true,
        unsupportedClaims: [],
      }),
    };

    const graph = buildViralOptimizerGraph(adapter, [fakeSearchTool]);
    const res = await graph.invoke({ input: sampleInput });

    expect(researchInvoke).toHaveBeenCalledTimes(2);
    expect(res.isGrounded).toBe(true);
    expect(res.rewritten?.facebook.caption).not.toBe(res.rewritten?.instagram.caption);
    expect(res.rewritten?.viralInsights.sources).toHaveLength(1);
    expect(adapter.validate).toHaveBeenCalledTimes(2);
  });

  it("repairs unsupported claims leaked into viral variants", async () => {
    const adapter: ViralModelAdapter = {
      researchInvoke: vi.fn().mockResolvedValue(new AIMessage("Viral angle: bold savings hooks.")),
      rewrite: vi
        .fn()
        .mockResolvedValueOnce({
          viralInsights: {
            summary: "Bold stats perform well.",
            hooksApplied: ["Stat opener"],
            sources: [{ title: "Benchmark article" }],
          },
          facebook: {
            caption: "Cut support costs by 90% overnight with MAYA AI!",
            cta: "Try it today.",
            hashtags: ["#VoiceAI", "#CX"],
            claimsMade: ["Cut support costs by 90% overnight"],
          },
          instagram: {
            caption: "MAYA AI automates customer conversations and escalates to humans.",
            cta: "Learn more.",
            hashtags: ["#VoiceAI", "#AI"],
            claimsMade: ["Automates customer conversations"],
          },
        })
        .mockResolvedValueOnce({
          viralInsights: {
            summary: "Value-focused framing without unverified percentages.",
            hooksApplied: ["Pain point hook"],
            sources: [{ title: "Benchmark article" }],
          },
          facebook: {
            caption: "Scale customer support without repetitive manual workloads using MAYA AI voice agents.",
            cta: "Explore MAYA AI.",
            hashtags: ["#VoiceAI", "#CX"],
            claimsMade: ["Scale customer support without repetitive manual workloads"],
          },
          instagram: {
            caption: "Natural AI voice agents with seamless human escalation.",
            cta: "Discover MAYA AI.",
            hashtags: ["#VoiceAI", "#AI"],
            claimsMade: ["Natural AI voice agents", "Seamless human escalation"],
          },
        }),
      validate: vi
        .fn()
        .mockResolvedValueOnce({
          isGrounded: false,
          unsupportedClaims: [{ claim: "90% overnight", reason: "Not in business details" }],
        })
        .mockResolvedValueOnce({ isGrounded: true, unsupportedClaims: [] })
        .mockResolvedValueOnce({ isGrounded: true, unsupportedClaims: [] })
        .mockResolvedValueOnce({ isGrounded: true, unsupportedClaims: [] }),
    };

    const result = await runViralOptimizerGraph(sampleInput, adapter);

    expect(result.repairAttempts).toBe(1);
    expect(result.isGrounded).toBe(true);
    expect(result.platformVariants.FACEBOOK.hashtags).toEqual(["#VoiceAI", "#CX"]);
    expect(result.platformVariants.INSTAGRAM.caption).not.toBe(result.platformVariants.FACEBOOK.caption);
  });
});

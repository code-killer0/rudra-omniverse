import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { ToolNode, toolsCondition } from "@langchain/langgraph/prebuilt";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage, type BaseMessage, HumanMessage, SystemMessage } from "@langchain/core/messages";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { AppError } from "@/lib/utils";
import {
  captureTraceId,
  ClaimValidationSchema,
  type ClaimWarning,
  createDefaultChatModel,
} from "./ai-graph";

export interface ViralTrendItem {
  title: string;
  source: string;
  engagementHint: string;
  url?: string;
}

export const PlatformVariantSchema = z.object({
  caption: z.string(),
  cta: z.string(),
  hashtags: z.array(z.string()).min(2).max(10),
  claimsMade: z.array(z.string()),
});

export type PlatformVariant = z.infer<typeof PlatformVariantSchema>;

export const ViralRewriteOutputSchema = z.object({
  viralInsights: z.object({
    summary: z.string().describe("Concise explanation of why the 5-10 researched examples perform well."),
    hooksApplied: z.array(z.string()).min(2).max(6).describe("Specific virality mechanics applied."),
    sources: z
      .array(
        z.object({
          title: z.string(),
          url: z.string().optional(),
        })
      )
      .max(10),
  }),
  facebook: PlatformVariantSchema.describe(
    "Facebook-tailored viral post: conversational storytelling, relatable tension, share/comment prompt CTA, 2-4 hashtags."
  ),
  instagram: PlatformVariantSchema.describe(
    "Instagram-tailored viral post: thumb-stopping first line, punchy line breaks, save/share CTA, 5-8 niche trending hashtags."
  ),
});

export type ViralInsights = z.infer<typeof ViralRewriteOutputSchema>["viralInsights"];

export interface ViralOptimizerInput {
  businessName: string;
  businessDetails: string;
  topic: string;
  targetAudience: string;
  tone: string;
  currentCaption: string;
  currentCta: string;
  currentHashtags: string[];
  platforms: Array<"FACEBOOK" | "INSTAGRAM">;
}

/**
 * Searches 5-10 real internet trend/viral examples for a niche.
 * Uses Tavily when TAVILY_API_KEY is configured, otherwise queries Google News RSS + Hacker News Algolia.
 */
export async function fetchDomainViralTrends(query: string): Promise<ViralTrendItem[]> {
  const tavilyKey = process.env.TAVILY_API_KEY;
  if (tavilyKey) {
    try {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          api_key: tavilyKey,
          query,
          max_results: 8,
          search_depth: "basic",
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: Array<{ title?: string; url?: string; content?: string }>;
        };
        const items = (data.results ?? []).slice(0, 8).map((r) => ({
          title: r.title || "Untitled trend",
          source: "Tavily Web Search",
          engagementHint: (r.content || "").slice(0, 180),
          url: r.url,
        }));
        if (items.length > 0) return items;
      }
    } catch {
      // fall through to zero-key public sources
    }
  }

  const encoded = encodeURIComponent(query);
  const [gnewsRes, hnRes] = await Promise.allSettled([
    fetch(`https://news.google.com/rss/search?q=${encoded}&hl=en-US&gl=US&ceid=US:en`, {
      signal: AbortSignal.timeout(6000),
    }).then((r) => (r.ok ? r.text() : "")),
    fetch(`https://hn.algolia.com/api/v1/search?query=${encoded}&tags=story&hitsPerPage=6`, {
      signal: AbortSignal.timeout(6000),
    }).then((r) => (r.ok ? r.json() : { hits: [] })),
  ]);

  const results: ViralTrendItem[] = [];

  if (gnewsRes.status === "fulfilled" && gnewsRes.value) {
    const matches = [
      ...gnewsRes.value.matchAll(
        /<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>[\s\S]*?<\/item>/g
      ),
    ];
    for (const m of matches.slice(0, 6)) {
      results.push({
        title: m[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim(),
        source: "Google News Trends",
        engagementHint: "Trending domain headline / viral framing angle",
        url: m[2].trim(),
      });
    }
  }

  if (hnRes.status === "fulfilled") {
    const hits =
      (hnRes.value as {
        hits?: Array<{ title?: string; points?: number; num_comments?: number; url?: string }>;
      }).hits ?? [];
    for (const h of hits.slice(0, 5)) {
      if (!h.title) continue;
      results.push({
        title: h.title,
        source: "Hacker News",
        engagementHint: `${h.points ?? 0} points · ${h.num_comments ?? 0} comments`,
        url: h.url,
      });
    }
  }

  return results.slice(0, 10);
}

export const searchViralDomainTrendsTool = tool(
  async ({ query }: { query: string }) => {
    const items = await fetchDomainViralTrends(query);
    return JSON.stringify(
      items.length > 0
        ? items
        : [{ title: `General viral social hooks for ${query}`, source: "Fallback", engagementHint: "Focus on contrarian hook, relatable pain point, and clear value." }]
    );
  },
  {
    name: "search_viral_domain_trends",
    description:
      "Search the internet for 5-10 trending/viral posts, headlines, and discussions in a business domain to analyze why they perform well.",
    schema: z.object({
      query: z.string().describe("Concise domain & topic search query, e.g. 'AI voice agents customer support viral'"),
    }),
  }
);

const ViralGraphState = Annotation.Root({
  input: Annotation<ViralOptimizerInput>(),
  messages: Annotation<BaseMessage[]>({
    reducer: (prev, next) => prev.concat(next),
    default: () => [],
  }),
  toolRounds: Annotation<number>({
    reducer: (_, next) => next,
    default: () => 0,
  }),
  rewritten: Annotation<z.infer<typeof ViralRewriteOutputSchema> | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  claimWarnings: Annotation<ClaimWarning[]>({
    reducer: (_, next) => next,
    default: () => [],
  }),
  isGrounded: Annotation<boolean>({
    reducer: (_, next) => next,
    default: () => true,
  }),
  repairAttempts: Annotation<number>({
    reducer: (_, next) => next,
    default: () => 0,
  }),
  langsmithTraceId: Annotation<string | null>({
    reducer: (prev, next) => next ?? prev,
    default: () => null,
  }),
});

export interface ViralModelAdapter {
  researchInvoke: (messages: BaseMessage[]) => Promise<AIMessage>;
  rewrite: (
    input: ViralOptimizerInput,
    researchNotes: string,
    repairFeedback?: ClaimWarning[]
  ) => Promise<z.infer<typeof ViralRewriteOutputSchema>>;
  validate: (
    businessDetails: string,
    draft: { caption: string; cta: string; claimsMade: string[] }
  ) => Promise<z.infer<typeof ClaimValidationSchema>>;
}

function createDefaultViralAdapter(model: BaseChatModel): ViralModelAdapter {
  if (!model.bindTools) {
    throw new AppError("Configured chat model does not support tool calling", 500);
  }
  const researchModel = model.bindTools([searchViralDomainTrendsTool]);
  const rewriter = model.withStructuredOutput(ViralRewriteOutputSchema);
  const validator = model.withStructuredOutput(ClaimValidationSchema);

  return {
    async researchInvoke(messages) {
      return (await researchModel.invoke(messages)) as AIMessage;
    },

    async rewrite(input, researchNotes, repairFeedback) {
      const repairNote = repairFeedback?.length
        ? `\n\nPREVIOUS REWRITE HAD UNSUPPORTED CLAIMS. Remove or replace them without inventing facts:\n${repairFeedback
            .map((w) => `- "${w.claim}": ${w.reason}`)
            .join("\n")}`
        : "";

      return rewriter.invoke([
        new SystemMessage(
          "You are a viral social growth strategist. Transform the user's draft into TWO distinct, high-performing posts—one tailored specifically for Facebook and one for Instagram—inspired by the virality mechanics discovered from the internet examples. STRICT RULE: Borrow only hooks, structure, emotional angles, and hashtag style. NEVER borrow competitor metrics, prices, discounts, awards, or unverified claims not present in Business Details."
        ),
        new HumanMessage(
          `Business Name: ${input.businessName}
Business Details (STRICT fact source of truth): ${input.businessDetails}
Topic: ${input.topic}
Target Audience: ${input.targetAudience}
Preferred Tone: ${input.tone}

Current Draft:
Caption: ${input.currentCaption}
CTA: ${input.currentCta}
Hashtags: ${input.currentHashtags.join(" ")}

Researched Viral Domain Insights (5-10 examples):
${researchNotes}${repairNote}`
        ),
      ]);
    },

    async validate(businessDetails, draft) {
      return validator.invoke([
        new SystemMessage(
          "You are a strict compliance fact-checker. Compare this social media post against Business Details. Flag ANY factual claim, percentage, price, discount, or credential not explicitly supported by Business Details."
        ),
        new HumanMessage(
          `Business Details:\n${businessDetails}\n\nCaption: ${draft.caption}\nCTA: ${draft.cta}\nClaims: ${JSON.stringify(draft.claimsMade)}`
        ),
      ]);
    },
  };
}

export function buildViralOptimizerGraph(
  adapter: ViralModelAdapter,
  tools = [searchViralDomainTrendsTool]
) {
  const toolNode = new ToolNode(tools);

  const researchAgentNode = async (state: typeof ViralGraphState.State) => {
    const initialMessages =
      state.messages.length > 0
        ? state.messages
        : [
            new SystemMessage(
              "You are a social media trend researcher. Call `search_viral_domain_trends` with a concise query for the user's domain and topic to gather 5-10 top/viral examples, then summarize why they went viral (hooks, triggers, formats, hashtags)."
            ),
            new HumanMessage(
              `Domain/Business: ${state.input.businessName}\nTopic: ${state.input.topic}\nAudience: ${state.input.targetAudience}`
            ),
          ];

    const response = await adapter.researchInvoke(initialMessages);
    return {
      messages: state.messages.length === 0 ? [...initialMessages, response] : [response],
      toolRounds: state.toolRounds + (response.tool_calls?.length ? 1 : 0),
      langsmithTraceId: captureTraceId(),
    };
  };

  const routeResearch = (state: typeof ViralGraphState.State) => {
    const last = state.messages[state.messages.length - 1];
    if (state.toolRounds <= 2 && last && toolsCondition([last]) === "tools") {
      return "tools";
    }
    return "viral_rewrite";
  };

  const viralRewriteNode = async (state: typeof ViralGraphState.State) => {
    const lastText = state.messages
      .slice(-3)
      .map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content)))
      .join("\n");

    const rewritten = await adapter.rewrite(
      state.input,
      lastText,
      state.repairAttempts > 0 ? state.claimWarnings : undefined
    );

    return {
      rewritten,
      repairAttempts: state.repairAttempts + (state.claimWarnings.length > 0 ? 1 : 0),
      langsmithTraceId: captureTraceId(),
    };
  };

  const validateClaimsNode = async (state: typeof ViralGraphState.State) => {
    if (!state.rewritten) {
      throw new AppError("Viral graph missing rewritten variants", 500);
    }

    const [fbCheck, igCheck] = await Promise.all([
      adapter.validate(state.input.businessDetails, state.rewritten.facebook),
      adapter.validate(state.input.businessDetails, state.rewritten.instagram),
    ]);

    const warnings: ClaimWarning[] = [
      ...(fbCheck.unsupportedClaims ?? []).map((w) => ({
        claim: `[FACEBOOK] ${w.claim}`,
        reason: w.reason,
      })),
      ...(igCheck.unsupportedClaims ?? []).map((w) => ({
        claim: `[INSTAGRAM] ${w.claim}`,
        reason: w.reason,
      })),
    ];

    return {
      isGrounded: fbCheck.isGrounded && igCheck.isGrounded && warnings.length === 0,
      claimWarnings: warnings,
      langsmithTraceId: captureTraceId(),
    };
  };

  const routeAfterValidation = (state: typeof ViralGraphState.State) => {
    if (!state.isGrounded && state.claimWarnings.length > 0 && state.repairAttempts < 1) {
      return "viral_rewrite";
    }
    return END;
  };

  return new StateGraph(ViralGraphState)
    .addNode("research_agent", researchAgentNode)
    .addNode("tools", toolNode)
    .addNode("viral_rewrite", viralRewriteNode)
    .addNode("validate_claims", validateClaimsNode)
    .addEdge(START, "research_agent")
    .addConditionalEdges("research_agent", routeResearch, ["tools", "viral_rewrite"])
    .addEdge("tools", "research_agent")
    .addEdge("viral_rewrite", "validate_claims")
    .addConditionalEdges("validate_claims", routeAfterValidation, ["viral_rewrite", END])
    .compile();
}

function normalizeHashtags(tags: string[]): string[] {
  return tags.map((t) => (t.startsWith("#") ? t : `#${t}`));
}

export async function runViralOptimizerGraph(
  input: ViralOptimizerInput,
  adapterOverride?: ViralModelAdapter
) {
  const adapter = adapterOverride ?? createDefaultViralAdapter(createDefaultChatModel());
  const graph = buildViralOptimizerGraph(adapter);
  const result = await graph.invoke({ input });

  if (!result.rewritten) {
    throw new AppError("Viral optimizer failed to generate platform variants", 500);
  }

  const facebook: PlatformVariant = {
    ...result.rewritten.facebook,
    hashtags: normalizeHashtags(result.rewritten.facebook.hashtags),
  };
  const instagram: PlatformVariant = {
    ...result.rewritten.instagram,
    hashtags: normalizeHashtags(result.rewritten.instagram.hashtags),
  };

  return {
    viralInsights: result.rewritten.viralInsights,
    platformVariants: {
      FACEBOOK: facebook,
      INSTAGRAM: instagram,
    },
    isGrounded: result.isGrounded,
    claimWarnings: result.claimWarnings,
    repairAttempts: result.repairAttempts,
    langsmithTraceId: result.langsmithTraceId,
  };
}

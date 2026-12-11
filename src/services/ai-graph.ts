import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOpenAI } from "@langchain/openai";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { getCurrentRunTree } from "langsmith/traceable";
import { z } from "zod";
import { env } from "@/lib/env";
import { AppError } from "@/lib/utils";

// ~100K tokens (~400K chars) upper bound aligned with modern LLM context windows
export const MAX_LLM_CONTEXT_CHARS = 400_000;

export const GenerateInputSchema = z.object({
  businessName: z.string().trim().min(2).max(MAX_LLM_CONTEXT_CHARS),
  businessDetails: z.string().trim().min(10).max(MAX_LLM_CONTEXT_CHARS),
  topic: z.string().trim().min(3).max(MAX_LLM_CONTEXT_CHARS),
  targetAudience: z.string().trim().min(2).max(MAX_LLM_CONTEXT_CHARS),
  tone: z.string().trim().min(2).max(MAX_LLM_CONTEXT_CHARS),
  platforms: z.array(z.enum(["FACEBOOK", "INSTAGRAM"])).min(1),
});

export type GenerateInput = z.infer<typeof GenerateInputSchema>;

export const GeneratedPostSchema = z.object({
  caption: z.string().describe("Engaging social media post body tailored to the platforms and tone."),
  hashtags: z.array(z.string()).min(2).max(8).describe("Relevant hashtags starting with #."),
  cta: z.string().describe("Clear call-to-action aligned strictly with the business details."),
  claimsMade: z
    .array(z.string())
    .describe("List every concrete factual claim, offer, price, metric, or guarantee made in the caption or CTA."),
});

export const ClaimValidationSchema = z.object({
  isGrounded: z
    .boolean()
    .describe("True ONLY if every factual claim in the caption, CTA, and claimsMade is explicitly supported by businessDetails."),
  unsupportedClaims: z
    .array(
      z.object({
        claim: z.string(),
        reason: z.string(),
      })
    )
    .describe("Any claims not explicitly backed by the provided businessDetails."),
});

export type ClaimWarning = z.infer<typeof ClaimValidationSchema>["unsupportedClaims"][number];

const SocialGraphState = Annotation.Root({
  input: Annotation<GenerateInput>(),
  generated: Annotation<z.infer<typeof GeneratedPostSchema> | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  validation: Annotation<z.infer<typeof ClaimValidationSchema> | null>({
    reducer: (_, next) => next,
    default: () => null,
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

export interface StructuredModelAdapter {
  generate: (input: GenerateInput, repairFeedback?: ClaimWarning[]) => Promise<z.infer<typeof GeneratedPostSchema>>;
  validate: (
    businessDetails: string,
    draft: { caption: string; cta: string; claimsMade: string[] }
  ) => Promise<z.infer<typeof ClaimValidationSchema>>;
}

export function createDefaultChatModel(): BaseChatModel {
  if (env.AI_PROVIDER === "openai") {
    if (!env.OPENAI_API_KEY) {
      throw new AppError("OPENAI_API_KEY is not configured in environment variables.", 400);
    }
    return new ChatOpenAI({
      apiKey: env.OPENAI_API_KEY,
      model: env.AI_MODEL || "gpt-4o-mini",
      temperature: 0.4,
    });
  }

  if (!env.GOOGLE_GENERATIVE_AI_API_KEY) {
    throw new AppError(
      "GOOGLE_GENERATIVE_AI_API_KEY is not configured. Add it to .env or switch AI_PROVIDER=openai.",
      400
    );
  }
  return new ChatGoogleGenerativeAI({
    apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY,
    model: env.AI_MODEL || "gemini-3.5-flash-lite",
    temperature: 0.4,
    maxRetries: 3,
  });
}

function createLangChainAdapter(model: BaseChatModel): StructuredModelAdapter {
  const generator = model.withStructuredOutput(GeneratedPostSchema);
  const validator = model.withStructuredOutput(ClaimValidationSchema);

  return {
    async generate(input, repairFeedback) {
      const repairNote = repairFeedback?.length
        ? `\n\nPREVIOUS DRAFT HAD UNSUPPORTED CLAIMS. Remove or rewrite these without inventing facts:\n${repairFeedback
            .map((w) => `- "${w.claim}": ${w.reason}`)
            .join("\n")}`
        : "";

      return generator.invoke([
        new SystemMessage(
          "You are a senior social media copywriter. Write high-converting posts for Facebook/Instagram. STRICT RULE: Never invent discounts, percentages, prices, awards, certifications, delivery terms, or guarantees that are not explicitly present in the provided Business Details."
        ),
        new HumanMessage(
          `Business Name: ${input.businessName}
Business Details (source of truth): ${input.businessDetails}
Topic: ${input.topic}
Target Audience: ${input.targetAudience}
Preferred Tone: ${input.tone}
Target Platforms: ${input.platforms.join(", ")}${repairNote}`
        ),
      ]);
    },

    async validate(businessDetails, draft) {
      return validator.invoke([
        new SystemMessage(
          "You are a strict compliance fact-checker. Compare the generated social media post against the Business Details source of truth. Flag ANY factual claim, discount, price, metric, guarantee, or credential not explicitly supported by Business Details. General marketing phrasing or tone without factual assertions is allowed."
        ),
        new HumanMessage(
          `Business Details (source of truth):
${businessDetails}

Caption: ${draft.caption}
CTA: ${draft.cta}
Extracted Claims: ${JSON.stringify(draft.claimsMade)}`
        ),
      ]);
    },
  };
}

export function captureTraceId(): string | null {
  try {
    return getCurrentRunTree(true)?.trace_id ?? null;
  } catch {
    return null;
  }
}

export function buildSocialContentGraph(adapter: StructuredModelAdapter) {
  const generateNode = async (state: typeof SocialGraphState.State) => {
    const generated = await adapter.generate(state.input);
    return {
      generated,
      langsmithTraceId: captureTraceId(),
    };
  };

  const validateClaimsNode = async (state: typeof SocialGraphState.State) => {
    if (!state.generated) {
      throw new AppError("Graph state missing generated content", 500);
    }
    const validation = await adapter.validate(state.input.businessDetails, state.generated);
    return {
      validation,
      langsmithTraceId: captureTraceId(),
    };
  };

  const repairContentNode = async (state: typeof SocialGraphState.State) => {
    const generated = await adapter.generate(state.input, state.validation?.unsupportedClaims ?? []);
    return {
      generated,
      repairAttempts: state.repairAttempts + 1,
      langsmithTraceId: captureTraceId(),
    };
  };

  const routeAfterValidation = (state: typeof SocialGraphState.State) => {
    const hasUnsupported =
      state.validation && (!state.validation.isGrounded || state.validation.unsupportedClaims.length > 0);
    if (hasUnsupported && state.repairAttempts < 1) {
      return "repair_content";
    }
    return END;
  };

  return new StateGraph(SocialGraphState)
    .addNode("generate", generateNode)
    .addNode("validate_claims", validateClaimsNode)
    .addNode("repair_content", repairContentNode)
    .addEdge(START, "generate")
    .addEdge("generate", "validate_claims")
    .addConditionalEdges("validate_claims", routeAfterValidation, ["repair_content", END])
    .addEdge("repair_content", "validate_claims")
    .compile();
}

export async function runSocialContentGraph(input: GenerateInput, adapterOverride?: StructuredModelAdapter) {
  const adapter = adapterOverride ?? createLangChainAdapter(createDefaultChatModel());
  const graph = buildSocialContentGraph(adapter);
  const result = await graph.invoke({ input });

  if (!result.generated || !result.validation) {
    throw new AppError("AI generation failed to produce structured output", 500);
  }

  const hashtags = result.generated.hashtags.map((tag) => (tag.startsWith("#") ? tag : `#${tag}`));
  const unsupported = result.validation.unsupportedClaims ?? [];

  return {
    caption: result.generated.caption,
    hashtags,
    cta: result.generated.cta,
    claimsMade: result.generated.claimsMade,
    isGrounded: result.validation.isGrounded && unsupported.length === 0,
    claimWarnings: unsupported,
    repairAttempts: result.repairAttempts,
    langsmithTraceId: result.langsmithTraceId,
  };
}

export async function verifyPostClaims(
  businessDetails: string,
  draft: { caption: string; cta: string; claimsMade?: string[] },
  adapterOverride?: StructuredModelAdapter
) {
  const adapter = adapterOverride ?? createLangChainAdapter(createDefaultChatModel());
  const validation = await adapter.validate(businessDetails, {
    caption: draft.caption,
    cta: draft.cta,
    claimsMade: draft.claimsMade ?? [],
  });
  const unsupported = validation.unsupportedClaims ?? [];
  return {
    isGrounded: validation.isGrounded && unsupported.length === 0,
    claimWarnings: unsupported,
  };
}

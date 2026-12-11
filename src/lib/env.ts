import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1).default("postgresql://postgres:postgres@localhost:5432/omniverse?schema=public"),
  REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
  JWT_SECRET: z.string().min(8).default("dev-secret-change-me-in-production-32chars"),
  AI_PROVIDER: z.enum(["gemini", "openai"]).default("gemini"),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional().default(""),
  OPENAI_API_KEY: z.string().optional().default(""),
  AI_MODEL: z.string().optional().default(""),
  LANGSMITH_TRACING: z.string().optional().default("false"),
  LANGSMITH_API_KEY: z.string().optional().default(""),
  LANGSMITH_PROJECT: z.string().optional().default("rudra-omniverse"),
  ENABLE_EMBEDDED_WORKER: z.string().optional().default("true"),
});

export const env = envSchema.parse({
  DATABASE_URL: process.env.DATABASE_URL,
  REDIS_URL: process.env.REDIS_URL,
  JWT_SECRET: process.env.JWT_SECRET,
  AI_PROVIDER: process.env.AI_PROVIDER,
  GOOGLE_GENERATIVE_AI_API_KEY: process.env.GOOGLE_GENERATIVE_AI_API_KEY,
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  AI_MODEL: process.env.AI_MODEL,
  LANGSMITH_TRACING: process.env.LANGSMITH_TRACING,
  LANGSMITH_API_KEY: process.env.LANGSMITH_API_KEY,
  LANGSMITH_PROJECT: process.env.LANGSMITH_PROJECT,
  ENABLE_EMBEDDED_WORKER: process.env.ENABLE_EMBEDDED_WORKER,
});

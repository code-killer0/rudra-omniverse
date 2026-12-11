# Omniverse Social AI — Content Generation, Approval & Publishing Workflow

A full-stack AI social media workflow application built with **Next.js (App Router, TypeScript)**, **LangGraph.js + LangChain + LangSmith**, **PostgreSQL (Prisma)**, and **BullMQ + Redis**.

## Key Features

1. **AI Content Generation & Claim Validation (LangGraph.js + LangSmith)**
   - Stateful 3-node `StateGraph` (`generate -> validate_claims -> conditional repair_content`) using Zod structured outputs (`.withStructuredOutput()`).
   - Generates social media captions, hashtags, and CTAs tailored to business details, topic, target audience, and tone.
   - Cross-checks every factual claim against user-supplied `businessDetails` to prevent unsupported claims (discounts, metrics, certifications, guarantees).
   - Supports inline editing, claim re-validation, and content regeneration.
   - Zero-boilerplate **LangSmith** tracing via environment variables (`LANGSMITH_TRACING=true`), persisting `langsmithTraceId` on generated posts.

2. **Explicit Approval System & Audit Trail**
   - Supports **Approve**, **Reject**, and **Edit** actions with reviewer notes.
   - **Strict Approval Gate**: Publishing is blocked at both the API layer (`409 Conflict`) and the BullMQ worker unless post status is explicitly `APPROVED` and claims are grounded.
   - Editing an existing post automatically resets status to `DRAFT` and logs an `ApprovalLog` entry with a content snapshot.

3. **Background Publishing, Scheduling, Retries & Idempotency (BullMQ + Redis)**
   - Targets **Facebook** and **Instagram** via a clearly labelled **Mock Publishing Provider** (`MOCK_FACEBOOK_GRAPH_API` / `MOCK_INSTAGRAM_GRAPH_API`).
   - Supports **immediate publishing** and **scheduled publishing** (`delay` in BullMQ).
   - **Automatic Retries**: Configured with 3 attempts and exponential backoff (`2000ms`), with an optional UI toggle to simulate a transient failure on attempt #1 and watch automatic recovery.
   - **3-Layer Idempotency**: Deterministic BullMQ `jobId` (`${postId}:${platform}:v${publishVersion}`), PostgreSQL `@unique` `PublishJob.idempotencyKey`, and atomic conditional status claims in the worker.

4. **Workflow Dashboard**
   - KPI summary cards: Total Posts, Scheduled Posts, Published Posts, Failed Jobs.
   - Filterable status tabs (`ALL`, `DRAFT`, `APPROVED`, `QUEUED`, `SCHEDULED`, `PROCESSING`, `PUBLISHED`, `FAILED`, `REJECTED`).
   - Audit History & BullMQ Job Details modal showing approval logs, job IDs, idempotency keys, retry counts, external mock post IDs, and errors.

---

## Demo Login Credentials

- **Email:** `demo@omniverse.ai`
- **Password:** `DemoPass123!`
- *(Includes a 1-click **Fill Demo** button on `/login`.)*

---

## Quick Start (Docker Compose — Recommended)

1. Copy `.env.example` to `.env` and add at least one AI key (`GOOGLE_GENERATIVE_AI_API_KEY` for Gemini or `OPENAI_API_KEY` for OpenAI):
   ```bash
   cp .env.example .env
   ```
2. Start PostgreSQL, Redis, and the Next.js + BullMQ worker app:
   ```bash
   docker compose up --build
   ```
3. Open `http://localhost:3000` (database schema sync and demo seed run automatically on startup).

---

## Local Development (Without Full Docker App Container)

1. Start PostgreSQL and Redis:
   ```bash
   docker compose up -d postgres redis
   ```
2. Install dependencies, push schema, and seed demo data:
   ```bash
   npm install
   cp .env.example .env
   npx prisma db push
   npm run db:seed
   ```
3. Start the dev server (BullMQ worker runs automatically via `src/instrumentation.ts`):
   ```bash
   npm run dev
   ```

---

## Automated Tests

```bash
npm test
```

Covers:
- `tests/ai-graph.test.ts` — LangGraph `StateGraph` grounded pass, conditional repair loop on unsupported claims, persistent warning reporting, and Zod input validation.
- `tests/publish-workflow.test.ts` — Approval gate enforcement, ungrounded-claim approval blocking, idempotency key deduplication, BullMQ scheduled delay enqueueing, and worker retry/failure state transitions.
- `tests/mock-publisher.test.ts` — Clearly labelled mock Facebook/Instagram provider and transient failure simulation.

---

## Free Live Deployment Guide (Render + Neon + Aiven Valkey)

1. **PostgreSQL:** Create a free database on [Neon](https://neon.tech) and copy `DATABASE_URL`.
2. **Redis / Valkey:** Create a free Valkey service on [Aiven](https://aiven.io) (BullMQ wire-compatible, no command-count limit) and copy the `rediss://` `REDIS_URL`.
3. **Web + Worker Container:** Deploy this repository on [Render](https://render.com) using the included `render.yaml` / `Dockerfile` and set `DATABASE_URL`, `REDIS_URL`, `GOOGLE_GENERATIVE_AI_API_KEY` (or `OPENAI_API_KEY`), and optional `LANGSMITH_API_KEY`.

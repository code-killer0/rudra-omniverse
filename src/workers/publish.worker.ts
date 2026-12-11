import { JobStatus, PostStatus, Prisma, type Platform } from "@prisma/client";
import { Worker } from "bullmq";
import { prisma } from "@/lib/db";
import { PUBLISH_QUEUE_NAME, type PublishJobPayload } from "@/lib/queue";
import { createRedisConnection } from "@/lib/redis";
import { publishToMockProvider, type MockPublishInput, type MockPublishResult } from "@/services/mock-publisher";

export type PublisherFn = (input: MockPublishInput) => Promise<MockPublishResult>;

export async function processPublishJob(
  payload: PublishJobPayload,
  attempt: number,
  maxAttempts = 3,
  publisher: PublisherFn = publishToMockProvider
) {
  const jobRecord = await prisma.publishJob.findUnique({
    where: { id: payload.publishJobId },
    include: { post: true },
  });

  if (!jobRecord) {
    throw new Error(`PublishJob ${payload.publishJobId} not found`);
  }

  // Idempotency guard #1: already published -> do not duplicate publish
  if (jobRecord.status === JobStatus.PUBLISHED) {
    return { skipped: true, reason: "Already published", externalPostId: jobRecord.externalPostId };
  }

  // Approval gate guard: never publish unapproved posts
  const allowedPostStates: PostStatus[] = [
    PostStatus.APPROVED,
    PostStatus.QUEUED,
    PostStatus.SCHEDULED,
    PostStatus.PROCESSING,
  ];
  if (!allowedPostStates.includes(jobRecord.post.status)) {
    throw new Error(`Post ${jobRecord.postId} is in disallowed status ${jobRecord.post.status}`);
  }

  // Idempotency guard #2: atomic transition to PROCESSING only if not already PUBLISHED/PROCESSING
  const claimed = await prisma.publishJob.updateMany({
    where: {
      id: jobRecord.id,
      status: { in: [JobStatus.QUEUED, JobStatus.SCHEDULED, JobStatus.FAILED] },
    },
    data: {
      status: JobStatus.PROCESSING,
      attempts: attempt,
      startedAt: new Date(),
    },
  });

  if (claimed.count === 0) {
    return { skipped: true, reason: "Job already claimed or published" };
  }

  await prisma.post.update({
    where: { id: jobRecord.postId },
    data: { status: PostStatus.PROCESSING },
  });

  try {
    const variants = jobRecord.post.platformVariants as Record<
      string,
      { caption?: string; hashtags?: string[]; cta?: string }
    > | null;
    const variant = variants?.[jobRecord.platform];

    const result = await publisher({
      postId: jobRecord.postId,
      platform: jobRecord.platform as Platform,
      caption: variant?.caption || jobRecord.post.caption,
      hashtags: variant?.hashtags?.length ? variant.hashtags : jobRecord.post.hashtags,
      cta: variant?.cta || jobRecord.post.cta,
      attempt,
      simulateFailure: payload.simulateFailure ?? jobRecord.simulateFailure,
    });

    await prisma.publishJob.update({
      where: { id: jobRecord.id },
      data: {
        status: JobStatus.PUBLISHED,
        completedAt: new Date(),
        externalPostId: result.externalPostId,
        providerResponse: result as unknown as Prisma.InputJsonValue,
        lastError: null,
      },
    });

    // If all sibling jobs for this post version are PUBLISHED, mark post PUBLISHED
    const remaining = await prisma.publishJob.count({
      where: {
        postId: jobRecord.postId,
        status: { not: JobStatus.PUBLISHED },
      },
    });

    if (remaining === 0) {
      await prisma.post.update({
        where: { id: jobRecord.postId },
        data: { status: PostStatus.PUBLISHED, publishedAt: new Date() },
      });
    }

    return { skipped: false, result };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown publishing error";
    const isFinalAttempt = attempt >= maxAttempts;

    await prisma.publishJob.update({
      where: { id: jobRecord.id },
      data: {
        status: isFinalAttempt ? JobStatus.FAILED : JobStatus.QUEUED,
        lastError: message,
      },
    });

    if (isFinalAttempt) {
      await prisma.post.update({
        where: { id: jobRecord.postId },
        data: { status: PostStatus.FAILED },
      });
    }

    throw err;
  }
}

const globalForWorker = globalThis as unknown as { publishWorker?: Worker<PublishJobPayload> };

export function startPublishWorker() {
  if (globalForWorker.publishWorker) {
    return globalForWorker.publishWorker;
  }

  const connection = createRedisConnection();

  const worker = new Worker<PublishJobPayload>(
    PUBLISH_QUEUE_NAME,
    async (job) => {
      const attempt = job.attemptsMade + 1;
      const maxAttempts = job.opts.attempts ?? 3;
      return processPublishJob(job.data, attempt, maxAttempts);
    },
    {
      connection,
      concurrency: 3,
    }
  );

  worker.on("completed", (job) => {
    console.log(`[BullMQ] Job ${job.id} completed`);
  });

  worker.on("failed", (job, err) => {
    console.warn(`[BullMQ] Job ${job?.id} failed (attempt ${(job?.attemptsMade ?? 0)}): ${err.message}`);
  });

  globalForWorker.publishWorker = worker;
  console.log("[BullMQ] Publish worker started.");
  return worker;
}

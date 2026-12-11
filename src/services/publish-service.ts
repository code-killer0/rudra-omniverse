import { ApprovalAction, JobStatus, Platform, PostStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getPublishQueue, type PublishJobPayload } from "@/lib/queue";
import { AppError } from "@/lib/utils";

export function buildIdempotencyKey(postId: string, platform: Platform, publishVersion: number): string {
  return `${postId}:${platform}:v${publishVersion}`;
}

export async function reviewPost(params: {
  postId: string;
  userId: string;
  action: "APPROVED" | "REJECTED";
  note?: string;
}) {
  const post = await prisma.post.findFirst({
    where: { id: params.postId, userId: params.userId },
  });
  if (!post) {
    throw new AppError("Post not found", 404);
  }

  if (post.status === PostStatus.PUBLISHED || post.status === PostStatus.PROCESSING) {
    throw new AppError(`Cannot ${params.action.toLowerCase()} a post in ${post.status} state`, 409);
  }

  if (params.action === "APPROVED" && !post.isGrounded) {
    throw new AppError(
      "Cannot approve post with unsupported business claims. Edit or regenerate the content first.",
      409
    );
  }

  const nextStatus = params.action === "APPROVED" ? PostStatus.APPROVED : PostStatus.REJECTED;

  return prisma.$transaction(async (tx) => {
    const updated = await tx.post.update({
      where: { id: post.id },
      data: { status: nextStatus },
    });

    await tx.approvalLog.create({
      data: {
        postId: post.id,
        userId: params.userId,
        action: params.action === "APPROVED" ? ApprovalAction.APPROVED : ApprovalAction.REJECTED,
        note: params.note || null,
        snapshot: {
          caption: post.caption,
          hashtags: post.hashtags,
          cta: post.cta,
          isGrounded: post.isGrounded,
        },
      },
    });

    return updated;
  });
}

export interface QueueAdapter {
  add: (
    name: string,
    payload: PublishJobPayload,
    opts: { jobId: string; delay?: number }
  ) => Promise<{ id?: string }>;
  getJob?: (jobId: string) => Promise<{ remove: () => Promise<void> } | null | undefined>;
}

async function createAndEnqueueJobs(
  params: {
    postId: string;
    platforms: Platform[];
    publishVersion: number;
    scheduledFor?: Date | null;
    simulateFailure?: boolean;
  },
  queueOverride?: QueueAdapter
) {
  const now = Date.now();
  const scheduledTime = params.scheduledFor ? params.scheduledFor.getTime() : null;
  if (scheduledTime && scheduledTime < now - 5_000) {
    throw new AppError("Scheduled time must be in the future", 400);
  }

  const delay = scheduledTime ? Math.max(0, scheduledTime - now) : 0;
  const isScheduled = delay > 1000;
  const targetPostStatus = isScheduled ? PostStatus.SCHEDULED : PostStatus.QUEUED;
  const targetJobStatus = isScheduled ? JobStatus.SCHEDULED : JobStatus.QUEUED;

  const createdJobs = await prisma.$transaction(async (tx) => {
    const jobs = [];
    for (const platform of params.platforms) {
      const idempotencyKey = buildIdempotencyKey(params.postId, platform, params.publishVersion);

      const existing = await tx.publishJob.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        throw new AppError(
          `Duplicate publish prevented for ${platform} (idempotency key: ${idempotencyKey})`,
          409
        );
      }

      const job = await tx.publishJob.create({
        data: {
          postId: params.postId,
          platform,
          idempotencyKey,
          status: targetJobStatus,
          simulateFailure: Boolean(params.simulateFailure),
          scheduledFor: isScheduled ? params.scheduledFor : null,
        },
      });
      jobs.push(job);
    }

    await tx.post.update({
      where: { id: params.postId },
      data: {
        publishVersion: params.publishVersion,
        status: targetPostStatus,
        scheduledFor: isScheduled ? params.scheduledFor : null,
      },
    });

    return jobs;
  });

  const queue = queueOverride ?? getPublishQueue();
  for (const job of createdJobs) {
    const bullJob = await queue.add(
      "publish-post",
      {
        publishJobId: job.id,
        postId: params.postId,
        platform: job.platform,
        idempotencyKey: job.idempotencyKey,
        simulateFailure: job.simulateFailure,
      },
      {
        jobId: job.idempotencyKey,
        delay,
      }
    );

    if (bullJob.id) {
      await prisma.publishJob.update({
        where: { id: job.id },
        data: { bullmqJobId: String(bullJob.id) },
      });
    }
  }

  return createdJobs;
}

export async function enqueuePostPublishing(
  params: {
    postId: string;
    userId: string;
    scheduledFor?: Date | null;
    simulateFailure?: boolean;
  },
  queueOverride?: QueueAdapter
) {
  const post = await prisma.post.findFirst({
    where: { id: params.postId, userId: params.userId },
  });

  if (!post) {
    throw new AppError("Post not found", 404);
  }

  // Strict requirement: Publishing must happen only after explicit approval
  if (post.status !== PostStatus.APPROVED) {
    throw new AppError(
      `Publishing blocked: post status is ${post.status}. Explicit APPROVED status is required.`,
      409
    );
  }

  return createAndEnqueueJobs(
    {
      postId: post.id,
      platforms: post.platforms,
      publishVersion: post.publishVersion,
      scheduledFor: params.scheduledFor,
      simulateFailure: params.simulateFailure,
    },
    queueOverride
  );
}

/**
 * Retries a FAILED post by incrementing publishVersion and re-enqueueing only
 * platforms that have not yet reached PUBLISHED (preserving idempotency).
 */
export async function retryFailedPost(
  params: {
    postId: string;
    userId: string;
    simulateFailure?: boolean;
  },
  queueOverride?: QueueAdapter
) {
  const post = await prisma.post.findFirst({
    where: { id: params.postId, userId: params.userId },
    include: { publishJobs: true },
  });

  if (!post) {
    throw new AppError("Post not found", 404);
  }
  if (post.status !== PostStatus.FAILED) {
    throw new AppError(`Only FAILED posts can be retried (current: ${post.status})`, 409);
  }

  const publishedPlatforms = new Set(
    post.publishJobs.filter((j) => j.status === JobStatus.PUBLISHED).map((j) => j.platform)
  );
  const platformsToRetry = post.platforms.filter((p) => !publishedPlatforms.has(p));
  if (platformsToRetry.length === 0) {
    throw new AppError("All target platforms are already published", 409);
  }

  return createAndEnqueueJobs(
    {
      postId: post.id,
      platforms: platformsToRetry,
      publishVersion: post.publishVersion + 1,
      simulateFailure: params.simulateFailure,
    },
    queueOverride
  );
}

/**
 * Cancels a SCHEDULED post before execution, removing pending delayed BullMQ jobs
 * and returning the post to APPROVED so it can be rescheduled or published later.
 */
export async function cancelScheduledPost(
  params: { postId: string; userId: string },
  queueOverride?: QueueAdapter
) {
  const post = await prisma.post.findFirst({
    where: { id: params.postId, userId: params.userId },
    include: { publishJobs: { where: { status: JobStatus.SCHEDULED } } },
  });

  if (!post) {
    throw new AppError("Post not found", 404);
  }
  if (post.status !== PostStatus.SCHEDULED) {
    throw new AppError(`Only SCHEDULED posts can be cancelled (current: ${post.status})`, 409);
  }

  const queue = queueOverride ?? getPublishQueue();
  for (const job of post.publishJobs) {
    try {
      const bullJob = await queue.getJob?.(job.idempotencyKey);
      if (bullJob) {
        await bullJob.remove();
      }
    } catch (err) {
      console.warn(`[Cancel] Could not remove BullMQ job ${job.idempotencyKey}:`, err);
    }
  }

  return prisma.$transaction(async (tx) => {
    await tx.publishJob.updateMany({
      where: { postId: post.id, status: JobStatus.SCHEDULED },
      data: {
        status: JobStatus.FAILED,
        lastError: "Cancelled by user prior to scheduled publish time",
      },
    });

    return tx.post.update({
      where: { id: post.id },
      data: {
        status: PostStatus.APPROVED,
        scheduledFor: null,
        publishVersion: post.publishVersion + 1,
      },
    });
  });
}

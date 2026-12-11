import { beforeEach, describe, expect, it, vi } from "vitest";
import { JobStatus, Platform, PostStatus } from "@prisma/client";

const mockPrisma = vi.hoisted(() => ({
  post: {
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  approvalLog: {
    create: vi.fn(),
  },
  publishJob: {
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    count: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: mockPrisma,
}));

import {
  buildIdempotencyKey,
  cancelScheduledPost,
  enqueuePostPublishing,
  retryFailedPost,
  reviewPost,
} from "@/services/publish-service";
import { processPublishJob } from "@/workers/publish.worker";

describe("Approval Gate, Idempotency & BullMQ Worker Lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.$transaction.mockImplementation(async (fn: (tx: typeof mockPrisma) => Promise<unknown>) =>
      fn(mockPrisma)
    );
  });

  it("blocks approval when post has unsupported business claims", async () => {
    mockPrisma.post.findFirst.mockResolvedValue({
      id: "post-1",
      userId: "user-1",
      status: PostStatus.DRAFT,
      isGrounded: false,
      caption: "50% off",
      hashtags: ["#sale"],
      cta: "Buy",
    });

    await expect(
      reviewPost({ postId: "post-1", userId: "user-1", action: "APPROVED" })
    ).rejects.toThrow(/unsupported business claims/i);
  });

  it("blocks publishing when post is not explicitly APPROVED", async () => {
    mockPrisma.post.findFirst.mockResolvedValue({
      id: "post-1",
      userId: "user-1",
      status: PostStatus.DRAFT,
      platforms: [Platform.FACEBOOK],
      publishVersion: 1,
    });

    await expect(
      enqueuePostPublishing({ postId: "post-1", userId: "user-1" })
    ).rejects.toThrow(/Explicit APPROVED status is required/i);
  });

  it("prevents duplicate publishing using idempotencyKey", async () => {
    mockPrisma.post.findFirst.mockResolvedValue({
      id: "post-1",
      userId: "user-1",
      status: PostStatus.APPROVED,
      platforms: [Platform.FACEBOOK],
      publishVersion: 1,
    });
    mockPrisma.publishJob.findUnique.mockResolvedValue({
      id: "job-existing",
      idempotencyKey: buildIdempotencyKey("post-1", Platform.FACEBOOK, 1),
    });

    await expect(
      enqueuePostPublishing({ postId: "post-1", userId: "user-1" })
    ).rejects.toThrow(/Duplicate publish prevented/i);
  });

  it("enqueues scheduled BullMQ jobs with delay and deterministic jobId", async () => {
    mockPrisma.post.findFirst.mockResolvedValue({
      id: "post-2",
      userId: "user-1",
      status: PostStatus.APPROVED,
      platforms: [Platform.FACEBOOK, Platform.INSTAGRAM],
      publishVersion: 1,
    });
    mockPrisma.publishJob.findUnique.mockResolvedValue(null);
    mockPrisma.publishJob.create.mockImplementation(async ({ data }) => ({
      id: `job-${data.platform}`,
      ...data,
    }));
    mockPrisma.post.update.mockResolvedValue({});
    mockPrisma.publishJob.update.mockResolvedValue({});

    const fakeQueue = {
      add: vi.fn().mockResolvedValue({ id: "bull-123" }),
    };

    const future = new Date(Date.now() + 120_000);
    const jobs = await enqueuePostPublishing(
      { postId: "post-2", userId: "user-1", scheduledFor: future },
      fakeQueue
    );

    expect(jobs).toHaveLength(2);
    expect(fakeQueue.add).toHaveBeenCalledTimes(2);
    const firstCallOpts = fakeQueue.add.mock.calls[0][2];
    expect(firstCallOpts.jobId).toBe("post-2:FACEBOOK:v1");
    expect(firstCallOpts.delay).toBeGreaterThan(100_000);
  });

  it("worker skips already-published jobs idempotently and handles retries cleanly", async () => {
    mockPrisma.publishJob.findUnique.mockResolvedValueOnce({
      id: "job-done",
      postId: "post-1",
      platform: Platform.FACEBOOK,
      status: JobStatus.PUBLISHED,
      externalPostId: "fb_mock_already",
      post: { status: PostStatus.PUBLISHED },
    });

    const skipped = await processPublishJob(
      {
        publishJobId: "job-done",
        postId: "post-1",
        platform: "FACEBOOK",
        idempotencyKey: "post-1:FACEBOOK:v1",
      },
      1,
      3
    );
    expect(skipped.skipped).toBe(true);

    // Transient failure on attempt 1 keeps job queued for retry, then fails permanently on attempt 3
    mockPrisma.publishJob.findUnique.mockResolvedValue({
      id: "job-retry",
      postId: "post-3",
      platform: Platform.INSTAGRAM,
      status: JobStatus.QUEUED,
      simulateFailure: true,
      post: {
        status: PostStatus.QUEUED,
        caption: "Hello",
        hashtags: ["#hi"],
        cta: "Click",
      },
    });
    mockPrisma.publishJob.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.post.update.mockResolvedValue({});
    mockPrisma.publishJob.update.mockResolvedValue({});

    const failingPublisher = vi.fn().mockRejectedValue(new Error("429 Rate Limit"));

    await expect(
      processPublishJob(
        {
          publishJobId: "job-retry",
          postId: "post-3",
          platform: "INSTAGRAM",
          idempotencyKey: "post-3:INSTAGRAM:v1",
        },
        1,
        3,
        failingPublisher
      )
    ).rejects.toThrow("429 Rate Limit");

    expect(mockPrisma.publishJob.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: JobStatus.QUEUED }),
      })
    );

    await expect(
      processPublishJob(
        {
          publishJobId: "job-retry",
          postId: "post-3",
          platform: "INSTAGRAM",
          idempotencyKey: "post-3:INSTAGRAM:v1",
        },
        3,
        3,
        failingPublisher
      )
    ).rejects.toThrow("429 Rate Limit");

    expect(mockPrisma.publishJob.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: JobStatus.FAILED }),
      })
    );
  });

  it("retries only unpublished platforms with incremented publishVersion", async () => {
    mockPrisma.post.findFirst.mockResolvedValue({
      id: "post-4",
      userId: "user-1",
      status: PostStatus.FAILED,
      platforms: [Platform.FACEBOOK, Platform.INSTAGRAM],
      publishVersion: 1,
      publishJobs: [
        { platform: Platform.FACEBOOK, status: JobStatus.PUBLISHED },
        { platform: Platform.INSTAGRAM, status: JobStatus.FAILED },
      ],
    });
    mockPrisma.publishJob.findUnique.mockResolvedValue(null);
    mockPrisma.publishJob.create.mockImplementation(async ({ data }) => ({
      id: `job-${data.platform}-v2`,
      ...data,
    }));
    mockPrisma.post.update.mockResolvedValue({});
    mockPrisma.publishJob.update.mockResolvedValue({});

    const fakeQueue = { add: vi.fn().mockResolvedValue({ id: "bull-retry-1" }) };
    const jobs = await retryFailedPost({ postId: "post-4", userId: "user-1" }, fakeQueue);

    expect(jobs).toHaveLength(1);
    expect(jobs[0].platform).toBe(Platform.INSTAGRAM);
    expect(jobs[0].idempotencyKey).toBe("post-4:INSTAGRAM:v2");
    expect(fakeQueue.add).toHaveBeenCalledTimes(1);
  });

  it("cancels scheduled posts by removing BullMQ jobs and restoring APPROVED status", async () => {
    const removeFn = vi.fn().mockResolvedValue(undefined);
    const fakeQueue = {
      add: vi.fn(),
      getJob: vi.fn().mockResolvedValue({ remove: removeFn }),
    };

    mockPrisma.post.findFirst.mockResolvedValue({
      id: "post-5",
      userId: "user-1",
      status: PostStatus.SCHEDULED,
      publishVersion: 1,
      publishJobs: [{ id: "job-sched-1", idempotencyKey: "post-5:FACEBOOK:v1" }],
    });
    mockPrisma.publishJob.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.post.update.mockResolvedValue({
      id: "post-5",
      status: PostStatus.APPROVED,
      publishVersion: 2,
    });

    const updated = await cancelScheduledPost({ postId: "post-5", userId: "user-1" }, fakeQueue);

    expect(fakeQueue.getJob).toHaveBeenCalledWith("post-5:FACEBOOK:v1");
    expect(removeFn).toHaveBeenCalledTimes(1);
    expect(updated.status).toBe(PostStatus.APPROVED);
  });

  it("publishes platform-specific viral copy from platformVariants when available", async () => {
    mockPrisma.publishJob.findUnique.mockResolvedValue({
      id: "job-ig-variant",
      postId: "post-6",
      platform: Platform.INSTAGRAM,
      status: JobStatus.QUEUED,
      simulateFailure: false,
      post: {
        status: PostStatus.QUEUED,
        caption: "Shared/Facebook caption",
        cta: "Shared CTA",
        hashtags: ["#FB"],
        platformVariants: {
          FACEBOOK: { caption: "FB specific", cta: "FB CTA", hashtags: ["#FB"] },
          INSTAGRAM: { caption: "IG viral hook", cta: "IG Save CTA", hashtags: ["#IGViral"] },
        },
      },
    });
    mockPrisma.publishJob.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.post.update.mockResolvedValue({});
    mockPrisma.publishJob.update.mockResolvedValue({});
    mockPrisma.publishJob.count.mockResolvedValue(0);

    const spyPublisher = vi.fn().mockResolvedValue({
      provider: "MOCK_INSTAGRAM_GRAPH_API",
      isMock: true,
      externalPostId: "ig_mock_variant",
      publishedAt: new Date().toISOString(),
      renderedText: "IG viral hook",
    });

    await processPublishJob(
      {
        publishJobId: "job-ig-variant",
        postId: "post-6",
        platform: "INSTAGRAM",
        idempotencyKey: "post-6:INSTAGRAM:v1",
      },
      1,
      3,
      spyPublisher
    );

    expect(spyPublisher).toHaveBeenCalledWith(
      expect.objectContaining({
        platform: Platform.INSTAGRAM,
        caption: "IG viral hook",
        cta: "IG Save CTA",
        hashtags: ["#IGViral"],
      })
    );
  });
});

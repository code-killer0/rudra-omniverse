import { Queue } from "bullmq";
import { getRedis } from "./redis";

export const PUBLISH_QUEUE_NAME = "social-publish-queue";

export interface PublishJobPayload {
  publishJobId: string;
  postId: string;
  platform: "FACEBOOK" | "INSTAGRAM";
  idempotencyKey: string;
  simulateFailure?: boolean;
}

const globalForQueue = globalThis as unknown as { publishQueue?: Queue<PublishJobPayload> };

export function getPublishQueue(): Queue<PublishJobPayload> {
  if (!globalForQueue.publishQueue) {
    globalForQueue.publishQueue = new Queue<PublishJobPayload>(PUBLISH_QUEUE_NAME, {
      connection: getRedis(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 2000,
        },
        removeOnComplete: { count: 200 },
        removeOnFail: { count: 200 },
      },
    });
  }
  return globalForQueue.publishQueue;
}

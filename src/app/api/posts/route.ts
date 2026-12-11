import { ApprovalAction, JobStatus, PostStatus, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AppError, handleApiError } from "@/lib/utils";
import { GenerateInputSchema, MAX_LLM_CONTEXT_CHARS, verifyPostClaims } from "@/services/ai-graph";

const CreatePostSchema = GenerateInputSchema.extend({
  caption: z.string().trim().min(5).max(MAX_LLM_CONTEXT_CHARS),
  hashtags: z.array(z.string()).default([]),
  cta: z.string().trim().min(2).max(MAX_LLM_CONTEXT_CHARS),
  validateClaims: z.boolean().optional().default(false),
});

export async function GET(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("Unauthorized", 401);

    const url = new URL(req.url);
    const statusFilter = url.searchParams.get("status");

    const where: Prisma.PostWhereInput = {
      userId: user.id,
      ...(statusFilter && statusFilter !== "ALL" && statusFilter in PostStatus
        ? { status: statusFilter as PostStatus }
        : {}),
    };

    const [posts, allPosts, failedJobsCount] = await Promise.all([
      prisma.post.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: {
          approvalLogs: { orderBy: { createdAt: "desc" } },
          publishJobs: { orderBy: { createdAt: "desc" } },
        },
      }),
      prisma.post.findMany({
        where: { userId: user.id },
        select: { status: true },
      }),
      prisma.publishJob.count({
        where: { post: { userId: user.id }, status: JobStatus.FAILED },
      }),
    ]);

    const statusCounts = allPosts.reduce<Record<string, number>>((acc, item) => {
      acc[item.status] = (acc[item.status] ?? 0) + 1;
      return acc;
    }, {});

    return NextResponse.json({
      posts,
      metrics: {
        totalPosts: allPosts.length,
        scheduledPosts: statusCounts[PostStatus.SCHEDULED] ?? 0,
        publishedPosts: statusCounts[PostStatus.PUBLISHED] ?? 0,
        failedJobs: failedJobsCount,
        statusCounts,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("Unauthorized", 401);

    const body = CreatePostSchema.parse(await req.json());
    let isGrounded = true;
    let claimWarnings: Array<{ claim: string; reason: string }> = [];

    if (body.validateClaims) {
      const check = await verifyPostClaims(body.businessDetails, {
        caption: body.caption,
        cta: body.cta,
      });
      isGrounded = check.isGrounded;
      claimWarnings = check.claimWarnings;
    }

    const hashtags = body.hashtags.map((t) => (t.startsWith("#") ? t : `#${t}`));

    const post = await prisma.post.create({
      data: {
        userId: user.id,
        businessName: body.businessName,
        businessDetails: body.businessDetails,
        topic: body.topic,
        targetAudience: body.targetAudience,
        tone: body.tone,
        platforms: body.platforms,
        caption: body.caption,
        hashtags,
        cta: body.cta,
        claimsMade: [],
        claimWarnings: claimWarnings as unknown as Prisma.InputJsonValue,
        isGrounded,
        status: PostStatus.DRAFT,
        approvalLogs: {
          create: {
            userId: user.id,
            action: ApprovalAction.CREATED,
            note: "Draft saved manually",
            snapshot: { caption: body.caption, hashtags, cta: body.cta },
          },
        },
      },
      include: { approvalLogs: true, publishJobs: true },
    });

    return NextResponse.json({ post }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

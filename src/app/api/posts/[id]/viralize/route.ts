import { ApprovalAction, PostStatus, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AppError, handleApiError } from "@/lib/utils";
import { runViralOptimizerGraph } from "@/services/viral-graph";

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("Unauthorized", 401);
    const { id } = await context.params;

    const existing = await prisma.post.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw new AppError("Post not found", 404);

    if (existing.status === PostStatus.PUBLISHED || existing.status === PostStatus.PROCESSING) {
      throw new AppError(`Cannot viralize a post in ${existing.status} state`, 409);
    }

    const viral = await runViralOptimizerGraph({
      businessName: existing.businessName,
      businessDetails: existing.businessDetails,
      topic: existing.topic,
      targetAudience: existing.targetAudience,
      tone: existing.tone,
      currentCaption: existing.caption,
      currentCta: existing.cta,
      currentHashtags: existing.hashtags,
      platforms: existing.platforms,
    });

    const primaryPlatform = existing.platforms[0] ?? "FACEBOOK";
    const primaryVariant = viral.platformVariants[primaryPlatform];

    const updated = await prisma.post.update({
      where: { id: existing.id },
      data: {
        caption: primaryVariant.caption,
        cta: primaryVariant.cta,
        hashtags: primaryVariant.hashtags,
        platformVariants: viral.platformVariants as unknown as Prisma.InputJsonValue,
        viralInsights: viral.viralInsights as unknown as Prisma.InputJsonValue,
        claimsMade: [
          ...viral.platformVariants.FACEBOOK.claimsMade,
          ...viral.platformVariants.INSTAGRAM.claimsMade,
        ],
        claimWarnings: viral.claimWarnings as unknown as Prisma.InputJsonValue,
        isGrounded: viral.isGrounded,
        langsmithTraceId: viral.langsmithTraceId ?? existing.langsmithTraceId,
        status: PostStatus.DRAFT,
        approvalLogs: {
          create: {
            userId: user.id,
            action: ApprovalAction.VIRALIZED,
            note: viral.isGrounded
              ? `Viralized via LangGraph web-trend tool call (${viral.viralInsights.sources.length} sources analyzed) — distinct FB & IG variants grounded`
              : `Viralized via LangGraph — ${viral.claimWarnings.length} unsupported claim(s) flagged`,
            snapshot: {
              facebook: viral.platformVariants.FACEBOOK,
              instagram: viral.platformVariants.INSTAGRAM,
              viralInsights: viral.viralInsights,
            } as unknown as Prisma.InputJsonValue,
          },
        },
      },
      include: {
        approvalLogs: { orderBy: { createdAt: "desc" } },
        publishJobs: { orderBy: { createdAt: "desc" } },
      },
    });

    return NextResponse.json({ post: updated, viral });
  } catch (err) {
    return handleApiError(err);
  }
}

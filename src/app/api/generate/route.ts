import { ApprovalAction, PostStatus, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AppError, handleApiError } from "@/lib/utils";
import { GenerateInputSchema, runSocialContentGraph } from "@/services/ai-graph";

const GenerateRequestSchema = GenerateInputSchema.extend({
  saveAsDraft: z.boolean().optional().default(true),
  existingPostId: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("Unauthorized", 401);

    const parsed = GenerateRequestSchema.parse(await req.json());
    const result = await runSocialContentGraph({
      businessName: parsed.businessName,
      businessDetails: parsed.businessDetails,
      topic: parsed.topic,
      targetAudience: parsed.targetAudience,
      tone: parsed.tone,
      platforms: parsed.platforms,
    });

    if (!parsed.saveAsDraft) {
      return NextResponse.json({ generated: result });
    }

    if (parsed.existingPostId) {
      const existing = await prisma.post.findFirst({
        where: { id: parsed.existingPostId, userId: user.id },
      });
      if (!existing) throw new AppError("Post not found", 404);

      const updated = await prisma.post.update({
        where: { id: existing.id },
        data: {
          businessName: parsed.businessName,
          businessDetails: parsed.businessDetails,
          topic: parsed.topic,
          targetAudience: parsed.targetAudience,
          tone: parsed.tone,
          platforms: parsed.platforms,
          caption: result.caption,
          hashtags: result.hashtags,
          cta: result.cta,
          platformVariants: Prisma.DbNull,
          viralInsights: Prisma.DbNull,
          claimsMade: result.claimsMade,
          claimWarnings: result.claimWarnings as unknown as Prisma.InputJsonValue,
          isGrounded: result.isGrounded,
          langsmithTraceId: result.langsmithTraceId,
          status: PostStatus.DRAFT,
          approvalLogs: {
            create: {
              userId: user.id,
              action: ApprovalAction.REGENERATED,
              note: result.isGrounded
                ? "Regenerated via LangGraph — all claims grounded"
                : `Regenerated via LangGraph — ${result.claimWarnings.length} unsupported claim(s) flagged`,
              snapshot: { caption: result.caption, hashtags: result.hashtags, cta: result.cta },
            },
          },
        },
        include: { approvalLogs: { orderBy: { createdAt: "desc" } }, publishJobs: true },
      });

      return NextResponse.json({ post: updated, generated: result });
    }

    const post = await prisma.post.create({
      data: {
        userId: user.id,
        businessName: parsed.businessName,
        businessDetails: parsed.businessDetails,
        topic: parsed.topic,
        targetAudience: parsed.targetAudience,
        tone: parsed.tone,
        platforms: parsed.platforms,
        caption: result.caption,
        hashtags: result.hashtags,
        cta: result.cta,
        claimsMade: result.claimsMade,
        claimWarnings: result.claimWarnings as unknown as Prisma.InputJsonValue,
        isGrounded: result.isGrounded,
        langsmithTraceId: result.langsmithTraceId,
        status: PostStatus.DRAFT,
        approvalLogs: {
          create: {
            userId: user.id,
            action: ApprovalAction.CREATED,
            note: result.isGrounded
              ? "Generated via LangGraph — all claims grounded"
              : `Generated via LangGraph — ${result.claimWarnings.length} unsupported claim(s) flagged`,
            snapshot: { caption: result.caption, hashtags: result.hashtags, cta: result.cta },
          },
        },
      },
      include: { approvalLogs: { orderBy: { createdAt: "desc" } }, publishJobs: true },
    });

    return NextResponse.json({ post, generated: result }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

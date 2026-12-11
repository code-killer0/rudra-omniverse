import { ApprovalAction, PostStatus, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AppError, handleApiError } from "@/lib/utils";
import { MAX_LLM_CONTEXT_CHARS, verifyPostClaims } from "@/services/ai-graph";

const VariantEditSchema = z.object({
  caption: z.string().trim().min(5).max(MAX_LLM_CONTEXT_CHARS),
  cta: z.string().trim().min(2).max(MAX_LLM_CONTEXT_CHARS),
  hashtags: z.array(z.string()).default([]),
});

const PatchPostSchema = z.object({
  caption: z.string().trim().min(5).max(MAX_LLM_CONTEXT_CHARS).optional(),
  hashtags: z.array(z.string()).optional(),
  cta: z.string().trim().min(2).max(MAX_LLM_CONTEXT_CHARS).optional(),
  platforms: z.array(z.enum(["FACEBOOK", "INSTAGRAM"])).min(1).optional(),
  platformVariants: z
    .object({
      FACEBOOK: VariantEditSchema.optional(),
      INSTAGRAM: VariantEditSchema.optional(),
    })
    .optional(),
  revalidateClaims: z.boolean().optional().default(true),
  note: z.string().max(4000).optional(),
});

export async function GET(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("Unauthorized", 401);
    const { id } = await context.params;

    const post = await prisma.post.findFirst({
      where: { id, userId: user.id },
      include: {
        approvalLogs: { orderBy: { createdAt: "desc" } },
        publishJobs: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!post) throw new AppError("Post not found", 404);

    return NextResponse.json({ post });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("Unauthorized", 401);
    const { id } = await context.params;

    const existing = await prisma.post.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw new AppError("Post not found", 404);

    if (existing.status === PostStatus.PUBLISHED || existing.status === PostStatus.PROCESSING) {
      throw new AppError(`Cannot edit post while in ${existing.status} state`, 409);
    }

    const body = PatchPostSchema.parse(await req.json());
    const normalizeTags = (tags: string[]) => tags.map((t) => (t.startsWith("#") ? t : `#${t}`));

    const nextPlatformVariants = body.platformVariants
      ? {
          ...(body.platformVariants.FACEBOOK
            ? {
                FACEBOOK: {
                  caption: body.platformVariants.FACEBOOK.caption,
                  cta: body.platformVariants.FACEBOOK.cta,
                  hashtags: normalizeTags(body.platformVariants.FACEBOOK.hashtags),
                },
              }
            : {}),
          ...(body.platformVariants.INSTAGRAM
            ? {
                INSTAGRAM: {
                  caption: body.platformVariants.INSTAGRAM.caption,
                  cta: body.platformVariants.INSTAGRAM.cta,
                  hashtags: normalizeTags(body.platformVariants.INSTAGRAM.hashtags),
                },
              }
            : {}),
        }
      : (existing.platformVariants as Record<string, { caption: string; cta: string; hashtags: string[] }> | null);

    const primaryVariant =
      nextPlatformVariants?.FACEBOOK ?? nextPlatformVariants?.INSTAGRAM ?? null;
    const nextCaption = body.caption ?? primaryVariant?.caption ?? existing.caption;
    const nextCta = body.cta ?? primaryVariant?.cta ?? existing.cta;
    const nextHashtags = body.hashtags
      ? normalizeTags(body.hashtags)
      : primaryVariant?.hashtags ?? existing.hashtags;

    let isGrounded = existing.isGrounded;
    let claimWarnings = existing.claimWarnings;

    if (body.revalidateClaims) {
      try {
        const variantsToCheck = nextPlatformVariants
          ? Object.entries(nextPlatformVariants).map(([platform, v]) => ({
              label: platform,
              caption: v.caption,
              cta: v.cta,
            }))
          : [{ label: "POST", caption: nextCaption, cta: nextCta }];

        const checks = await Promise.all(
          variantsToCheck.map(async (v) => ({
            label: v.label,
            res: await verifyPostClaims(existing.businessDetails, {
              caption: v.caption,
              cta: v.cta,
            }),
          }))
        );

        const combinedWarnings = checks.flatMap((c) =>
          c.res.claimWarnings.map((w) => ({
            claim: c.label === "POST" ? w.claim : `[${c.label}] ${w.claim}`,
            reason: w.reason,
          }))
        );
        isGrounded = checks.every((c) => c.res.isGrounded) && combinedWarnings.length === 0;
        claimWarnings = combinedWarnings as unknown as Prisma.JsonValue;
      } catch (aiErr) {
        // Fail closed: if claim re-verification fails, require re-verification before approval
        console.warn("[PATCH /api/posts] Claim re-validation failed:", aiErr);
        isGrounded = false;
        claimWarnings = [
          {
            claim: "Re-verification required",
            reason:
              "Automated claim verification could not reach the AI provider. Save edits again once available before approving.",
          },
        ] as unknown as Prisma.JsonValue;
      }
    }

    const updated = await prisma.post.update({
      where: { id: existing.id },
      data: {
        caption: nextCaption,
        cta: nextCta,
        hashtags: nextHashtags,
        platforms: body.platforms ?? existing.platforms,
        platformVariants: (nextPlatformVariants ?? Prisma.DbNull) as unknown as Prisma.InputJsonValue,
        isGrounded,
        claimWarnings: claimWarnings as unknown as Prisma.InputJsonValue,
        // Editing any post resets status to DRAFT so explicit re-approval is required
        status: PostStatus.DRAFT,
        approvalLogs: {
          create: {
            userId: user.id,
            action: ApprovalAction.EDITED,
            note: body.note ?? "Edited post content (requires approval before publishing)",
            snapshot: { caption: nextCaption, hashtags: nextHashtags, cta: nextCta, isGrounded },
          },
        },
      },
      include: {
        approvalLogs: { orderBy: { createdAt: "desc" } },
        publishJobs: { orderBy: { createdAt: "desc" } },
      },
    });

    return NextResponse.json({ post: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("Unauthorized", 401);
    const { id } = await context.params;

    const existing = await prisma.post.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw new AppError("Post not found", 404);

    if (existing.status === PostStatus.PROCESSING) {
      throw new AppError("Cannot delete a post currently processing", 409);
    }

    await prisma.post.delete({ where: { id: existing.id } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}

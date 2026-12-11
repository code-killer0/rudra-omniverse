import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/utils";
import { reviewPost } from "@/services/publish-service";

const ReviewSchema = z.object({
  action: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().max(4000).optional(),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("Unauthorized", 401);
    const { id } = await context.params;

    const body = ReviewSchema.parse(await req.json());
    const post = await reviewPost({
      postId: id,
      userId: user.id,
      action: body.action,
      note: body.note,
    });

    return NextResponse.json({ post });
  } catch (err) {
    return handleApiError(err);
  }
}

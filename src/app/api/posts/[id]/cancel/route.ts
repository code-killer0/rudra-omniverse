import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/utils";
import { cancelScheduledPost } from "@/services/publish-service";

export async function POST(_req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("Unauthorized", 401);
    const { id } = await context.params;

    const post = await cancelScheduledPost({ postId: id, userId: user.id });
    return NextResponse.json({ post });
  } catch (err) {
    return handleApiError(err);
  }
}

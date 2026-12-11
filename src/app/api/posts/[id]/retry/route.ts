import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/utils";
import { retryFailedPost } from "@/services/publish-service";

const RetrySchema = z
  .object({
    simulateFailure: z.boolean().optional().default(false),
  })
  .optional()
  .default({ simulateFailure: false });

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("Unauthorized", 401);
    const { id } = await context.params;

    const raw = await req.text();
    const body = RetrySchema.parse(raw ? JSON.parse(raw) : {});
    const jobs = await retryFailedPost({
      postId: id,
      userId: user.id,
      simulateFailure: body.simulateFailure,
    });

    return NextResponse.json({ jobs }, { status: 202 });
  } catch (err) {
    return handleApiError(err);
  }
}

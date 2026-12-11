import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { AppError, handleApiError } from "@/lib/utils";
import { enqueuePostPublishing } from "@/services/publish-service";

const PublishSchema = z.object({
  scheduledFor: z.string().datetime().nullable().optional(),
  simulateFailure: z.boolean().optional().default(false),
});

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await getSessionUser();
    if (!user) throw new AppError("Unauthorized", 401);
    const { id } = await context.params;

    const body = PublishSchema.parse(await req.json());
    const jobs = await enqueuePostPublishing({
      postId: id,
      userId: user.id,
      scheduledFor: body.scheduledFor ? new Date(body.scheduledFor) : null,
      simulateFailure: body.simulateFailure,
    });

    return NextResponse.json({ jobs }, { status: 202 });
  } catch (err) {
    return handleApiError(err);
  }
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getRedis } from "@/lib/redis";

export async function GET() {
  const checks: { db: string; redis: string } = { db: "unknown", redis: "unknown" };

  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.db = "ok";
  } catch (err) {
    checks.db = err instanceof Error ? err.message : "error";
  }

  try {
    const pong = await getRedis().ping();
    checks.redis = pong === "PONG" ? "ok" : pong;
  } catch (err) {
    checks.redis = err instanceof Error ? err.message : "error";
  }

  const healthy = checks.db === "ok" && checks.redis === "ok";
  return NextResponse.json({ ok: healthy, ...checks }, { status: healthy ? 200 : 503 });
}

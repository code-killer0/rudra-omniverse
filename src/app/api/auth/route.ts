import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser, SESSION_COOKIE_NAME, signSessionToken } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { AppError, handleApiError } from "@/lib/utils";

const AuthBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("login"),
    email: z.string().email(),
    password: z.string().min(6),
  }),
  z.object({
    action: z.literal("register"),
    email: z.string().email(),
    name: z.string().min(2).max(80),
    password: z.string().min(6),
  }),
  z.object({
    action: z.literal("logout"),
  }),
]);

export async function GET() {
  const user = await getSessionUser();
  return NextResponse.json({ user });
}

export async function POST(req: Request) {
  try {
    const body = AuthBodySchema.parse(await req.json());

    if (body.action === "logout") {
      const res = NextResponse.json({ ok: true });
      res.cookies.delete(SESSION_COOKIE_NAME);
      return res;
    }

    let user: { id: string; email: string; name: string };

    if (body.action === "register") {
      const exists = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
      if (exists) {
        throw new AppError("An account with this email already exists", 409);
      }
      const passwordHash = await bcrypt.hash(body.password, 10);
      user = await prisma.user.create({
        data: { email: body.email.toLowerCase(), name: body.name, passwordHash },
        select: { id: true, email: true, name: true },
      });
    } else {
      const found = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
      if (!found || !(await bcrypt.compare(body.password, found.passwordHash))) {
        throw new AppError("Invalid email or password", 401);
      }
      user = { id: found.id, email: found.email, name: found.name };
    }

    const isHttps =
      req.headers.get("x-forwarded-proto") === "https" || req.url.startsWith("https://");
    const token = await signSessionToken({ userId: user.id, email: user.email, name: user.name });
    const res = NextResponse.json({ user });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return handleApiError(err);
  }
}

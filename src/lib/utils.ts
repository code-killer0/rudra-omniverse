import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { NextResponse } from "next/server";
import { ZodError } from "zod";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export class AppError extends Error {
  constructor(
    message: string,
    public statusCode = 400,
    public details?: unknown
  ) {
    super(message);
  }
}

export function handleApiError(error: unknown) {
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: error.message, details: error.details ?? null },
      { status: error.statusCode }
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: "Validation failed", details: error.flatten() },
      { status: 400 }
    );
  }
  const message = error instanceof Error ? error.message : "Internal server error";
  console.error("[API Error]", error);
  return NextResponse.json({ error: message }, { status: 500 });
}

export function formatApiError(data: {
  error?: string;
  details?: { fieldErrors?: Record<string, string[]> } | null;
}) {
  const fieldErrors = data.details?.fieldErrors;
  if (fieldErrors) {
    const msgs = Object.entries(fieldErrors)
      .flatMap(([field, errs]) => (errs ?? []).map((e) => `${field}: ${e}`));
    if (msgs.length > 0) {
      return `${data.error || "Validation failed"} — ${msgs.join("; ")}`;
    }
  }
  return data.error || "Request failed";
}

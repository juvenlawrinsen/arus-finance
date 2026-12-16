import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";

export async function GET() {
  try {
    const user = await requireUser(getDb());
    return NextResponse.json({ user });
  } catch (err) {
    return handleApiError(err);
  }
}

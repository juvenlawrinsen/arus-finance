import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { getReportsSummary } from "@/lib/services/reports";

export async function GET(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const { searchParams } = new URL(request.url);
    const monthsRaw = Number(searchParams.get("months") ?? "6");
    const months: 3 | 6 | 12 = monthsRaw === 3 || monthsRaw === 12 ? monthsRaw : 6;

    const summary = getReportsSummary(db, user.id, months);
    return NextResponse.json(summary);
  } catch (err) {
    return handleApiError(err);
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { previewDraftRule } from "@/lib/services/rules";

const rulePreviewSchema = z.object({
  match_field: z.enum(["merchant", "notes", "any"]).default("merchant"),
  match_type: z.enum(["contains", "starts_with", "regex"]),
  pattern: z.string().trim().min(1).max(120),
  tx_type: z.enum(["income", "expense"]).nullable().optional().default(null),
  min_amount: z.number().int().positive().nullable().optional().default(null),
  max_amount: z.number().int().positive().nullable().optional().default(null),
});

export async function POST(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const body = await parseJsonBody(request, rulePreviewSchema);
    const preview = previewDraftRule(db, user.id, body);
    return NextResponse.json(preview);
  } catch (err) {
    return handleApiError(err);
  }
}

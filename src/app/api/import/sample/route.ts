import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";

export async function GET() {
  try {
    await requireUser(getDb());
    const samplePath = path.join(process.cwd(), "examples", "sample-bank-statement.csv");
    const content = fs.readFileSync(samplePath, "utf8");
    return NextResponse.json({
      filename: "sample-bank-statement.csv",
      csv_text: content,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

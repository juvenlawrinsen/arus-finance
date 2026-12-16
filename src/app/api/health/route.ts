import { NextResponse } from "next/server";
import { getDb } from "@/db/client";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    const row = db
      .prepare("SELECT COUNT(*) AS migrations FROM _migrations")
      .get() as { migrations: number } | undefined;

    return NextResponse.json({
      status: "ok",
      database: "connected",
      migrations: Number(row?.migrations ?? 0),
    });
  } catch (err) {
    console.error("[Healthcheck Error]", err);
    return NextResponse.json(
      { status: "error", database: "disconnected" },
      { status: 500 }
    );
  }
}

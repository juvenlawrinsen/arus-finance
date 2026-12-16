import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { handleApiError, parseJsonBody } from "@/lib/api-errors";
import { requireUser } from "@/lib/auth";
import { computeUserForecast } from "@/lib/services/forecast";
import { forecastInputSchema } from "@/lib/validation/schemas";

export async function GET(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const { searchParams } = new URL(request.url);
    const horizonRaw = Number(searchParams.get("horizon") ?? "6");
    const horizonMonths: 3 | 6 | 12 =
      horizonRaw === 3 || horizonRaw === 12 ? horizonRaw : 6;

    const forecast = computeUserForecast(db, user.id, { horizonMonths });
    return NextResponse.json({ forecast });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const db = getDb();
    const user = await requireUser(db);
    const body = await parseJsonBody(request, forecastInputSchema);
    const forecast = computeUserForecast(db, user.id, {
      horizonMonths: body.horizonMonths,
      scenario: {
        monthlyIncomeDelta: body.monthlyIncomeDelta,
        discretionaryCutPercent: body.discretionaryCutPercent,
        oneTimeExpenses: body.oneTimeExpenses,
      },
    });
    return NextResponse.json({ forecast });
  } catch (err) {
    return handleApiError(err);
  }
}

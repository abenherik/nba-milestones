import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBeforeAge, type Metric } from "@/lib/leaderboards";

const metricSchema = z.enum(["points", "rebounds", "assists", "blocks", "steals"]);

export function GET(
  request: NextRequest,
  context: { params: Promise<{ metric: string }> },
) {
  return context.params.then(async (params) => {
    const parsed = z.object({
      age: z.coerce.number().int().min(18).max(45).default(25),
      includePlayoffs: z.enum(["0", "1", "true", "false"]).default("0"),
    }).safeParse({
      age: request.nextUrl.searchParams.get("age") ?? undefined,
      includePlayoffs: request.nextUrl.searchParams.get("includePlayoffs") ?? "0",
    });
    const metric = metricSchema.safeParse(params.metric);
    if (!parsed.success || !metric.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const includePlayoffs =
      parsed.data.includePlayoffs === "1" ||
      parsed.data.includePlayoffs === "true";
    const rows = await getBeforeAge(metric.data as Metric, parsed.data.age, includePlayoffs);
    return NextResponse.json({
      metric: metric.data,
      age: parsed.data.age,
      includePlayoffs,
      rows,
    });
  });
}

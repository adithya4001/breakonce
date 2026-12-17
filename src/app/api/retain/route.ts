import { NextResponse } from "next/server";
import { retainMemory } from "@/lib/hindsight";

export async function POST(req: Request) {
  try {
    const { incidentId, service, version, alert, outcomeType, details } =
      await req.json();

    if (!service?.trim() || !alert?.trim() || !details?.trim()) {
      return NextResponse.json(
        { error: "Service, alert, and details are required." },
        { status: 400 }
      );
    }

    const tag =
      outcomeType === "anti-pattern"
        ? "ANTI-PATTERN (FAILED ATTEMPT)"
        : "VERIFIED FIX";

    const content = [
      `Incident ${incidentId?.trim() || "INC-NEW"} | Service: ${service.trim()} | Version: ${version?.trim() || "latest"}`,
      `Alert: ${alert.trim()}`,
      `${tag}: ${details.trim()}`,
    ].join("\n");

    await retainMemory(content, `incident:${service.trim()}`);
    return NextResponse.json({ success: true, stored: content });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Retain failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

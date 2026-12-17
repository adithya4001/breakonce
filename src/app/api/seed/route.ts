import { NextResponse } from "next/server";
import { SEED_INCIDENTS, formatIncidentForMemory } from "@/lib/seedData";
import { retainMemory } from "@/lib/hindsight";

export async function POST() {
  try {
    for (const inc of SEED_INCIDENTS) {
      await retainMemory(
        formatIncidentForMemory(inc),
        `incident:${inc.service}`
      );
    }
    return NextResponse.json({
      success: true,
      count: SEED_INCIDENTS.length,
    });
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : "Failed to seed Hindsight memories";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

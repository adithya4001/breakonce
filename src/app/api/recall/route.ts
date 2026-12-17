import { NextResponse } from "next/server";
import { recallMemory } from "@/lib/hindsight";

export async function POST(req: Request) {
  try {
    const { query } = await req.json();
    if (!query?.trim()) {
      return NextResponse.json(
        { error: "Query is required." },
        { status: 400 }
      );
    }

    const startedAt = Date.now();
    const memories = await recallMemory(query.trim());
    return NextResponse.json({
      memories,
      latencyMs: Date.now() - startedAt,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Recall failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

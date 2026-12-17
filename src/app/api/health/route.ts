import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
  const hasHindsight = Boolean(process.env.HINDSIGHT_API_KEY?.trim());
  const bankId = (process.env.HINDSIGHT_BANK_ID || "breakonce-prod").trim();

  return NextResponse.json({
    ok: hasGroq && hasHindsight,
    groqConfigured: hasGroq,
    hindsightConfigured: hasHindsight,
    bankId,
  });
}

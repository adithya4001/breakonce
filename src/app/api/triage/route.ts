import { NextResponse } from "next/server";
import Groq from "groq-sdk";
import { recallMemory } from "@/lib/hindsight";

interface RunbookStep {
  title: string;
  command: string;
  explanation: string;
}

interface StructuredAnalysis {
  veto_triggered: boolean;
  veto_headline: string;
  veto_reason: string;
  matched_incident_id: string;
  service_context: string;
  confidence: number;
  estimated_mttr: string;
  root_cause: string;
  runbook_steps: RunbookStep[];
  stateless_trap_detected: boolean;
  stateless_trap_reason: string;
}

function stripThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

function safeParseAnalysis(raw: string): StructuredAnalysis {
  const cleaned = stripThinking(raw)
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```$/i, "")
    .trim();

  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      return {
        veto_triggered: Boolean(parsed.veto_triggered),
        veto_headline: String(parsed.veto_headline || "No Anti-Pattern Veto Triggered"),
        veto_reason: String(parsed.veto_reason || ""),
        matched_incident_id: String(parsed.matched_incident_id || "NEW-INCIDENT"),
        service_context: String(parsed.service_context || "Production Service"),
        confidence: Number(parsed.confidence) || 0,
        estimated_mttr: String(parsed.estimated_mttr || "~5 mins"),
        root_cause: String(parsed.root_cause || cleaned),
        runbook_steps: Array.isArray(parsed.runbook_steps)
          ? parsed.runbook_steps.map((s: Record<string, unknown>) => ({
              title: String(s.title || "Action Step"),
              command: String(s.command || ""),
              explanation: String(s.explanation || ""),
            }))
          : [],
        stateless_trap_detected: Boolean(parsed.stateless_trap_detected),
        stateless_trap_reason: String(parsed.stateless_trap_reason || ""),
      };
    } catch {
      // Fall through to graceful fallback
    }
  }

  return {
    veto_triggered: false,
    veto_headline: "Review Recalled Memory",
    veto_reason: "",
    matched_incident_id: "MEMORY-MATCH",
    service_context: "Production Service",
    confidence: 70,
    estimated_mttr: "~5 mins",
    root_cause: cleaned,
    runbook_steps: [],
    stateless_trap_detected: false,
    stateless_trap_reason: "",
  };
}

export async function POST(req: Request) {
  try {
    if (!process.env.GROQ_API_KEY?.trim()) {
      return NextResponse.json(
        { error: "Missing GROQ_API_KEY in environment variables." },
        { status: 500 }
      );
    }

    const groq = new Groq({ apiKey: process.env.GROQ_API_KEY.trim() });
    const {
      alert,
      proposedAction = "",
      model = "llama-3.3-70b-versatile",
    } = await req.json();

    if (!alert?.trim()) {
      return NextResponse.json(
        { error: "Alert text is required." },
        { status: 400 }
      );
    }

    const startedAt = Date.now();
    const recallQuery = proposedAction.trim()
      ? `${alert}\nProposed action: ${proposedAction}`
      : alert;

    // 1. Run Stateless LLM + Hindsight Recall in parallel
    const [statelessCompletion, recalledMemories] = await Promise.all([
      groq.chat.completions.create({
        model,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              "You are a DevOps engineer without access to internal post-mortems. Give concise troubleshooting steps (5-6 bullet points) for this production alert. If the engineer proposed a command, comment on whether scaling/flushing/restarting makes sense generally.",
          },
          {
            role: "user",
            content: proposedAction.trim()
              ? `ALERT:\n${alert}\n\nPROPOSED ACTION BY ON-CALL:\n${proposedAction}`
              : alert,
          },
        ],
      }),
      recallMemory(recallQuery),
    ]);

    const statelessText = stripThinking(
      statelessCompletion.choices[0]?.message?.content || ""
    );

    const memoryBlock =
      recalledMemories.length > 0
        ? recalledMemories.join("\n\n---\n\n")
        : "No matching past incidents found in memory.";

    // 2. Generate Structured Guardrail + Runbook + Trap Audit with Hindsight Memory
    const memoryCompletion = await groq.chat.completions.create({
      model,
      temperature: 0.15,
      messages: [
        {
          role: "system",
          content:
            "You are BreakOnce, an autonomous Incident Guardrail & Memory Engine for SRE teams.\n" +
            "You MUST return ONLY a valid JSON object (no markdown fences, no extra prose) matching this exact schema:\n" +
            "{\n" +
            '  "veto_triggered": boolean,\n' +
            '  "veto_headline": "Short ALL-CAPS warning e.g. VETOED: DO NOT SCALE KUBERNETES PODS",\n' +
            '  "veto_reason": "1-2 sentences citing the exact past incident ID and what disaster happened when that action was tried.",\n' +
            '  "matched_incident_id": "e.g. INC-104 or NEW",\n' +
            '  "service_context": "e.g. payment-service · v2.4.1",\n' +
            '  "confidence": 0-100 integer,\n' +
            '  "estimated_mttr": "e.g. 4 mins (vs ~45m manual)",\n' +
            '  "root_cause": "Crisp root cause grounded in the recalled Hindsight memory.",\n' +
            '  "runbook_steps": [\n' +
            '    { "title": "Step title", "command": "exact CLI command or config line", "explanation": "short 1-line why" }\n' +
            "  ],\n" +
            '  "stateless_trap_detected": boolean,\n' +
            '  "stateless_trap_reason": "1 sentence explaining how the stateless baseline answer gave generic advice or failed to block the dangerous anti-pattern."\n' +
            "}\n" +
            "Rules:\n" +
            "- Set veto_triggered=true whenever recalled memories contain an ANTI-PATTERN / FAILED ATTEMPT relevant to this alert or proposed action.\n" +
            "- Set stateless_trap_detected=true if the stateless LLM missed the specific root cause from memory OR suggested/failed to warn against the dangerous anti-pattern.\n" +
            "- Provide 2 to 4 concrete, copyable runbook_steps with realistic terminal commands or config snippets.",
        },
        {
          role: "user",
          content:
            `CURRENT ALERT:\n${alert}\n\n` +
            `ENGINEER PROPOSED COMMAND:\n${proposedAction || "None specified"}\n\n` +
            `RECALLED HINDSIGHT MEMORIES:\n${memoryBlock}\n\n` +
            `STATELESS LLM BASELINE RESPONSE (for trap audit):\n${statelessText}`,
        },
      ],
    });

    const rawStructured = memoryCompletion.choices[0]?.message?.content || "";
    const analysis = safeParseAnalysis(rawStructured);

    return NextResponse.json({
      stateless: statelessText,
      analysis,
      recalledMemories,
      latencyMs: Date.now() - startedAt,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Triage failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

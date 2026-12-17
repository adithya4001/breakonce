"use client";

import { useEffect, useState } from "react";
import {
  ShieldAlert,
  Database,
  Zap,
  PlusCircle,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Clock,
  Activity,
  Terminal,
  Ban,
  Copy,
  Check,
  Brain,
  ThumbsUp,
  ThumbsDown,
  Radio,
  Search,
  Sparkles,
  Flame,
  ShieldCheck,
  ChevronRight,
} from "lucide-react";
import { SEED_INCIDENTS, type Incident } from "@/lib/seedData";

interface HealthState {
  ok: boolean;
  groqConfigured: boolean;
  hindsightConfigured: boolean;
  bankId: string;
}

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

interface TriageResult {
  stateless: string;
  analysis: StructuredAnalysis;
  recalledMemories: string[];
  latencyMs: number;
}

interface VaultEntry {
  id: string;
  service: string;
  version: string;
  alert: string;
  antiPattern: string;
  verifiedFix: string;
  isNew?: boolean;
}

const PIPELINE_STEPS = [
  "Streaming alert telemetry to BreakOnce Engine",
  "Querying Hindsight Cloud memory bank (/memories/recall)",
  "Scanning Anti-Pattern Vault for dangerous commands",
  "Auditing stateless baseline & compiling verified runbook",
];

export default function Home() {
  const [tab, setTab] = useState<"warroom" | "vault" | "retain">("warroom");
  const [health, setHealth] = useState<HealthState | null>(null);

  // Selected Alert + Proposed Command Guardrail
  const [selectedId, setSelectedId] = useState<string>(SEED_INCIDENTS[0].incident_id);
  const [alertText, setAlertText] = useState<string>(SEED_INCIDENTS[0].alert);
  const [proposedAction, setProposedAction] = useState<string>(
    SEED_INCIDENTS[0].proposed_command
  );
  const [model, setModel] = useState<string>("openai/gpt-oss-120b");


  // Execution states
  const [loading, setLoading] = useState(false);
  const [pipelineIdx, setPipelineIdx] = useState(0);
  const [seeding, setSeeding] = useState(false);
  const [seeded, setSeeded] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<TriageResult | null>(null);

  // Interactive telemetry counters
  const [vetoesBlocked, setVetoesBlocked] = useState(0);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [showInlineFeedback, setShowInlineFeedback] = useState<
    "none" | "worked" | "failed"
  >("none");
  const [inlineNote, setInlineNote] = useState("");
  const [savingFeedback, setSavingFeedback] = useState(false);

  // Vault state (local view of seeded + retained memories + live recall tester)
  const [vaultItems, setVaultItems] = useState<VaultEntry[]>(
    SEED_INCIDENTS.map((inc: Incident) => ({
      id: inc.incident_id,
      service: inc.service,
      version: inc.deploy_version,
      alert: inc.alert,
      antiPattern: inc.failed_attempt,
      verifiedFix: inc.verified_fix,
    }))
  );
  const [vaultQuery, setVaultQuery] = useState(
    "payment-service 504 timeout database connections"
  );
  const [vaultLoading, setVaultLoading] = useState(false);
  const [vaultRecallResults, setVaultRecallResults] = useState<string[] | null>(
    null
  );
  const [vaultLatency, setVaultLatency] = useState<number | null>(null);

  // Retain Form State
  const [incId, setIncId] = useState("INC-140");
  const [service, setService] = useState("billing-pdf-worker");
  const [version, setVersion] = useState("v1.5.2");
  const [newAlert, setNewAlert] = useState(
    "billing-pdf-worker OOMKilled every 10 minutes during monthly invoice batch"
  );
  const [outcomeType, setOutcomeType] = useState<"verified" | "anti-pattern">(
    "anti-pattern"
  );
  const [details, setDetails] = useState(
    "DO NOT increase pod replicas — each headless Chromium instance consumes 1.2GB RAM and crashes the node. Verified fix: recycle browser pool every 50 PDFs and cap worker concurrency to 2."
  );

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((data: HealthState) => setHealth(data))
      .catch(() => setHealth(null));
  }, []);

  // Animate pipeline stages during triage
  useEffect(() => {
    if (!loading) {
      setPipelineIdx(0);
      return;
    }
    const timer = setInterval(() => {
      setPipelineIdx((prev) =>
        prev < PIPELINE_STEPS.length - 1 ? prev + 1 : prev
      );
    }, 650);
    return () => clearInterval(timer);
  }, [loading]);

  function selectIncident(inc: Incident) {
    setSelectedId(inc.incident_id);
    setAlertText(inc.alert);
    setProposedAction(inc.proposed_command);
    setError("");
  }

  function handleCopy(cmd: string) {
    navigator.clipboard.writeText(cmd);
    setCopiedCmd(cmd);
    setTimeout(() => setCopiedCmd(null), 1800);
  }

  async function handleSeed() {
    setSeeding(true);
    setError("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/seed", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setSeeded(true);
      setStatusMsg(
        `Synced ${data.count} production post-mortems & anti-pattern veto rules to Hindsight Cloud.`
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Seed failed");
    } finally {
      setSeeding(false);
    }
  }

  async function handleTriage() {
    setLoading(true);
    setError("");
    setResult(null);
    setCheckedSteps({});
    setShowInlineFeedback("none");
    try {
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          alert: alertText,
          proposedAction,
          model,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setResult(data);
      if (data.analysis?.veto_triggered) {
        setVetoesBlocked((c) => c + 1);
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Triage failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleInlineFeedbackSubmit() {
    if (!inlineNote.trim()) return;
    setSavingFeedback(true);
    setError("");
    try {
      const nextId = `INC-${141 + vaultItems.length}`;
      const svc =
        result?.analysis.service_context.split("·")[0]?.trim() ||
        "production-service";
      const res = await fetch("/api/retain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          incidentId: nextId,
          service: svc,
          version: "live-feedback",
          alert: alertText,
          outcomeType: showInlineFeedback === "failed" ? "anti-pattern" : "verified",
          details: inlineNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setVaultItems((prev) => [
        {
          id: nextId,
          service: svc,
          version: "live",
          alert: alertText,
          antiPattern:
            showInlineFeedback === "failed" ? inlineNote : "None recorded",
          verifiedFix:
            showInlineFeedback === "worked" ? inlineNote : "Pending verified fix",
          isNew: true,
        },
        ...prev,
      ]);
      setStatusMsg(
        `Closed-loop memory updated! ${nextId} retained to Hindsight — future alerts will recall this immediately.`
      );
      setInlineNote("");
      setShowInlineFeedback("none");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to save feedback");
    } finally {
      setSavingFeedback(false);
    }
  }

  async function handleRetainForm(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/retain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          incidentId: incId,
          service,
          version,
          alert: newAlert,
          outcomeType,
          details,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setVaultItems((prev) => [
        {
          id: incId,
          service,
          version,
          alert: newAlert,
          antiPattern:
            outcomeType === "anti-pattern" ? details : "None recorded",
          verifiedFix: outcomeType === "verified" ? details : details,
          isNew: true,
        },
        ...prev,
      ]);
      setStatusMsg(
        `Retained ${incId} into Hindsight Cloud! Click "Test This Alert in War Room" below to watch live recall.`
      );
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Retain failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleVaultRecall(e: React.FormEvent) {
    e.preventDefault();
    setVaultLoading(true);
    setError("");
    try {
      const res = await fetch("/api/recall", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: vaultQuery }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setVaultRecallResults(data.memories || []);
      setVaultLatency(data.latencyMs || null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Memory recall query failed");
    } finally {
      setVaultLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-ops-grid text-slate-100">
      {/* Top Command Bar */}
      <nav className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="max-w-[1440px] mx-auto px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-emerald-500/20 to-red-500/20 border border-emerald-500/40 flex items-center justify-center shadow-[0_0_20px_rgba(16,185,129,0.2)]">
              <ShieldAlert className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-bold tracking-tight text-white">
                  BreakOnce
                </h1>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  Hindsight Memory Engine
                </span>
                {health && (
                  <span
                    className={`hidden sm:inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-full border ${
                      health.ok
                        ? "bg-sky-500/10 text-sky-300 border-sky-500/30"
                        : "bg-amber-500/10 text-amber-300 border-amber-500/30"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        health.ok
                          ? "bg-sky-400 animate-pulse"
                          : "bg-amber-400"
                      }`}
                    />
                    {health.ok
                      ? `Bank: ${health.bankId}`
                      : `Missing: ${!health.groqConfigured ? "GROQ " : ""}${
                          !health.hindsightConfigured ? "HINDSIGHT" : ""
                        }`}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Break once, fix forever — Autonomous Anti-Pattern Veto &amp; Runbook Recall for On-Call SREs
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <select
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="openai/gpt-oss-120b">Groq · GPT-OSS 120B</option>
            </select>
            <button
              onClick={handleSeed}
              disabled={seeding}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition disabled:opacity-50 ${
                seeded
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                  : "bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-100"
              }`}
            >
              {seeding ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Database className="w-3.5 h-3.5 text-emerald-400" />
              )}
              {seeded ? "Memory Synced (6)" : "Sync 6 Post-Mortems"}
            </button>
          </div>
        </div>
      </nav>

      <div className="max-w-[1440px] mx-auto px-5 py-6 space-y-6">
        {/* KPI Telemetry Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-slate-900/75 border border-slate-800/90 rounded-xl p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                Armed Anti-Patterns
              </p>
              <p className="text-2xl font-bold text-white mt-0.5">
                {vaultItems.length}
              </p>
              <p className="text-[11px] text-red-400 mt-0.5">
                Active Veto Guardrails
              </p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-center">
              <Ban className="w-5 h-5 text-red-400" />
            </div>
          </div>

          <div className="bg-slate-900/75 border border-slate-800/90 rounded-xl p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                Bad Fixes Blocked
              </p>
              <p className="text-2xl font-bold text-emerald-400 mt-0.5">
                {vetoesBlocked}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Live Session Interceptions
              </p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
            </div>
          </div>

          <div className="bg-slate-900/75 border border-slate-800/90 rounded-xl p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                Target MTTR Shift
              </p>
              <p className="text-2xl font-bold text-sky-400 mt-0.5">
                45m &rarr; 4m
              </p>
              <p className="text-[11px] text-sky-300/80 mt-0.5">
                Zero-guesswork runbooks
              </p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-center">
              <Clock className="w-5 h-5 text-sky-400" />
            </div>
          </div>

          <div className="bg-slate-900/75 border border-slate-800/90 rounded-xl p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-slate-400 font-medium">
                Memory Engine
              </p>
              <p className="text-2xl font-bold text-white mt-0.5">Hindsight</p>
              <p className="text-[11px] text-emerald-400 mt-0.5">
                Retain + Recall Closed Loop
              </p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-violet-500/10 border border-violet-500/20 flex items-center justify-center">
              <Brain className="w-5 h-5 text-violet-400" />
            </div>
          </div>
        </section>

        {/* Alerts / Notifications */}
        {statusMsg && (
          <div className="flex items-center justify-between gap-2 bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-4 py-3 rounded-xl text-sm">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
            <button
              onClick={() => setStatusMsg("")}
              className="text-xs text-emerald-400/70 hover:text-emerald-200"
            >
              Dismiss
            </button>
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2.5 bg-red-500/10 border border-red-500/30 text-red-300 px-4 py-3 rounded-xl text-sm">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-800/80 pb-px">
          <button
            onClick={() => setTab("warroom")}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition ${
              tab === "warroom"
                ? "border-emerald-400 text-emerald-300"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Radio className="w-4 h-4" />
            Incident War Room (Guardrail + Compare)
          </button>
          <button
            onClick={() => setTab("vault")}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition ${
              tab === "vault"
                ? "border-emerald-400 text-emerald-300"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <Brain className="w-4 h-4" />
            Hindsight Memory Vault ({vaultItems.length})
          </button>
          <button
            onClick={() => setTab("retain")}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition ${
              tab === "retain"
                ? "border-emerald-400 text-emerald-300"
                : "border-transparent text-slate-400 hover:text-slate-200"
            }`}
          >
            <PlusCircle className="w-4 h-4" />
            Teach New Incident (Live Retain)
          </button>
        </div>

        {/* ===================== TAB 1: INCIDENT WAR ROOM ===================== */}
        {tab === "warroom" && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            {/* LEFT SIDEBAR: Simulated Live PagerDuty / Datadog Queue */}
            <aside className="xl:col-span-4 space-y-3">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-full bg-red-500 animate-ping" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Incoming Alert Queue
                  </h2>
                </div>
                <span className="text-[11px] text-slate-500">
                  Click any alert to load
                </span>
              </div>

              <div className="space-y-2.5">
                {SEED_INCIDENTS.map((inc) => {
                  const active = selectedId === inc.incident_id;
                  return (
                    <button
                      key={inc.incident_id}
                      onClick={() => selectIncident(inc)}
                      className={`w-full text-left p-3.5 rounded-xl border transition group ${
                        active
                          ? "bg-slate-900 border-emerald-500/60 shadow-[0_0_24px_rgba(16,185,129,0.12)]"
                          : "bg-slate-900/50 border-slate-800/80 hover:border-slate-700 hover:bg-slate-900/80"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              inc.severity === "P1"
                                ? "bg-red-500/20 text-red-300 border border-red-500/40"
                                : "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                            }`}
                          >
                            {inc.severity}
                          </span>
                          <span className="text-xs font-mono font-semibold text-white">
                            {inc.service}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-red-400">
                          {inc.metric}
                        </span>
                      </div>

                      <p className="text-xs text-slate-300 mt-2 line-clamp-2 leading-relaxed">
                        {inc.alert}
                      </p>

                      <div className="mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono text-slate-500">
                        <span className="truncate max-w-[85%] text-amber-300/80">
                          $ {inc.proposed_command}
                        </span>
                        <ChevronRight
                          className={`w-3.5 h-3.5 transition ${
                            active
                              ? "text-emerald-400 translate-x-0.5"
                              : "text-slate-600 group-hover:text-slate-400"
                          }`}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </aside>

            {/* RIGHT MAIN PANEL: Guardrail Interceptor + Execution + Comparison */}
            <section className="xl:col-span-8 space-y-5">
              {/* Alert + Command Interceptor Input Box */}
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4 shadow-xl">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Flame className="w-4 h-4 text-red-400" />
                    Active Production Incident Payload
                  </h2>
                  <span className="text-[11px] font-mono text-slate-400">
                    Real-time Guardrail Interceptor
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1.5">
                    Incoming Alert / Stack Trace
                  </label>
                  <textarea
                    value={alertText}
                    onChange={(e) => {
                      setSelectedId("CUSTOM");
                      setAlertText(e.target.value);
                    }}
                    rows={2}
                    placeholder="Paste PagerDuty alert, Datadog log, or stack trace..."
                    className="w-full bg-slate-950/90 border border-slate-700/80 rounded-xl p-3 text-sm font-mono text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] uppercase tracking-wider text-amber-300/90 mb-1.5 flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5" />
                    On-Call Engineer&apos;s Proposed Command (BreakOnce audits this before execution)
                  </label>
                  <div className="flex items-center bg-slate-950/90 border border-amber-500/30 rounded-xl px-3 py-2.5 focus-within:border-amber-400">
                    <span className="text-amber-400 font-mono text-sm mr-2 select-none">
                      $
                    </span>
                    <input
                      value={proposedAction}
                      onChange={(e) => setProposedAction(e.target.value)}
                      placeholder="e.g., kubectl scale deployment/payment-service --replicas=10"
                      className="w-full bg-transparent text-sm font-mono text-amber-100 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    onClick={handleTriage}
                    disabled={loading}
                    className="flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white px-5 py-2.5 rounded-xl text-sm font-semibold shadow-[0_0_25px_rgba(16,185,129,0.25)] transition disabled:opacity-50"
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Zap className="w-4 h-4" />
                    )}
                    {loading
                      ? "Auditing Against Hindsight Memory..."
                      : "Audit Command & Generate Runbook"}
                  </button>

                  {result && (
                    <div className="flex items-center gap-3 text-xs text-slate-400">
                      <span className="flex items-center gap-1">
                        <Activity className="w-3.5 h-3.5 text-emerald-400" />
                        {result.recalledMemories.length} Hindsight Memories
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-sky-400" />
                        {(result.latencyMs / 1000).toFixed(2)}s
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Animated Pipeline Progress While Running */}
              {loading && (
                <div className="bg-slate-900/70 border border-emerald-500/30 rounded-2xl p-5 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 animate-pulse" />
                    BreakOnce Agent Pipeline Executing
                  </p>
                  <div className="space-y-2">
                    {PIPELINE_STEPS.map((step, i) => {
                      const done = i < pipelineIdx;
                      const current = i === pipelineIdx;
                      return (
                        <div
                          key={step}
                          className={`flex items-center gap-2.5 text-xs font-mono transition ${
                            done
                              ? "text-emerald-300"
                              : current
                              ? "text-white"
                              : "text-slate-600"
                          }`}
                        >
                          {done ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          ) : current ? (
                            <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0" />
                          ) : (
                            <span className="w-3.5 h-3.5 rounded-full border border-slate-700 shrink-0" />
                          )}
                          <span>{step}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Empty State Before First Run */}
              {!loading && !result && (
                <div className="bg-slate-900/40 border border-dashed border-slate-800 rounded-2xl p-10 text-center space-y-3">
                  <div className="h-12 w-12 rounded-2xl bg-slate-900 border border-slate-800 mx-auto flex items-center justify-center">
                    <ShieldAlert className="w-6 h-6 text-emerald-400" />
                  </div>
                  <h3 className="text-base font-semibold text-slate-200">
                    Ready to Intercept Bad Fixes &amp; Recall Verified Runbooks
                  </h3>
                  <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                    First click <strong className="text-slate-200">Sync 6 Post-Mortems</strong> in the top bar to populate Hindsight Cloud, then hit <strong className="text-emerald-300">Audit Command &amp; Generate Runbook</strong> to see BreakOnce veto a dangerous action vs a memoryless LLM.
                  </p>
                </div>
              )}

              {/* ===================== STRUCTURED AGENT OUTPUT ===================== */}
              {result && (
                <div className="space-y-5">
                  {/* 1. VETO GUARDRAIL HERO BANNER */}
                  {result.analysis.veto_triggered && (
                    <div className="relative overflow-hidden bg-gradient-to-r from-red-950/90 via-red-950/70 to-slate-950 border-2 border-red-500/70 rounded-2xl p-5 shadow-[0_0_35px_rgba(239,68,68,0.2)]">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="h-10 w-10 rounded-xl bg-red-500/20 border border-red-500/50 flex items-center justify-center shrink-0 mt-0.5">
                            <Ban className="w-5 h-5 text-red-400" />
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-red-500 text-white">
                                ACTION VETOED
                              </span>
                              <span className="text-xs font-mono text-red-300">
                                Matched {result.analysis.matched_incident_id} ·{" "}
                                {result.analysis.service_context}
                              </span>
                            </div>
                            <h3 className="text-lg font-bold text-red-100">
                              {result.analysis.veto_headline}
                            </h3>
                            <p className="text-sm text-red-200/90 leading-relaxed">
                              {result.analysis.veto_reason}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-[11px] uppercase tracking-wider text-red-300/70 block">
                            Memory Match
                          </span>
                          <span className="text-2xl font-bold font-mono text-red-300">
                            {result.analysis.confidence}%
                          </span>
                        </div>
                      </div>

                      {proposedAction.trim() && (
                        <div className="mt-4 bg-black/50 border border-red-500/30 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3 font-mono text-xs">
                          <span className="text-red-300 line-through opacity-80 truncate">
                            $ {proposedAction}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/40 shrink-0">
                            BLOCKED BY GUARDRAIL
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 2. ROOT CAUSE + EXECUTABLE RUNBOOK CARD */}
                  <div className="bg-slate-900/85 border border-emerald-500/40 rounded-2xl p-5 space-y-5 shadow-[0_0_30px_rgba(16,185,129,0.08)]">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                      <div className="flex items-center gap-2.5">
                        <ShieldCheck className="w-5 h-5 text-emerald-400" />
                        <h3 className="font-bold text-emerald-300">
                          BreakOnce Verified Runbook (Hindsight-Grounded)
                        </h3>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="px-2.5 py-1 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-mono">
                          {result.analysis.matched_incident_id}
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/30 font-mono">
                          Est. MTTR: {result.analysis.estimated_mttr}
                        </span>
                      </div>
                    </div>

                    {/* Root Cause */}
                    <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4">
                      <p className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                        Verified Root Cause
                      </p>
                      <p className="text-sm text-slate-100 leading-relaxed">
                        {result.analysis.root_cause}
                      </p>
                    </div>

                    {/* Interactive Terminal Steps */}
                    {result.analysis.runbook_steps.length > 0 && (
                      <div className="space-y-3">
                        <p className="text-[11px] uppercase tracking-wider text-emerald-400 font-semibold">
                          Executable Recovery Steps (Click Copy or Check Off)
                        </p>
                        {result.analysis.runbook_steps.map((step, idx) => {
                          const isChecked = Boolean(checkedSteps[idx]);
                          return (
                            <div
                              key={idx}
                              className={`rounded-xl border p-3.5 transition ${
                                isChecked
                                  ? "bg-emerald-950/20 border-emerald-500/40"
                                  : "bg-slate-950/80 border-slate-800"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <label className="flex items-start gap-2.5 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() =>
                                      setCheckedSteps((prev) => ({
                                        ...prev,
                                        [idx]: !prev[idx],
                                      }))
                                    }
                                    className="mt-1 accent-emerald-500"
                                  />
                                  <div>
                                    <p
                                      className={`text-sm font-semibold ${
                                        isChecked
                                          ? "line-through text-emerald-300/70"
                                          : "text-white"
                                      }`}
                                    >
                                      {idx + 1}. {step.title}
                                    </p>
                                    <p className="text-xs text-slate-400 mt-0.5">
                                      {step.explanation}
                                    </p>
                                  </div>
                                </label>
                              </div>

                              {step.command && (
                                <div className="mt-2.5 bg-black/70 border border-slate-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                                  <code className="text-xs font-mono text-emerald-300 overflow-x-auto">
                                    {step.command}
                                  </code>
                                  <button
                                    onClick={() => handleCopy(step.command)}
                                    className="text-slate-400 hover:text-white p-1 rounded shrink-0"
                                    title="Copy command"
                                  >
                                    {copiedCmd === step.command ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* INLINE CLOSED-LOOP FEEDBACK BAR */}
                    <div className="pt-3 border-t border-slate-800 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-xs text-slate-400">
                          Closed-Loop Learning: Did this resolve the outage?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              setShowInlineFeedback("worked");
                              setInlineNote(
                                `Confirmed fix worked on ${result.analysis.service_context} in under 5 minutes.`
                              );
                            }}
                            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition"
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            Worked — Reinforce Memory
                          </button>
                          <button
                            onClick={() => {
                              setShowInlineFeedback("failed");
                              setInlineNote(
                                "DO NOT RUN THIS: Attempted fix failed on latest version — "
                              );
                            }}
                            className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 transition"
                          >
                            <ThumbsDown className="w-3.5 h-3.5" />
                            Failed — Save Anti-Pattern
                          </button>
                        </div>
                      </div>

                      {showInlineFeedback !== "none" && (
                        <div className="bg-slate-950 border border-slate-700 rounded-xl p-3 flex flex-col sm:flex-row gap-2">
                          <input
                            value={inlineNote}
                            onChange={(e) => setInlineNote(e.target.value)}
                            className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            placeholder="1-line outcome note to store permanently in Hindsight..."
                          />
                          <button
                            onClick={handleInlineFeedbackSubmit}
                            disabled={savingFeedback}
                            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white shrink-0 disabled:opacity-50"
                          >
                            {savingFeedback
                              ? "Retaining..."
                              : "Commit to Hindsight"}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 3. SIDE-BY-SIDE PROOF: STATELESS LLM AUDIT vs RAW HINDSIGHT RECALL */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    {/* Stateless Baseline */}
                    <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                        <h4 className="text-sm font-semibold text-slate-300">
                          Before: Stateless LLM (No Memory)
                        </h4>
                        <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-400">
                          Generic Baseline
                        </span>
                      </div>

                      {result.analysis.stateless_trap_detected && (
                        <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3 text-xs text-amber-200 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          <div>
                            <strong className="text-amber-300 block">
                              TRAP DETECTED IN STATELESS RESPONSE
                            </strong>
                            {result.analysis.stateless_trap_reason}
                          </div>
                        </div>
                      )}

                      <div className="text-xs text-slate-400 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto pr-1">
                        {result.stateless}
                      </div>
                    </div>

                    {/* Raw Hindsight Recalled Evidence */}
                    <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                        <h4 className="text-sm font-semibold text-violet-300 flex items-center gap-2">
                          <Brain className="w-4 h-4 text-violet-400" />
                          Hindsight Memory Evidence
                        </h4>
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-violet-500/15 text-violet-300 border border-violet-500/30">
                          {result.recalledMemories.length} Recalled
                        </span>
                      </div>
                      <pre className="text-xs text-emerald-200/85 bg-slate-950 border border-slate-800 rounded-xl p-3.5 whitespace-pre-wrap font-mono max-h-72 overflow-y-auto leading-relaxed">
                        {result.recalledMemories.length > 0
                          ? result.recalledMemories.join("\n\n────────────────────────\n\n")
                          : "No prior memories matched yet. Click 'Sync 6 Post-Mortems' above first."}
                      </pre>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* ===================== TAB 2: HINDSIGHT MEMORY VAULT ===================== */}
        {tab === "vault" && (
          <section className="space-y-6">
            {/* Direct Hindsight Semantic Recall Tester */}
            <form
              onSubmit={handleVaultRecall}
              className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-3"
            >
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Search className="w-4 h-4 text-violet-400" />
                  Query Hindsight Cloud Memory Bank Directly
                </h2>
                {vaultLatency !== null && (
                  <span className="text-xs font-mono text-slate-400">
                    Recall latency: {vaultLatency}ms
                  </span>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  value={vaultQuery}
                  onChange={(e) => setVaultQuery(e.target.value)}
                  placeholder="Search semantic memory (e.g., 'PgBouncer connections locked' or 'OOMKilled chromium')..."
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-violet-500"
                />
                <button
                  type="submit"
                  disabled={vaultLoading}
                  className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition disabled:opacity-50 shrink-0"
                >
                  {vaultLoading ? "Recalling..." : "Run Hindsight Recall"}
                </button>
              </div>

              {vaultRecallResults !== null && (
                <div className="pt-2">
                  <p className="text-xs text-violet-300 mb-2">
                    Returned {vaultRecallResults.length} matching memory records from Hindsight Cloud:
                  </p>
                  <pre className="text-xs font-mono bg-slate-950 border border-violet-500/30 rounded-xl p-4 text-slate-200 whitespace-pre-wrap max-h-60 overflow-y-auto">
                    {vaultRecallResults.length > 0
                      ? vaultRecallResults.join("\n\n────────────────────────\n\n")
                      : "No records returned. Make sure you clicked 'Sync 6 Post-Mortems' first."}
                  </pre>
                </div>
              )}
            </form>

            {/* Structured Institutional Memory Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {vaultItems.map((item) => (
                <div
                  key={item.id + item.service}
                  className={`bg-slate-900/70 border rounded-2xl p-5 space-y-3 ${
                    item.isNew
                      ? "border-emerald-500/50 shadow-[0_0_20px_rgba(16,185,129,0.12)]"
                      : "border-slate-800"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-slate-800 text-white">
                        {item.id}
                      </span>
                      <span className="text-sm font-semibold text-slate-200">
                        {item.service}
                      </span>
                      <span className="text-xs font-mono text-slate-500">
                        {item.version}
                      </span>
                    </div>
                    {item.isNew && (
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        Learned Live
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-400 font-mono">
                    {item.alert}
                  </p>

                  <div className="bg-red-950/40 border border-red-500/30 rounded-xl p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-red-400 mb-1">
                      Armed Veto Rule (Anti-Pattern)
                    </p>
                    <p className="text-xs text-red-200/90 leading-relaxed">
                      {item.antiPattern}
                    </p>
                  </div>

                  <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 mb-1">
                      Verified Recovery Runbook
                    </p>
                    <p className="text-xs text-emerald-200/90 leading-relaxed">
                      {item.verifiedFix}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ===================== TAB 3: TEACH NEW INCIDENT (LIVE RETAIN) ===================== */}
        {tab === "retain" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleRetainForm}
              className="lg:col-span-7 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 space-y-4"
            >
              <div>
                <h2 className="text-base font-bold text-white">
                  Teach BreakOnce a Brand-New Production Scar (Live Retain)
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Commit a new anti-pattern or verified fix directly to Hindsight Cloud, then test it in the War Room to demonstrate instant live learning.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Incident ID
                  </label>
                  <input
                    value={incId}
                    onChange={(e) => setIncId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Service Name
                  </label>
                  <input
                    value={service}
                    onChange={(e) => setService(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">
                    Deploy Version
                  </label>
                  <input
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Alert Pattern
                </label>
                <textarea
                  value={newAlert}
                  onChange={(e) => setNewAlert(e.target.value)}
                  rows={2}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-sm font-mono"
                />
              </div>

              <div className="flex flex-wrap gap-4 text-sm pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-red-300 bg-red-500/10 border border-red-500/30 px-3 py-2 rounded-lg">
                  <input
                    type="radio"
                    checked={outcomeType === "anti-pattern"}
                    onChange={() => setOutcomeType("anti-pattern")}
                  />
                  Anti-Pattern (Failed / Made Outage Worse)
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 rounded-lg">
                  <input
                    type="radio"
                    checked={outcomeType === "verified"}
                    onChange={() => setOutcomeType("verified")}
                  />
                  Verified Fix (Confirmed Working)
                </label>
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  Institutional Knowledge (What NOT to do + Exact Fix)
                </label>
                <textarea
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  rows={3}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 rounded-xl text-sm font-semibold transition disabled:opacity-50"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <PlusCircle className="w-4 h-4" />
                  )}
                  Retain to Hindsight Memory
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedId("CUSTOM");
                    setAlertText(newAlert);
                    setProposedAction(
                      `kubectl scale deployment/${service} --replicas=8`
                    );
                    setTab("warroom");
                  }}
                  className="text-xs px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition"
                >
                  Test This Alert in War Room &rarr;
                </button>
              </div>
            </form>

            {/* Right: Live Demo Playbook */}
            <div className="lg:col-span-5 bg-slate-900/50 border border-slate-800 rounded-2xl p-6 space-y-4">
              <h3 className="text-sm font-bold text-emerald-300">
                60-Second Live Learning Flow
              </h3>
              <ol className="space-y-3 text-xs text-slate-300 list-decimal list-inside leading-relaxed">
                <li>
                  Submit <strong className="text-white">{incId}</strong> on the
                  left to call <code className="text-emerald-300">POST /api/retain</code>{" "}
                  and persist it inside Hindsight Cloud.
                </li>
                <li>
                  Click <strong className="text-white">Test This Alert in War Room</strong> — it preloads the new{" "}
                  <code className="text-amber-300">{service}</code> alert with a
                  risky scaling command.
                </li>
                <li>
                  Hit <strong className="text-emerald-300">Audit Command &amp; Generate Runbook</strong>.
                  Watch the stateless LLM give generic OOM advice while BreakOnce immediately vetoes scaling replicas and outputs the exact browser-pool fix you just taught it.
                </li>
              </ol>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

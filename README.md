# BreakOnce — Self-Learning Incident Memory Agent

**BreakOnce** (*break once, fix forever*) is a production incident triage agent built with **Next.js (App Router)**, **Groq**, and **[Hindsight](https://github.com/vectorize-io/hindsight)** agent memory.

Unlike stateless chatbots that return generic troubleshooting checklists during a 3 AM outage, BreakOnce maintains institutional memory of both **verified runbooks** and **failed anti-patterns**—actively warning on-call engineers before they repeat a fix that previously made an outage worse.

## Architecture

```text
Incoming Alert (UI)
       │
       ▼
Next.js API Route (/api/triage)
       ├──► Stateless Groq LLM (Baseline comparison)
       └──► Hindsight Recall (/memories/recall)
                   │
                   ▼
            Recalled Past Incidents + Anti-Patterns
                   │
                   ▼
            Memory-Grounded Runbook (DO NOT DO + Root Cause + Verified Fix)
                   │
                   ▼
            Closed-Loop Learning (/api/retain ──► Hindsight /memories)
```

## How Hindsight Agent Memory Is Used

- **Retain (`POST /api/seed` & `POST /api/retain`):** Persists structured incident post-mortems, service/deploy versions, verified fixes, and failed attempts (anti-patterns) into a Hindsight memory bank.
- **Recall (`POST /api/triage`):** Retrieves the most relevant past incidents and anti-patterns for any incoming alert before generating the response.
- **Closed-Loop Learning:** Engineers log new verified fixes or failed attempts directly from the console; subsequent alerts immediately reflect the newly retained memory.

Learn more in the [Hindsight Documentation](https://hindsight.vectorize.io/) and [What Is Agent Memory](https://vectorize.io/what-is-agent-memory).

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env.local` in the project root (copy from `.env.example`):
   ```env
   GROQ_API_KEY=gsk_your_groq_key
   HINDSIGHT_API_KEY=your_hindsight_api_key
   HINDSIGHT_BASE_URL=https://api.hindsight.vectorize.io
   HINDSIGHT_BANK_ID=breakonce-prod
   ```

3. Start the development server:
   ```bash
   npm run dev
   ```

4. Open `http://localhost:3000`, click **Seed 6 Post-Mortems**, and run a side-by-side alert triage.

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the repository at [vercel.com/new](https://vercel.com/new).
3. Add the four environment variables from `.env.example` in Vercel Project Settings.
4. Click **Deploy**.

function getConfig() {
  const baseUrl = (
    process.env.HINDSIGHT_BASE_URL || "https://api.hindsight.vectorize.io"
  )
    .trim()
    .replace(/\/$/, "");
  const apiKey = (process.env.HINDSIGHT_API_KEY || "").trim();
  const bankId = (process.env.HINDSIGHT_BANK_ID || "breakonce-prod").trim();

  if (!apiKey) {
    throw new Error(
      "Missing HINDSIGHT_API_KEY. Add it to .env.local (local) or Vercel Environment Variables."
    );
  }

  return {
    baseUrl,
    bankId,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
  };
}

export async function retainMemory(
  content: string,
  context = "production-incident"
) {
  const { baseUrl, bankId, headers } = getConfig();
  const url = `${baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/memories`;

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      items: [{ content, context }],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `Hindsight retain failed (${res.status}) at ${url}: ${errText}`
    );
  }
  return res.json();
}

export async function recallMemory(
  query: string,
  maxTokens = 2048
): Promise<string[]> {
  const { baseUrl, bankId, headers } = getConfig();
  const url = `${baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/memories/recall`;

  const res = await fetch(url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      query,
      max_tokens: maxTokens,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `Hindsight recall failed (${res.status}) at ${url}: ${errText}`
    );
  }

  const data = await res.json();
  const items = data.results || data.memories || [];
  return items.map((item: Record<string, unknown> | string) =>
    typeof item === "string"
      ? item
      : String(item.text || item.content || JSON.stringify(item))
  );
}

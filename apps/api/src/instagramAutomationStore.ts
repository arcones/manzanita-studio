import type { Automation } from "@manzanita/shared";

interface DatabaseQuery {
  sql: string;
  params: string[];
}

interface DatabaseResult {
  success: boolean;
  results: Record<string, unknown>[];
}

export function createInstagramAutomationStore(accountId: string, databaseId: string, apiToken: string) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`;

  async function query(body: DatabaseQuery): Promise<DatabaseResult[]> {
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Cloud database unavailable");
    const result = await response.json() as { success: boolean; result: DatabaseResult[] };
    if (!result.success || result.result?.length !== 1 || result.result.some((entry) => !entry.success)) {
      throw new Error("Cloud database query failed");
    }
    return result.result;
  }

  return {
    async readAutomations(accountId: string, mediaIds: string[]): Promise<Map<string, Automation>> {
      if (!mediaIds.length) return new Map();
      const [result] = await query({
        sql: `SELECT media_id, configuration FROM instagram_automations
              WHERE account_id = ? AND media_id IN (${mediaIds.map(() => "?").join(", ")})`,
        params: [accountId, ...mediaIds],
      });
      return new Map(result?.results.map(({ media_id, configuration }) => [
        String(media_id), JSON.parse(String(configuration)) as Automation,
      ]));
    },
    async saveAutomation(accountId: string, automation: Automation) {
      await query({
        sql: `INSERT INTO instagram_automations (account_id, media_id, configuration) VALUES (?, ?, ?)
              ON CONFLICT (account_id, media_id) DO UPDATE SET configuration = excluded.configuration`,
        params: [accountId, automation.mediaId, JSON.stringify(automation)],
      });
    },
  };
}

export type InstagramAutomationStore = ReturnType<typeof createInstagramAutomationStore>;

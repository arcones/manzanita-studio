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
    async hasResourceDelivery(deliveryKey: string) {
      const [result] = await query({
        sql: "SELECT 1 FROM instagram_resource_deliveries WHERE delivery_key = ?",
        params: [deliveryKey],
      });
      return Boolean(result?.results.length);
    },
    async reserveResourceDelivery(deliveryKey: string) {
      const [result] = await query({
        sql: `INSERT INTO instagram_resource_deliveries (delivery_key) VALUES (?)
              ON CONFLICT DO NOTHING RETURNING delivery_key`,
        params: [deliveryKey],
      });
      return Boolean(result?.results.length);
    },
    async markResourceDelivered(deliveryKey: string) {
      await query({
        sql: `INSERT INTO instagram_resource_deliveries (delivery_key, sent) VALUES (?, 1)
              ON CONFLICT (delivery_key) DO UPDATE SET sent = 1`,
        params: [deliveryKey],
      });
    },
    async releaseResourceDelivery(deliveryKey: string) {
      await query({
        sql: "DELETE FROM instagram_resource_deliveries WHERE delivery_key = ? AND sent = 0",
        params: [deliveryKey],
      });
    },
    async readPrivateReplies(accountId: string, commentIds: string[]) {
      if (!commentIds.length) return {};
      const [result] = await query({
        sql: `SELECT comment_id, sent FROM instagram_private_replies
              WHERE account_id = ? AND comment_id IN (SELECT value FROM json_each(?))`,
        params: [accountId, JSON.stringify(commentIds)],
      });
      return Object.fromEntries((result?.results ?? []).map(({ comment_id, sent }) =>
        [String(comment_id), sent === 1 ? "sent" : "unconfirmed"]));
    },
    async reservePrivateReply(accountId: string, commentId: string, activeAutomation?: Automation) {
      const [result] = await query({
        sql: activeAutomation
          ? `INSERT INTO instagram_private_replies (account_id, comment_id)
             SELECT ?, ? WHERE EXISTS (
               SELECT 1 FROM instagram_automations WHERE account_id = ? AND media_id = ? AND configuration = ?
             ) ON CONFLICT DO NOTHING RETURNING comment_id`
          : `INSERT INTO instagram_private_replies (account_id, comment_id) VALUES (?, ?)
             ON CONFLICT DO NOTHING RETURNING comment_id`,
        params: activeAutomation
          ? [accountId, commentId, accountId, activeAutomation.mediaId, JSON.stringify(activeAutomation)]
          : [accountId, commentId],
      });
      return result?.results.length === 1;
    },
    async readPublicReplies(accountId: string, commentIds: string[]) {
      if (!commentIds.length) return {};
      const [result] = await query({
        sql: `SELECT comment_id, public_reply_sent FROM instagram_private_replies
              WHERE account_id = ? AND public_reply_sent IS NOT NULL AND comment_id IN (SELECT value FROM json_each(?))`,
        params: [accountId, JSON.stringify(commentIds)],
      });
      return Object.fromEntries((result?.results ?? []).map(({ comment_id, public_reply_sent }) =>
        [String(comment_id), public_reply_sent === 1 ? "sent" : "unconfirmed"]));
    },
    async reservePublicReply(accountId: string, commentId: string, automation: Automation) {
      const [result] = await query({
        sql: `UPDATE instagram_private_replies SET public_reply_sent = 0
              WHERE account_id = ? AND comment_id = ? AND sent = 1 AND public_reply_sent IS NULL
                AND EXISTS (
                  SELECT 1 FROM instagram_automations WHERE account_id = ? AND media_id = ? AND configuration = ?
                    AND json_extract(configuration, '$.publicRepliesEnabled') = 1
                )
              RETURNING comment_id`,
        params: [accountId, commentId, accountId, automation.mediaId, JSON.stringify(automation)],
      });
      return result?.results.length === 1;
    },
    async finishPublicReply(accountId: string, commentId: string, sent: boolean) {
      await query({
        sql: `UPDATE instagram_private_replies SET public_reply_sent = NULLIF(?, '')
              WHERE account_id = ? AND comment_id = ? AND public_reply_sent = 0`,
        params: [sent ? "1" : "", accountId, commentId],
      });
    },
    async readActiveAutomations(accountId: string): Promise<Automation[]> {
      const [result] = await query({
        sql: `SELECT configuration FROM instagram_automations
              WHERE account_id = ? AND json_extract(configuration, '$.enabled') = 1
                AND json_extract(configuration, '$.testMode') = 0`,
        params: [accountId],
      });
      return result?.results.map(({ configuration }) => JSON.parse(String(configuration)) as Automation) ?? [];
    },
    async markPrivateReplySent(accountId: string, commentId: string) {
      await query({
        sql: "UPDATE instagram_private_replies SET sent = 1 WHERE account_id = ? AND comment_id = ?",
        params: [accountId, commentId],
      });
    },
    async releasePrivateReply(accountId: string, commentId: string) {
      await query({
        sql: "DELETE FROM instagram_private_replies WHERE account_id = ? AND comment_id = ? AND sent = 0",
        params: [accountId, commentId],
      });
    },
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

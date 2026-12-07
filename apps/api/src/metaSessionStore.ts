import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { Automation } from "@manzanita/shared";

export interface MetaAccount {
  id: string;
  username: string;
  accessToken: string;
}

interface DatabaseQuery {
  sql: string;
  params: string[];
}

interface DatabaseResult {
  success: boolean;
  results: Record<string, unknown>[];
}

export const SESSION_SECONDS = 30 * 24 * 60 * 60;

export function createMetaSessionStore(accountId: string, databaseId: string, apiToken: string, encryptionKey: Buffer) {
  if (encryptionKey.length !== 32) throw new Error("Meta storage requires a 32-byte encryption key");
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`;

  async function query(body: DatabaseQuery | { batch: DatabaseQuery[] }): Promise<DatabaseResult[]> {
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Cloud database unavailable");
    const result = await response.json() as { success: boolean; result: DatabaseResult[] };
    const expectedResults = "batch" in body ? body.batch.length : 1;
    if (!result.success || result.result?.length !== expectedResults || result.result.some((entry) => !entry.success)) {
      throw new Error("Cloud database query failed");
    }
    return result.result;
  }

  function encrypt(value: MetaAccount | MetaAccount[], context: string): string {
    const nonce = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", encryptionKey, nonce);
    cipher.setAAD(Buffer.from(context));
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString("base64");
  }

  function sessionHash(sessionId: string): string {
    return createHash("sha256").update(sessionId).digest("hex");
  }

  function decrypt(value: string, context: string) {
    const bytes = Buffer.from(value, "base64");
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey, bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"));
  }

  return {
    async claimLegacyConnection(identityUserId: string, accountId: string) {
      await query({
        sql: "UPDATE instagram_connections SET identity_user_id = ? WHERE account_id = ? AND identity_user_id IS NULL",
        params: [identityUserId, accountId],
      });
    },
    async readIdentityConnections(identityUserId: string): Promise<MetaAccount[]> {
      const [result] = await query({
        sql: "SELECT account_id, encrypted_account FROM instagram_connections WHERE identity_user_id = ? AND (token_expires_at IS NULL OR token_expires_at > ?)",
        params: [identityUserId, String(Math.floor(Date.now() / 1000))],
      });
      return result?.results.map(({ account_id, encrypted_account }) =>
        decrypt(String(encrypted_account), `connection:${String(account_id)}`)) ?? [];
    },
    async hasIdentityConnection(identityUserId: string) {
      const [result] = await query({
        sql: "SELECT 1 FROM instagram_connections WHERE identity_user_id = ? LIMIT 1",
        params: [identityUserId],
      });
      return Boolean(result?.results.length);
    },
    async saveIdentityConnections(identityUserId: string, accounts: MetaAccount[], tokenExpiresIn?: number) {
      const now = Math.floor(Date.now() / 1000);
      const expiresAt = tokenExpiresIn && tokenExpiresIn > 0 ? String(now + tokenExpiresIn) : "";
      const result = await query({ batch: accounts.map((account) => ({
        sql: `INSERT INTO instagram_connections (account_id, encrypted_account, token_expires_at, updated_at, identity_user_id)
              VALUES (?, ?, NULLIF(?, ''), ?, ?)
              ON CONFLICT (account_id) DO UPDATE SET encrypted_account = excluded.encrypted_account,
                token_expires_at = excluded.token_expires_at, updated_at = excluded.updated_at,
                identity_user_id = excluded.identity_user_id
              WHERE instagram_connections.identity_user_id IS NULL OR instagram_connections.identity_user_id = excluded.identity_user_id
              RETURNING account_id`,
        params: [account.id, encrypt(account, `connection:${account.id}`), expiresAt, String(now), identityUserId],
      })) });
      return result.some(({ results }) => results.length > 0);
    },
    async save(sessionId: string, accounts: MetaAccount[], seconds: number, tokenExpiresIn?: number) {
      const hash = sessionHash(sessionId);
      const now = Math.floor(Date.now() / 1000);
      const expiresAt = tokenExpiresIn && tokenExpiresIn > 0 ? String(now + tokenExpiresIn) : "";
      await query({ batch: [
        {
          sql: "DELETE FROM meta_sessions WHERE expires_at <= ?",
          params: [String(now)],
        },
        ...accounts.map((account) => ({
          sql: `INSERT INTO instagram_connections (account_id, encrypted_account, token_expires_at, updated_at)
                VALUES (?, ?, NULLIF(?, ''), ?)
                ON CONFLICT (account_id) DO UPDATE SET encrypted_account = excluded.encrypted_account,
                  token_expires_at = excluded.token_expires_at, updated_at = excluded.updated_at
                WHERE instagram_connections.identity_user_id IS NULL`,
          params: [account.id, encrypt(account, `connection:${account.id}`), expiresAt, String(now)],
        })),
        {
          sql: "INSERT INTO meta_sessions (session_hash, encrypted_accounts, expires_at) VALUES (?, ?, ?)",
          params: [hash, encrypt(accounts, `session:${hash}`), String(now + seconds)],
        },
      ] });
    },
    async read(sessionId: string): Promise<MetaAccount[] | null> {
      const hash = sessionHash(sessionId);
      const [result] = await query({
        sql: "SELECT encrypted_accounts FROM meta_sessions WHERE session_hash = ? AND expires_at > ?",
        params: [hash, String(Math.floor(Date.now() / 1000))],
      });
      const value = result?.results[0]?.encrypted_accounts;
      if (typeof value !== "string") return null;
      return decrypt(value, `session:${hash}`);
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
    async delete(sessionId: string) {
      await query({ sql: "DELETE FROM meta_sessions WHERE session_hash = ?", params: [sessionHash(sessionId)] });
    },
  };
}

export type MetaSessionStore = ReturnType<typeof createMetaSessionStore>;

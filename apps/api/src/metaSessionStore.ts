import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export interface MetaAccount {
  id: string;
  username: string;
  accessToken: string;
}

export const SESSION_SECONDS = 8 * 60 * 60;

export function createMetaSessionStore(url: string, token: string, encryptionKey: Buffer) {
  if (new URL(url).protocol !== "https:" || encryptionKey.length !== 32) {
    throw new Error("Meta sessions require HTTPS cloud storage and a 32-byte encryption key");
  }

  async function redis(command: (string | number)[]): Promise<string | null> {
    const response = await fetch(url, {
      method: "POST",
      redirect: "error",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Cloud storage unavailable");
    const body = await response.json() as { result: string | null; error?: string };
    if (body.error) throw new Error("Cloud storage command failed");
    return body.result;
  }

  function sessionKey(sessionId: string): string {
    return `manzanita:meta:session:${createHash("sha256").update(sessionId).digest("hex")}`;
  }

  return {
    async save(sessionId: string, accounts: MetaAccount[], seconds = SESSION_SECONDS) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", encryptionKey, nonce);
      const key = sessionKey(sessionId);
      cipher.setAAD(Buffer.from(key));
      const encrypted = Buffer.concat([cipher.update(JSON.stringify(accounts)), cipher.final()]);
      const value = Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString("base64");
      await redis(["SET", key, value, "EX", seconds]);
    },
    async read(sessionId: string): Promise<MetaAccount[] | null> {
      const key = sessionKey(sessionId);
      const value = await redis(["GET", key]);
      if (value === null) return null;
      const bytes = Buffer.from(value, "base64");
      const decipher = createDecipheriv("aes-256-gcm", encryptionKey, bytes.subarray(0, 12));
      decipher.setAAD(Buffer.from(key));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"));
    },
    async delete(sessionId: string) {
      await redis(["DEL", sessionKey(sessionId)]);
    },
  };
}

export type MetaSessionStore = ReturnType<typeof createMetaSessionStore>;

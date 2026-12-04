import { createHmac, timingSafeEqual } from "node:crypto";

const SIGNATURE_PREFIX = "sha256=";

export function isValidWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined, appSecret: string): boolean {
  if (!signatureHeader?.startsWith(SIGNATURE_PREFIX)) return false;
  const receivedSignature = Buffer.from(signatureHeader.slice(SIGNATURE_PREFIX.length), "hex");
  const expectedSignature = createHmac("sha256", appSecret).update(rawBody).digest();
  return receivedSignature.length === expectedSignature.length && timingSafeEqual(receivedSignature, expectedSignature);
}

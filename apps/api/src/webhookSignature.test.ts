import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { isValidWebhookSignature } from "./webhookSignature.js";

const appSecret = "test-app-secret";
const rawBody = Buffer.from('{"object":"instagram"}');
const validSignature = `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;

describe("isValidWebhookSignature", () => {
  it("accepts the signature computed with the app secret", () => {
    expect(isValidWebhookSignature(rawBody, validSignature, appSecret)).toBe(true);
  });

  it("rejects a signature computed with another secret", () => {
    expect(isValidWebhookSignature(rawBody, validSignature, "other-secret")).toBe(false);
  });

  it("rejects a tampered body", () => {
    expect(isValidWebhookSignature(Buffer.from('{"object":"page"}'), validSignature, appSecret)).toBe(false);
  });

  it("rejects missing or malformed headers", () => {
    expect(isValidWebhookSignature(rawBody, undefined, appSecret)).toBe(false);
    expect(isValidWebhookSignature(rawBody, "sha256=zz", appSecret)).toBe(false);
    expect(isValidWebhookSignature(rawBody, validSignature.replace("sha256=", ""), appSecret)).toBe(false);
  });
});

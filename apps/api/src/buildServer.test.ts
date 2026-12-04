import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildServer } from "./buildServer.js";

const configuration = { appSecret: "test-app-secret", webhookVerifyToken: "test-verify-token" };
const webhookServer = () => buildServer({ webhook: configuration });
const body = JSON.stringify({ object: "instagram", entry: [] });
const signatureFor = (payload: string) => `sha256=${createHmac("sha256", configuration.appSecret).update(payload).digest("hex")}`;

describe("webhook endpoint", () => {
  it("answers the Meta verification challenge when the token matches", async () => {
    const server = webhookServer();
    const response = await server.inject({
      method: "GET",
      url: "/webhook?hub.mode=subscribe&hub.verify_token=test-verify-token&hub.challenge=12345",
    });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe("12345");
  });

  it("rejects the verification challenge with a wrong token", async () => {
    const server = webhookServer();
    const response = await server.inject({
      method: "GET",
      url: "/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=12345",
    });
    expect(response.statusCode).toBe(403);
  });

  it("accepts a correctly signed event", async () => {
    const server = webhookServer();
    const response = await server.inject({
      method: "POST",
      url: "/webhook",
      headers: { "content-type": "application/json", "x-hub-signature-256": signatureFor(body) },
      payload: body,
    });
    expect(response.statusCode).toBe(200);
  });

  it("rejects an event with a bad signature", async () => {
    const server = webhookServer();
    const response = await server.inject({
      method: "POST",
      url: "/webhook",
      headers: { "content-type": "application/json", "x-hub-signature-256": "sha256=deadbeef" },
      payload: body,
    });
    expect(response.statusCode).toBe(401);
  });
});

import type { FastifyInstance } from "fastify";
import { isValidWebhookSignature } from "./webhookSignature.js";

export interface WebhookConfiguration {
  appSecret: string;
  webhookVerifyToken: string;
}

interface VerificationQuery {
  "hub.mode"?: string;
  "hub.verify_token"?: string;
  "hub.challenge"?: string;
}

export function registerWebhookRoutes(server: FastifyInstance, configuration: WebhookConfiguration): void {
  server.get<{ Querystring: VerificationQuery }>("/webhook", async (request, reply) => {
    const query = request.query;
    const isSubscribeRequest = query["hub.mode"] === "subscribe";
    if (isSubscribeRequest && query["hub.verify_token"] === configuration.webhookVerifyToken) {
      return reply.type("text/plain").send(query["hub.challenge"] ?? "");
    }
    return reply.code(403).send();
  });

  server.post("/webhook", async (request, reply) => {
    const signature = request.headers["x-hub-signature-256"];
    const signatureHeader = Array.isArray(signature) ? signature[0] : signature;
    if (!request.rawBody || !isValidWebhookSignature(request.rawBody, signatureHeader, configuration.appSecret)) {
      return reply.code(401).send();
    }
    request.log.info({ webhookPayload: request.body }, "webhook received");
    return reply.code(200).send();
  });
}

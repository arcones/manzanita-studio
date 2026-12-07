import { createNetlifyIdentity } from "./netlifyIdentity.js";
import { AutomationStore } from "./automationStore.js";
import { buildServer } from "./buildServer.js";
import { SimulatedActivityStore } from "./simulatedActivityStore.js";
import { createInstagramAutomationStore } from "./instagramAutomationStore.js";
import type { InstagramConfiguration } from "./registerInstagramRoutes.js";

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function loadInstagramConfiguration(): InstagramConfiguration {
  const origin = new URL(requiredEnvironment("META_PUBLIC_ORIGIN"));
  const graphVersion = requiredEnvironment("META_GRAPH_VERSION");
  const accountId = requiredEnvironment("INSTAGRAM_ACCOUNT_ID");
  const ownerId = requiredEnvironment("STUDIO_OWNER_ID");
  const localHttp = origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname);
  if ((!localHttp && origin.protocol !== "https:") || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash ||
      !/^v\d+\.\d+$/.test(graphVersion) || !/^\d+$/.test(accountId)) {
    throw new Error("Invalid public origin, Graph API version or Instagram account ID");
  }
  return {
    accountId,
    accessToken: process.env.INSTAGRAM_ACCESS_TOKEN?.trim(),
    privateRepliesEnabled: process.env.INSTAGRAM_PRIVATE_REPLIES_ENABLED === "true",
    graphVersion,
    publicOrigin: origin.origin,
    ownerId,
    readIdentityUser: createNetlifyIdentity(requiredEnvironment("NETLIFY_IDENTITY_ORIGIN")),
    automations: createInstagramAutomationStore(
      requiredEnvironment("CLOUDFLARE_ACCOUNT_ID"),
      requiredEnvironment("CLOUDFLARE_D1_DATABASE_ID"),
      requiredEnvironment("CLOUDFLARE_D1_API_TOKEN"),
    ),
  };
}

const appSecret = process.env.META_APP_SECRET;
const webhookVerifyToken = process.env.WEBHOOK_VERIFY_TOKEN;
const webhook = appSecret && webhookVerifyToken ? { appSecret, webhookVerifyToken } : undefined;

const port = Number(process.env.PORT ?? 3000);
const instagram = process.env.APP_MODE === "meta" ? loadInstagramConfiguration() : undefined;
const server = buildServer(instagram ? { instagram } : {
  webhook,
  automationStore: new AutomationStore("data/local-automations.json"),
  simulatedActivityStore: new SimulatedActivityStore("data/local-simulated-activity.json"),
});
await server.listen({ port, host: process.env.BIND_HOST ?? "127.0.0.1" });
if (!instagram && !webhook) server.log.info("Webhook routes disabled: META_APP_SECRET and WEBHOOK_VERIFY_TOKEN are not set");

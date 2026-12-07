import { createNetlifyIdentity } from "./netlifyIdentity.js";
import { AutomationStore } from "./automationStore.js";
import { buildServer } from "./buildServer.js";
import { SimulatedActivityStore } from "./simulatedActivityStore.js";
import { createMetaSessionStore } from "./metaSessionStore.js";
import type { MetaConfiguration } from "./registerMetaRoutes.js";

function requiredEnvironment(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function loadMetaConfiguration(): MetaConfiguration {
  const origin = new URL(requiredEnvironment("META_PUBLIC_ORIGIN"));
  const graphVersion = requiredEnvironment("META_GRAPH_VERSION");
  const loginConfigurationId = requiredEnvironment("META_LOGIN_CONFIG_ID");
  const allowedAccountIds = new Set((process.env.META_ALLOWED_IG_IDS ?? "").split(",").map((id) => id.trim()).filter(Boolean));
  const localHttp = origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname);
  if ((!localHttp && origin.protocol !== "https:") || !/^v\d+\.\d+$/.test(graphVersion) || !/^\d+$/.test(loginConfigurationId) ||
      [...allowedAccountIds].some((id) => !/^\d+$/.test(id))) {
    throw new Error("Invalid Meta origin, Graph API version, login configuration or Instagram allowlist");
  }
  const identityOrigin = process.env.NETLIFY_IDENTITY_ORIGIN?.trim();
  const identityUserId = process.env.STUDIO_LEGACY_IDENTITY_USER_ID?.trim();
  const legacyAccountId = process.env.STUDIO_LEGACY_IG_ID?.trim();
  if ((!identityOrigin && !allowedAccountIds.size) ||
      ((identityUserId || legacyAccountId) && (!identityOrigin || !identityUserId || !legacyAccountId ||
        !/^\d+$/.test(legacyAccountId) || (allowedAccountIds.size > 0 && !allowedAccountIds.has(legacyAccountId))))) {
    throw new Error("Invalid Netlify Identity or legacy account configuration");
  }
  return {
    appId: requiredEnvironment("META_APP_ID"),
    loginConfigurationId,
    appSecret: requiredEnvironment("META_APP_SECRET"),
    graphVersion,
    publicOrigin: origin.origin,
    allowedAccountIds,
    identity: identityOrigin ? {
      readUser: createNetlifyIdentity(identityOrigin),
      legacyConnection: identityUserId && legacyAccountId ? { identityUserId, accountId: legacyAccountId } : undefined,
    } : undefined,
    sessions: createMetaSessionStore(
      requiredEnvironment("CLOUDFLARE_ACCOUNT_ID"),
      requiredEnvironment("CLOUDFLARE_D1_DATABASE_ID"),
      requiredEnvironment("CLOUDFLARE_D1_API_TOKEN"),
      Buffer.from(requiredEnvironment("META_SESSION_ENCRYPTION_KEY"), "base64"),
    ),
  };
}

const appSecret = process.env.META_APP_SECRET;
const webhookVerifyToken = process.env.WEBHOOK_VERIFY_TOKEN;
const webhook = appSecret && webhookVerifyToken ? { appSecret, webhookVerifyToken } : undefined;

const port = Number(process.env.PORT ?? 3000);
const meta = process.env.APP_MODE === "meta" ? loadMetaConfiguration() : undefined;
const server = buildServer(meta ? { meta } : {
  webhook,
  automationStore: new AutomationStore("data/local-automations.json"),
  simulatedActivityStore: new SimulatedActivityStore("data/local-simulated-activity.json"),
});
await server.listen({ port, host: process.env.BIND_HOST ?? "127.0.0.1" });
if (!meta && !webhook) server.log.info("Webhook routes disabled: META_APP_SECRET and WEBHOOK_VERIFY_TOKEN are not set");

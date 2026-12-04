import { AutomationStore } from "./automationStore.js";
import { buildServer } from "./buildServer.js";
import { SimulatedActivityStore } from "./simulatedActivityStore.js";

const appSecret = process.env.META_APP_SECRET;
const webhookVerifyToken = process.env.WEBHOOK_VERIFY_TOKEN;
const webhook = appSecret && webhookVerifyToken ? { appSecret, webhookVerifyToken } : undefined;

const port = Number(process.env.PORT ?? 3000);
const server = buildServer({
  webhook,
  automationStore: new AutomationStore("data/local-automations.json"),
  simulatedActivityStore: new SimulatedActivityStore("data/local-simulated-activity.json"),
});
await server.listen({ port, host: "127.0.0.1" });
if (!webhook) server.log.info("Webhook routes disabled: META_APP_SECRET and WEBHOOK_VERIFY_TOKEN are not set");

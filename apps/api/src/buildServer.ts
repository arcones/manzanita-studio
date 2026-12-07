import Fastify from "fastify";
import { AutomationStore } from "./automationStore.js";
import { checkLinkAccessibility, type LinkChecker } from "./linkChecker.js";
import { registerAutomationRoutes } from "./registerAutomationRoutes.js";
import { registerSimulationRoutes } from "./registerSimulationRoutes.js";
import { SimulatedActivityStore } from "./simulatedActivityStore.js";
import { registerWebhookRoutes, type WebhookConfiguration } from "./registerWebhookRoutes.js";
import { registerInstagramRoutes, type InstagramConfiguration } from "./registerInstagramRoutes.js";

export interface ServerConfiguration {
  webhook?: WebhookConfiguration;
  automationStore?: AutomationStore;
  linkChecker?: LinkChecker;
  simulatedActivityStore?: SimulatedActivityStore;
  instagram?: InstagramConfiguration;
}

export function buildServer(configuration: ServerConfiguration) {
  const server = Fastify({ logger: !configuration.instagram });

  if (configuration.instagram) {
    registerInstagramRoutes(server, configuration.instagram);
    return server;
  }

  server.addContentTypeParser("application/json", { parseAs: "buffer" }, (request, rawBody, done) => {
    request.rawBody = rawBody as Buffer;
    try {
      done(null, JSON.parse((rawBody as Buffer).toString("utf8")));
    } catch (error) {
      done(error as Error, undefined);
    }
  });

  const simulatedActivityStore = configuration.simulatedActivityStore ?? new SimulatedActivityStore();
  registerAutomationRoutes(
    server,
    configuration.automationStore ?? new AutomationStore(),
    configuration.linkChecker ?? checkLinkAccessibility,
    simulatedActivityStore,
  );
  registerSimulationRoutes(server, simulatedActivityStore);
  if (configuration.webhook) registerWebhookRoutes(server, configuration.webhook);

  return server;
}

declare module "fastify" {
  interface FastifyRequest {
    rawBody?: Buffer;
  }
}

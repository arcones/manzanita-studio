import type { FastifyInstance } from "fastify";
import type { Automation, CommentDelivery } from "@manzanita/shared";
import type { AutomationStore } from "./automationStore.js";
import type { LinkChecker } from "./linkChecker.js";
import { SAMPLE_POSTS, type SamplePost } from "./localSamplePosts.js";
import type { SimulatedActivityStore } from "./simulatedActivityStore.js";

function deliveriesOf(post: SamplePost, simulatedActivityStore: SimulatedActivityStore): Record<string, CommentDelivery> {
  return Object.fromEntries(
    post.comments.map(({ id }) => [id, { ...post.deliveries[id], ...simulatedActivityStore.get(id) }]),
  );
}

export function registerAutomationRoutes(
  server: FastifyInstance,
  automationStore: AutomationStore,
  checkLink: LinkChecker,
  simulatedActivityStore: SimulatedActivityStore,
): void {
  server.get("/api/posts", async () =>
    SAMPLE_POSTS.map((post) => ({
      ...post,
      deliveries: deliveriesOf(post, simulatedActivityStore),
      automation: automationStore.getOrDefault(post.mediaId),
    })),
  );

  server.post<{ Body: { url?: string } }>("/api/check-link", async (request, reply) => {
    const url = request.body?.url;
    if (typeof url !== "string" || url.trim().length === 0) return reply.code(400).send();
    return checkLink(url);
  });

  server.put<{ Params: { mediaId: string }; Body: Automation }>("/api/posts/:mediaId/automation", async (request, reply) => {
    const isKnownPost = SAMPLE_POSTS.some((post) => post.mediaId === request.params.mediaId);
    if (!isKnownPost) return reply.code(404).send();
    return automationStore.save({ ...request.body, mediaId: request.params.mediaId });
  });
}

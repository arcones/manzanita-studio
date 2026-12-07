import type { FastifyInstance } from "fastify";
import { createDefaultAutomation, isPrivateReplyWindowOpen, parseInstagramTimestamp, type Automation, type SampleComment } from "@manzanita/shared";
import { automationBodySchema } from "./instagramAutomationSchema.js";
import type { InstagramAutomationStore } from "./instagramAutomationStore.js";
import type { createNetlifyIdentity } from "./netlifyIdentity.js";

export interface InstagramConfiguration {
  accountId: string;
  accessToken?: string;
  privateRepliesEnabled?: boolean;
  graphVersion: string;
  publicOrigin: string;
  ownerId: string;
  readIdentityUser: ReturnType<typeof createNetlifyIdentity>;
  automations: InstagramAutomationStore;
}

class InstagramCredentialUnavailable extends Error {}
class InstagramRequestRejected extends Error {}

interface GraphPage<Item> {
  data: Item[];
  paging?: { next?: string; cursors?: { after?: string } };
}

interface InstagramProfile {
  id?: string;
  username?: string;
}

export function registerInstagramRoutes(server: FastifyInstance, configuration: InstagramConfiguration) {
  const { accountId, accessToken, privateRepliesEnabled, graphVersion, publicOrigin, ownerId, readIdentityUser, automations } = configuration;

  async function graph<Result>(path: string, query: Record<string, string>, payload?: object): Promise<Result> {
    if (!accessToken) throw new InstagramCredentialUnavailable();
    const url = new URL(`https://graph.facebook.com/${graphVersion}/${path}`);
    url.search = new URLSearchParams(query).toString();
    const response = await fetch(url, {
      method: payload ? "POST" : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
      headers: { Authorization: `Bearer ${accessToken}`, ...(payload ? { "Content-Type": "application/json" } : {}) },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: { code?: number } } | null;
      if (response.status === 401 || [102, 190].includes(body?.error?.code ?? 0)) throw new InstagramCredentialUnavailable();
      if (payload && [400, 403, 429].includes(response.status) && typeof body?.error?.code === "number") {
        throw new InstagramRequestRejected();
      }
      throw new Error("Instagram request failed");
    }
    return response.json();
  }

  type AccountParams = { accountId: string };
  type PostParams = AccountParams & { mediaId: string };

  async function readProfile() {
    const profile = await graph<InstagramProfile>(accountId, { fields: "id,username" });
    if (profile.id !== accountId || !profile.username) {
      throw new InstagramCredentialUnavailable();
    }
    return profile;
  }

  async function ownsPost(mediaId: string) {
    if (!/^\d+$/.test(mediaId)) return false;
    const media = await graph<{ owner?: { id?: string } }>(mediaId, { fields: "owner" });
    return media.owner?.id === accountId;
  }

  server.register(async (routes) => {
    routes.addHook("onRequest", async (request, reply) => {
      reply.header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer");
      const token = request.headers.cookie?.split(";").map((part) => part.trim())
        .find((part) => part.startsWith("nf_jwt="))?.slice("nf_jwt=".length);
      const userId = token && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) ? await readIdentityUser(token) : null;
      if (!userId) return reply.code(401).send();
      if (userId !== ownerId) return reply.code(403).send({ message: "Esta cuenta no tiene acceso a Manzanita Studio." });
    });

    routes.setErrorHandler((error, _request, reply) => {
      if (error && typeof error === "object" && "validation" in error) {
        return reply.code(400).send({ message: "La configuración contiene campos no válidos." });
      }
      if (error instanceof InstagramCredentialUnavailable) {
        return reply.code(503).send({ message: "Instagram no está disponible. Revisa el token del servidor." });
      }
      reply.code(502).send({ message: "No se pudo completar la petición. Inténtalo de nuevo." });
    });

    routes.get("/session", async (_request, reply) => {
      try {
        const profile = await readProfile();
        return { accounts: [{ id: accountId, username: profile.username }] };
      } catch (error) {
        if (!(error instanceof InstagramCredentialUnavailable)) throw error;
        return reply.code(200).send({ accounts: [], instagramUnavailable: true });
      }
    });

    routes.get<{ Params: AccountParams; Querystring: { after?: string } }>(
      "/accounts/:accountId/posts",
      { schema: { querystring: { type: "object", properties: { after: { type: "string", maxLength: 2048 } } } } },
      async (request, reply) => {
        if (request.params.accountId !== accountId) return reply.code(404).send();
        const { after } = request.query;
        const page = await graph<GraphPage<{
          id: string; caption?: string; timestamp: string; permalink?: string; like_count?: number; comments_count?: number;
        }>>(`${accountId}/media`, {
          fields: "id,caption,timestamp,permalink,like_count,comments_count",
          limit: "25",
          ...(after ? { after } : {}),
        });
        const savedAutomations = await automations.readAutomations(accountId, page.data.map(({ id }) => id));
        return {
          posts: page.data.map((post) => ({ ...post, automation: savedAutomations.get(post.id) ?? createDefaultAutomation(post.id) })),
          nextCursor: page.paging?.next ? page.paging.cursors?.after : undefined,
        };
      },
    );

    routes.get<{ Params: PostParams }>("/accounts/:accountId/posts/:mediaId/comments", async (request, reply) => {
      const { mediaId } = request.params;
      if (request.params.accountId !== accountId || !await ownsPost(mediaId)) return reply.code(404).send();
      const page = await graph<GraphPage<{
        id: string; text?: string; timestamp: string; from?: { username?: string };
      }>>(`${mediaId}/comments`, { fields: "id,text,timestamp,from{username}", limit: "100" });
      const comments: SampleComment[] = page.data.flatMap(({ id, text, timestamp, from }) =>
        typeof text === "string" ? [{ id, text, timestamp, username: from?.username ?? "" }] : []);
      return {
        comments,
        partial: !!page.paging?.next || comments.length !== page.data.length,
        ...(privateRepliesEnabled && { privateReplies: await automations.readPrivateReplies(accountId, comments.map(({ id }) => id)) }),
      };
    });

    routes.post<{ Params: PostParams & { commentId: string }; Body: { message: string; confirmed: true } }>(
      "/accounts/:accountId/posts/:mediaId/comments/:commentId/private-reply",
      {
        bodyLimit: 8192,
        schema: { body: {
          type: "object",
          required: ["message", "confirmed"],
          properties: { message: { type: "string", minLength: 1, maxLength: 1000 }, confirmed: { const: true } },
        } },
      },
      async (request, reply) => {
        if (!privateRepliesEnabled || request.headers.origin !== publicOrigin) return reply.code(403).send();
        const { mediaId, commentId } = request.params;
        if (request.params.accountId !== accountId || !/^\d+$/.test(commentId) || !await ownsPost(mediaId)) {
          return reply.code(404).send();
        }
        const message = request.body.message.trim();
        if (!message || Buffer.byteLength(message) > 1000) {
          return reply.code(400).send({ message: "Escribe un DM de hasta 1000 bytes." });
        }
        const comment = await graph<{ media?: { id?: string }; timestamp?: string }>(commentId, { fields: "media{id},timestamp" });
        if (comment.media?.id !== mediaId) return reply.code(404).send();
        const now = new Date();
        if (!comment.timestamp || parseInstagramTimestamp(comment.timestamp) > now || !isPrivateReplyWindowOpen(comment.timestamp, now)) {
          return reply.code(409).send({ message: "Este comentario ya no admite un DM." });
        }
        if (!await automations.reservePrivateReply(accountId, commentId)) {
          return reply.code(409).send({ message: "Ya hay un envío registrado para este comentario. Revisa la conversación en Instagram." });
        }
        try {
          const result = await graph<{ message_id?: string }>(`${accountId}/messages`, {}, {
            recipient: { comment_id: commentId },
            message: { text: message },
          });
          if (!result.message_id) throw new Error("Missing Instagram message ID");
          await automations.markPrivateReplySent(accountId, commentId);
          return { status: "sent" };
        } catch (error) {
          if (error instanceof InstagramRequestRejected || error instanceof InstagramCredentialUnavailable) {
            await automations.releasePrivateReply(accountId, commentId);
            return reply.code(422).send({ message: "Instagram rechazó el DM. Revisa los permisos del token y si el comentario ya recibió una respuesta privada." });
          }
          return reply.code(502).send({ message: "Instagram no confirmó el envío. Revisa la conversación antes de intentar otro envío." });
        }
      },
    );

    routes.put<{ Params: PostParams; Body: Omit<Automation, "mediaId" | "enabled" | "testMode"> }>(
      "/accounts/:accountId/posts/:mediaId/automation",
      { schema: { body: automationBodySchema } },
      async (request, reply) => {
        if (request.headers.origin !== publicOrigin) return reply.code(403).send();
        const { mediaId } = request.params;
        if (request.params.accountId !== accountId || !await ownsPost(mediaId)) return reply.code(404).send();
        const automation: Automation = { ...request.body, mediaId, enabled: false, testMode: true };
        await automations.saveAutomation(accountId, automation);
        return automation;
      },
    );
  }, { prefix: "/api/meta" });
}

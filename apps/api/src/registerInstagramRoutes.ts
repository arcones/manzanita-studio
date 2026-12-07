import type { FastifyInstance } from "fastify";
import { createDefaultAutomation, type Automation, type SampleComment } from "@manzanita/shared";
import { automationBodySchema } from "./instagramAutomationSchema.js";
import type { InstagramAutomationStore } from "./instagramAutomationStore.js";
import type { createNetlifyIdentity } from "./netlifyIdentity.js";

export interface InstagramConfiguration {
  accountId: string;
  accessToken?: string;
  graphVersion: string;
  publicOrigin: string;
  ownerId: string;
  readIdentityUser: ReturnType<typeof createNetlifyIdentity>;
  automations: InstagramAutomationStore;
}

class InstagramCredentialUnavailable extends Error {}

interface GraphPage<Item> {
  data: Item[];
  paging?: { next?: string; cursors?: { after?: string } };
}

interface InstagramProfile {
  id?: string;
  user_id?: string;
  username?: string;
}

export function registerInstagramRoutes(server: FastifyInstance, configuration: InstagramConfiguration) {
  const { accountId, accessToken, graphVersion, publicOrigin, ownerId, readIdentityUser, automations } = configuration;

  async function graph<Result>(path: string, query: Record<string, string>): Promise<Result> {
    if (!accessToken) throw new InstagramCredentialUnavailable();
    const url = new URL(`https://graph.instagram.com/${graphVersion}/${path}`);
    url.search = new URLSearchParams(query).toString();
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: { code?: number } } | null;
      if (response.status === 401 || [102, 190].includes(body?.error?.code ?? 0)) throw new InstagramCredentialUnavailable();
      throw new Error("Instagram request failed");
    }
    return response.json();
  }

  type AccountParams = { accountId: string };
  type PostParams = AccountParams & { mediaId: string };

  async function readProfile() {
    const profile = await graph<InstagramProfile>("me", { fields: "id,user_id,username" });
    const instagramUserId = profile.user_id ?? profile.id;
    if (!instagramUserId || !/^\d+$/.test(instagramUserId) ||
        ![profile.id, profile.user_id].includes(accountId) || !profile.username) {
      throw new InstagramCredentialUnavailable();
    }
    return { ...profile, instagramUserId };
  }

  async function ownsPost(mediaId: string) {
    if (!/^\d+$/.test(mediaId)) return false;
    const profile = await readProfile();
    const media = await graph<{ owner?: { id?: string } }>(mediaId, { fields: "owner" });
    const owner = media.owner?.id;
    return Boolean(owner && (owner === profile.id || owner === profile.user_id));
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
        const { instagramUserId } = await readProfile();
        const { after } = request.query;
        const page = await graph<GraphPage<{
          id: string; caption?: string; timestamp: string; permalink?: string; like_count?: number; comments_count?: number;
        }>>(`${instagramUserId}/media`, {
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
      return { comments, partial: !!page.paging?.next || comments.length !== page.data.length };
    });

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

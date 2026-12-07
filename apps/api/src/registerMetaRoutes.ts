import { createHmac, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { createDefaultAutomation, type Automation, type SampleComment } from "@manzanita/shared";
import { automationBodySchema } from "./metaAutomationSchema.js";
import { SESSION_SECONDS, type MetaAccount, type MetaSessionStore } from "./metaSessionStore.js";

export interface MetaConfiguration {
  appId: string;
  loginConfigurationId: string;
  appSecret: string;
  graphVersion: string;
  publicOrigin: string;
  allowedAccountIds: ReadonlySet<string>;
  sessions: MetaSessionStore;
}

interface GraphPage<Item> {
  data: Item[];
  paging?: { next?: string; cursors?: { after?: string } };
}

function readCookie(request: FastifyRequest, name: string): string {
  const value = request.headers.cookie?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : "";
}

export function registerMetaRoutes(server: FastifyInstance, configuration: MetaConfiguration) {
  const { appId, loginConfigurationId, appSecret, graphVersion, publicOrigin, allowedAccountIds, sessions } = configuration;
  const redirectUri = `${publicOrigin}/api/meta/callback`;
  const secure = publicOrigin.startsWith("https:") ? "; Secure" : "";
  const cookiePrefix = secure ? "__Host-" : "";
  const stateCookie = `${cookiePrefix}manzanita_meta_state`;
  const sessionCookie = `${cookiePrefix}manzanita_meta_session`;
  const cookie = (name: string, value: string, seconds: number) =>
    `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure}`;

  async function graph<Result>(path: string, query: Record<string, string>, token?: string): Promise<Result> {
    const url = new URL(`https://graph.facebook.com/${graphVersion}/${path}`);
    const parameters = new URLSearchParams(query);
    if (token) parameters.set("appsecret_proof", createHmac("sha256", appSecret).update(token).digest("hex"));
    url.search = parameters.toString();
    const response = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error("Meta request failed");
    return response.json();
  }

  type AccountParams = { accountId: string };
  type PostParams = AccountParams & { mediaId: string };

  async function getSessionAccounts(request: FastifyRequest) {
    const sessionId = readCookie(request, sessionCookie);
    const accounts = sessionId ? await sessions.read(sessionId) : null;
    return accounts?.filter(({ id }) => allowedAccountIds.has(id)) ?? null;
  }

  async function authorizeAccount(request: FastifyRequest<{ Params: AccountParams }>, reply: FastifyReply) {
    const accounts = await getSessionAccounts(request);
    if (!accounts) {
      reply.code(401).send();
      return;
    }
    const account = accounts.find(({ id }) => id === request.params.accountId);
    if (!account) reply.code(404).send();
    return account;
  }

  async function ownsPost(account: MetaAccount, mediaId: string) {
    if (!/^\d+$/.test(mediaId)) return false;
    const media = await graph<{ owner?: { id: string } }>(mediaId, { fields: "owner" }, account.accessToken);
    return media.owner?.id === account.id;
  }

  server.register(async (routes) => {
    routes.addHook("onRequest", async (_request, reply) => {
      reply.header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer");
    });
    routes.setErrorHandler((error, _request, reply) => {
      if (error && typeof error === "object" && "validation" in error) return reply.code(400).send({ message: "La configuración contiene campos no válidos." });
      reply.code(502).send({ message: "No se pudo completar la conexión con Meta." });
    });

    routes.get("/login", async (request, reply) => {
      const accounts = await getSessionAccounts(request);
      if (accounts?.length) return reply.redirect("/");
      const state = randomBytes(32).toString("hex");
      const authorizationUrl = new URL("https://www.facebook.com/dialog/oauth");
      authorizationUrl.search = new URLSearchParams({
        client_id: appId, redirect_uri: redirectUri, state, response_type: "code",
        config_id: loginConfigurationId, override_default_response_type: "true", prompt: "login",
      }).toString();
      return reply.header("Set-Cookie", cookie(stateCookie, state, 600)).redirect(authorizationUrl.toString());
    });

    routes.get<{ Querystring: { code?: string; state?: string } }>("/callback", async (request, reply) => {
      const clearState = cookie(stateCookie, "", 0);
      reply.header("Set-Cookie", clearState);
      const { state, code } = request.query;
      if (!code || !state || state !== readCookie(request, stateCookie)) return reply.redirect("/?meta=failed");
      try {
        const { access_token: accessToken, expires_in: expiresIn } = await graph<{ access_token: string; expires_in?: number }>("oauth/access_token", {
          client_id: appId, client_secret: appSecret, redirect_uri: redirectUri, code,
        });
        if (!accessToken) return reply.redirect("/?meta=failed");
        const verifiedAccounts = await Promise.allSettled([...allowedAccountIds].map(async (id): Promise<MetaAccount> => {
          const account = await graph<{ id: string; username: string; media?: GraphPage<{ id: string }> }>(encodeURIComponent(id), {
            fields: "id,username,media.limit(1){id}",
          }, accessToken);
          if (account.id !== id || !account.username || !Array.isArray(account.media?.data)) {
            throw new Error("Instagram account access could not be verified");
          }
          return { id, username: account.username, accessToken };
        }));
        const accounts = verifiedAccounts.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
        if (!accounts.length) return reply.redirect("/?meta=no-account");

        const sessionId = randomBytes(32).toString("hex");
        const previousSession = readCookie(request, sessionCookie);
        if (previousSession) await sessions.delete(previousSession);
        const seconds = Math.min(SESSION_SECONDS, expiresIn && expiresIn > 0 ? expiresIn : SESSION_SECONDS);
        await sessions.save(sessionId, accounts, seconds, expiresIn);
        return reply.header("Set-Cookie", [clearState, cookie(sessionCookie, sessionId, seconds)]).redirect("/");
      } catch {
        return reply.redirect("/?meta=failed");
      }
    });

    routes.get("/session", async (request, reply) => {
      const accounts = await getSessionAccounts(request);
      if (!accounts) return reply.code(401).send();
      return { accounts: accounts.map(({ id, username }) => ({ id, username })) };
    });

    routes.get<{ Params: AccountParams; Querystring: { after?: string } }>("/accounts/:accountId/posts", async (request, reply) => {
      const account = await authorizeAccount(request, reply);
      if (!account) return;
      const { after } = request.query;
      const page = await graph<GraphPage<{
        id: string; caption?: string; timestamp: string; permalink?: string; like_count?: number; comments_count?: number;
      }>>(`${encodeURIComponent(account.id)}/media`, {
        fields: "id,caption,timestamp,permalink,like_count,comments_count",
        limit: "25",
        ...(after ? { after } : {}),
      }, account.accessToken);
      const automations = await sessions.readAutomations(account.id, page.data.map(({ id }) => id));
      return {
        posts: page.data.map((post) => ({ ...post, automation: automations.get(post.id) ?? createDefaultAutomation(post.id) })),
        nextCursor: page.paging?.next ? page.paging.cursors?.after : undefined,
      };
    });

    routes.get<{ Params: PostParams }>("/accounts/:accountId/posts/:mediaId/comments", async (request, reply) => {
      const account = await authorizeAccount(request, reply);
      if (!account) return;
      const { mediaId } = request.params;
      if (!await ownsPost(account, mediaId)) return reply.code(404).send();
      const page = await graph<GraphPage<{
        id: string; text?: string; timestamp: string; from?: { username?: string };
      }>>(`${mediaId}/comments`, { fields: "id,text,timestamp,from{username}", limit: "100" }, account.accessToken);
      const comments: SampleComment[] = page.data.flatMap(({ id, text, timestamp, from }) =>
        typeof text === "string" ? [{ id, text, timestamp, username: from?.username ?? "" }] : []);
      return { comments, partial: !!page.paging?.next || comments.length !== page.data.length };
    });

    routes.put<{ Params: PostParams; Body: Omit<Automation, "mediaId" | "enabled" | "testMode"> }>(
      "/accounts/:accountId/posts/:mediaId/automation",
      { schema: { body: automationBodySchema } },
      async (request, reply) => {
        if (request.headers.origin !== publicOrigin) return reply.code(403).send();
        const account = await authorizeAccount(request, reply);
        if (!account) return;
        const { mediaId } = request.params;
        if (!await ownsPost(account, mediaId)) return reply.code(404).send();
        const automation: Automation = { ...request.body, mediaId, enabled: false, testMode: true };
        await sessions.saveAutomation(account.id, automation);
        return automation;
      },
    );

    routes.post("/logout", async (request, reply) => {
      if (request.headers.origin !== publicOrigin) return reply.code(403).send();
      const sessionId = readCookie(request, sessionCookie);
      if (sessionId) await sessions.delete(sessionId);
      return reply.header("Set-Cookie", cookie(sessionCookie, "", 0)).code(204).send();
    });
  }, { prefix: "/api/meta" });
}

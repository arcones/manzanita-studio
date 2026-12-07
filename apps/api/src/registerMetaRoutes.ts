import { createHmac, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { createDefaultAutomation, type Automation, type SampleComment } from "@manzanita/shared";
import { automationBodySchema } from "./metaAutomationSchema.js";
import type { NetlifyIdentityConfiguration } from "./netlifyIdentity.js";
import { SESSION_SECONDS, type MetaAccount, type MetaSessionStore } from "./metaSessionStore.js";

export interface MetaConfiguration {
  appId: string;
  loginConfigurationId: string;
  appSecret: string;
  graphVersion: string;
  publicOrigin: string;
  allowedAccountIds: ReadonlySet<string>;
  sessions: MetaSessionStore;
  identity?: NetlifyIdentityConfiguration;
}

class MetaAccessExpired extends Error {}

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
  const { appId, loginConfigurationId, appSecret, graphVersion, publicOrigin, allowedAccountIds, sessions, identity } = configuration;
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
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: { code?: number } } | null;
      if (token && [102, 190].includes(body?.error?.code ?? 0)) throw new MetaAccessExpired();
      throw new Error("Meta request failed");
    }
    return response.json();
  }

  type AccountParams = { accountId: string };
  type PostParams = AccountParams & { mediaId: string };

  async function readIdentityUser(request: FastifyRequest) {
    const token = request.headers.cookie?.split(";").map((part) => part.trim())
      .find((part) => part.startsWith("nf_jwt="))?.slice("nf_jwt=".length);
    return identity && token && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) ? identity.readUser(token) : null;
  }

  function stateForUser(state: string, userId: string | null) {
    return userId ? createHmac("sha256", appSecret).update(JSON.stringify([state, userId])).digest("hex") : state;
  }

  async function getSessionAccounts(request: FastifyRequest, userId?: string | null) {
    if (identity) {
      const identityUserId = userId === undefined ? await readIdentityUser(request) : userId;
      if (!identityUserId) return null;
      if (identity.legacyConnection?.identityUserId === identityUserId) {
        await sessions.claimLegacyConnection(identityUserId, identity.legacyConnection.accountId);
      }
      const accounts = await sessions.readIdentityConnections(identityUserId);
      return accounts.filter(({ id }) => !allowedAccountIds.size || allowedAccountIds.has(id));
    }
    const sessionId = readCookie(request, sessionCookie);
    const accounts = sessionId ? await sessions.read(sessionId) : null;
    return accounts?.filter(({ id }) => allowedAccountIds.has(id)) ?? null;
  }

  async function listAssignedAccountIds(accessToken: string) {
    const ids = new Set<string>();
    const cursors = new Set<string>();
    let after: string | undefined;
    do {
      const page: GraphPage<{ id: string }> = await graph("me/assigned_instagram_accounts", {
        fields: "id", limit: "100", ...(after ? { after } : {}),
      }, accessToken);
      for (const { id } of page.data) if (/^\d+$/.test(id)) ids.add(id);
      after = page.paging?.next ? page.paging.cursors?.after : undefined;
      if (!after || cursors.has(after)) break;
      cursors.add(after);
    } while (true);
    return [...ids];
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
      if (error instanceof MetaAccessExpired) return reply.code(409).send({ message: "Vuelve a conectar Instagram." });
      reply.code(502).send({ message: "No se pudo completar la conexión con Meta." });
    });

    routes.get("/login-method", async () => ({ identity: Boolean(identity) }));

    routes.get("/login", async (request, reply) => {
      const userId = await readIdentityUser(request);
      if (identity ? !userId : (await getSessionAccounts(request))?.length) return reply.redirect("/");
      const state = randomBytes(32).toString("hex");
      const authorizationUrl = new URL("https://www.facebook.com/dialog/oauth");
      authorizationUrl.search = new URLSearchParams({
        client_id: appId, redirect_uri: redirectUri, state, response_type: "code",
        config_id: loginConfigurationId, override_default_response_type: "true",
        ...(identity ? { prompt: "login" } : {}),
      }).toString();
      return reply.header("Set-Cookie", cookie(stateCookie, stateForUser(state, userId), 600)).redirect(authorizationUrl.toString());
    });

    routes.get<{ Querystring: { code?: string; state?: string } }>("/callback", async (request, reply) => {
      const clearState = cookie(stateCookie, "", 0);
      reply.header("Set-Cookie", clearState);
      const { state, code } = request.query;
      const userId = await readIdentityUser(request);
      if (identity && !userId) return reply.redirect("/");
      if (!code || !state || !/^[a-f0-9]{64}$/.test(state) || stateForUser(state, userId) !== readCookie(request, stateCookie)) {
        return reply.redirect("/?meta=failed");
      }
      try {
        const { access_token: accessToken, expires_in: expiresIn } = await graph<{ access_token: string; expires_in?: number }>("oauth/access_token", {
          client_id: appId, client_secret: appSecret, redirect_uri: redirectUri, code,
        });
        if (!accessToken) return reply.redirect("/?meta=failed");
        const candidateIds = allowedAccountIds.size ? [...allowedAccountIds] : await listAssignedAccountIds(accessToken);
        const requestedAccountIds = candidateIds.filter((id) =>
          identity?.legacyConnection?.accountId !== id || identity.legacyConnection.identityUserId === userId);
        const verifiedAccounts = await Promise.allSettled(requestedAccountIds.map(async (id): Promise<MetaAccount> => {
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

        if (userId) {
          const linked = await sessions.saveIdentityConnections(userId, accounts, expiresIn);
          return reply.redirect(linked ? "/" : "/?meta=already-linked");
        }
        const sessionId = randomBytes(32).toString("hex");
        const previousSession = readCookie(request, sessionCookie);
        const seconds = Math.min(SESSION_SECONDS, expiresIn && expiresIn > 0 ? expiresIn : SESSION_SECONDS);
        await sessions.save(sessionId, accounts, seconds, expiresIn);
        if (previousSession) await sessions.delete(previousSession);
        return reply.header("Set-Cookie", [clearState, cookie(sessionCookie, sessionId, seconds)]).redirect("/");
      } catch {
        return reply.redirect("/?meta=failed");
      }
    });

    routes.get("/session", async (request, reply) => {
      const userId = await readIdentityUser(request);
      const accounts = await getSessionAccounts(request, userId);
      if (!accounts) return reply.code(401).send();
      const availableAccounts = identity ? await Promise.all(accounts.map(async (account) => {
        try {
          await graph(account.id, { fields: "id" }, account.accessToken);
          return account;
        } catch (error) {
          if (!(error instanceof MetaAccessExpired)) throw error;
          return null;
        }
      })) : accounts;
      const visibleAccounts = availableAccounts.flatMap((account) => account ? [{ id: account.id, username: account.username }] : []);
      if (userId && !visibleAccounts.length && await sessions.hasIdentityConnection(userId)) {
        return { accounts: visibleAccounts, reconnect: true };
      }
      return { accounts: visibleAccounts };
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

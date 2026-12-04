import { createHmac, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { SESSION_SECONDS, type MetaAccount, type MetaSessionStore } from "./metaSessionStore.js";

export interface MetaConfiguration {
  appId: string;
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

interface FacebookPage {
  access_token?: string;
  instagram_business_account?: { id: string; username: string };
}

function readCookie(request: FastifyRequest, name: string): string {
  const value = request.headers.cookie?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : "";
}

export function registerMetaRoutes(server: FastifyInstance, configuration: MetaConfiguration) {
  const { appId, appSecret, graphVersion, publicOrigin, allowedAccountIds, sessions } = configuration;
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

  server.register(async (routes) => {
    routes.addHook("onRequest", async (_request, reply) => {
      reply.header("Cache-Control", "no-store").header("Referrer-Policy", "no-referrer");
    });
    routes.setErrorHandler((_error, _request, reply) => {
      reply.code(502).send({ message: "No se pudo completar la conexión con Meta." });
    });

    routes.get("/login", async (_request, reply) => {
      const state = randomBytes(32).toString("hex");
      const authorizationUrl = new URL(`https://www.facebook.com/${graphVersion}/dialog/oauth`);
      authorizationUrl.search = new URLSearchParams({
        client_id: appId, redirect_uri: redirectUri, state, response_type: "code",
        scope: "pages_show_list,pages_read_engagement,instagram_basic",
      }).toString();
      return reply.header("Set-Cookie", cookie(stateCookie, state, 600)).redirect(authorizationUrl.toString());
    });

    routes.get<{ Querystring: { code?: string; state?: string } }>("/callback", async (request, reply) => {
      const clearState = cookie(stateCookie, "", 0);
      reply.header("Set-Cookie", clearState);
      const { state, code } = request.query;
      if (!code || !state || state !== readCookie(request, stateCookie)) return reply.redirect("/?meta=failed");
      try {
        const { access_token: shortToken } = await graph<{ access_token: string }>("oauth/access_token", {
          client_id: appId, client_secret: appSecret, redirect_uri: redirectUri, code,
        });
        const { access_token: userToken, expires_in: expiresIn } = await graph<{ access_token: string; expires_in?: number }>("oauth/access_token", {
          grant_type: "fb_exchange_token", client_id: appId, client_secret: appSecret, fb_exchange_token: shortToken,
        });
        const accounts = new Map<string, MetaAccount>();
        let after: string | undefined;
        do {
          const pages: GraphPage<FacebookPage> = await graph("me/accounts", {
            fields: "access_token,instagram_business_account{id,username}",
            ...(after ? { after } : {}),
          }, userToken);
          for (const page of pages.data) {
            const account = page.instagram_business_account;
            if (account && page.access_token && allowedAccountIds.has(account.id)) {
              accounts.set(account.id, { ...account, accessToken: page.access_token });
            }
          }
          const nextCursor = pages.paging?.next ? pages.paging.cursors?.after : undefined;
          after = nextCursor === after ? undefined : nextCursor;
        } while (after);
        if (!accounts.size) return reply.redirect("/?meta=no-account");

        const sessionId = randomBytes(32).toString("hex");
        const previousSession = readCookie(request, sessionCookie);
        if (previousSession) await sessions.delete(previousSession);
        const seconds = Math.min(SESSION_SECONDS, expiresIn ?? SESSION_SECONDS);
        if (seconds <= 0) return reply.redirect("/?meta=failed");
        await sessions.save(sessionId, [...accounts.values()], seconds);
        return reply.header("Set-Cookie", [clearState, cookie(sessionCookie, sessionId, seconds)]).redirect("/");
      } catch {
        return reply.redirect("/?meta=failed");
      }
    });

    routes.get("/session", async (request, reply) => {
      const sessionId = readCookie(request, sessionCookie);
      const accounts = sessionId ? await sessions.read(sessionId) : null;
      if (!accounts) return reply.code(401).send();
      return { accounts: accounts.filter(({ id }) => allowedAccountIds.has(id)).map(({ id, username }) => ({ id, username })) };
    });

    routes.get<{ Params: { accountId: string }; Querystring: { after?: string } }>("/accounts/:accountId/posts", async (request, reply) => {
      const sessionId = readCookie(request, sessionCookie);
      const accounts = sessionId ? await sessions.read(sessionId) : null;
      if (!accounts) return reply.code(401).send();
      const account = accounts.find(({ id }) => id === request.params.accountId && allowedAccountIds.has(id));
      if (!account) return reply.code(404).send();
      const { after } = request.query;
      const page = await graph<GraphPage<{
        id: string; caption?: string; timestamp: string; permalink?: string; like_count?: number; comments_count?: number;
      }>>(`${encodeURIComponent(account.id)}/media`, {
        fields: "id,caption,timestamp,permalink,like_count,comments_count",
        limit: "25",
        ...(after ? { after } : {}),
      }, account.accessToken);
      return { posts: page.data, nextCursor: page.paging?.next ? page.paging.cursors?.after : undefined };
    });

    routes.post("/logout", async (request, reply) => {
      if (request.headers.origin !== publicOrigin) return reply.code(403).send();
      const sessionId = readCookie(request, sessionCookie);
      if (sessionId) await sessions.delete(sessionId);
      return reply.header("Set-Cookie", cookie(sessionCookie, "", 0)).code(204).send();
    });
  }, { prefix: "/api/meta" });
}

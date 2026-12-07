import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildServer } from "./buildServer.js";
import { createMetaSessionStore } from "./metaSessionStore.js";

afterEach(() => vi.unstubAllGlobals());

describe("Meta creator login", () => {
  it("uses a single-use email link to reopen an existing Instagram connection without Meta OAuth", async () => {
    const database = new DatabaseSync(":memory:");
    for (const migration of ["0001_meta.sql", "0003_email_login.sql"]) {
      database.exec(readFileSync(new URL(`../migrations/${migration}`, import.meta.url), "utf8"));
    }
    let accessRevoked = false;
    vi.stubGlobal("fetch", async (input: string | URL, options?: RequestInit) => {
      const url = new URL(input);
      if (url.hostname === "api.cloudflare.com") {
        const query = JSON.parse(String(options?.body));
        const statements: { sql: string; params: string[] }[] = query.batch ?? [query];
        return Response.json({ success: true, result: statements.map(({ sql, params }) => ({
          success: true, results: database.prepare(sql).all(...params),
        })) });
      }
      expect(url.pathname).toBe("/v23.0/101");
      expect(options?.headers).toMatchObject({ Authorization: "Bearer mock-token" });
      return accessRevoked ? Response.json({ error: { code: 190 } }, { status: 400 }) : Response.json({ id: "101" });
    });
    const origin = "https://studio.example.test";
    const address = "creator@example.test";
    const sendLink = vi.fn(async (_url: string) => {});
    const sessions = createMetaSessionStore("example-account", "example-database", "mock-d1-token", Buffer.alloc(32, 1));
    const server = buildServer({ meta: {
      appId: "123", loginConfigurationId: "456", appSecret: "mock-app-secret", graphVersion: "v23.0",
      publicOrigin: origin, allowedAccountIds: new Set(["101"]), sessions,
      emailLogin: { address, accountId: "101", sendLink },
    } });
    try {
      await sessions.save("formerly-authorized-session", [{ id: "101", username: "example_creator", accessToken: "mock-token" }], 60);
      await sessions.delete("formerly-authorized-session");
      expect((await server.inject({ url: "/api/meta/login" })).headers.location).toBe("/");
      const requestLink = (email: string) => server.inject({
        method: "POST", url: "/api/meta/email-link", headers: { origin }, payload: { email },
      });
      expect((await requestLink("unknown@example.test")).statusCode).toBe(202);
      expect(sendLink).not.toHaveBeenCalled();
      expect((await requestLink(address)).statusCode).toBe(202);
      expect((await requestLink(address)).statusCode).toBe(202);
      expect(sendLink).toHaveBeenCalledTimes(1);
      const token = new URL(sendLink.mock.calls[0]![0]).hash.slice("#acceso=".length);
      const redeem = () => server.inject({
        method: "POST", url: "/api/meta/email-session", headers: { origin }, payload: { token },
      });
      const login = await redeem();
      expect(login.statusCode).toBe(204);
      expect((await redeem()).statusCode).toBe(401);
      const { name, value } = login.cookies[0]!;
      const cookies = { [name]: value };
      const readSession = () => server.inject({ url: "/api/meta/session", cookies });
      expect((await readSession()).json()).toEqual({ accounts: [{ id: "101", username: "example_creator" }] });
      accessRevoked = true;
      expect((await readSession()).json()).toEqual({ accounts: [] });
      expect(new URL(String((await server.inject({ url: "/api/meta/login", cookies })).headers.location)).hostname).toBe("www.facebook.com");
      expect((await server.inject({ method: "POST", url: "/api/meta/logout", headers: { origin }, cookies })).statusCode).toBe(204);
      expect((await readSession()).statusCode).toBe(401);
      expect(database.prepare("SELECT account_id FROM instagram_connections").all()).toEqual([{ account_id: "101" }]);
    } finally {
      await server.close();
      database.close();
    }
  });

  it("binds the login to the browser and serves only the connected account from an encrypted cloud session", async () => {
    const database = new DatabaseSync(":memory:");
    database.exec(readFileSync(new URL("../migrations/0001_meta.sql", import.meta.url), "utf8"));
    database.exec(readFileSync(new URL("../migrations/0002_automations.sql", import.meta.url), "utf8"));
    const fetchMock = vi.fn(async (input: string | URL, options?: RequestInit) => {
      const url = new URL(input);
      if (url.hostname === "api.cloudflare.com") {
        expect(url.pathname).toBe("/client/v4/accounts/example-account/d1/database/example-database/query");
        expect(options?.headers).toMatchObject({ Authorization: "Bearer mock-d1-token" });
        const query = JSON.parse(String(options?.body));
        const statements: { sql: string; params: string[] }[] = query.batch ?? [query];
        const result = statements.map(({ sql, params }) => ({
          success: true,
          results: database.prepare(sql).all(...params),
        }));
        return Response.json({ success: true, result });
      }
      if (url.pathname.endsWith("/oauth/access_token")) {
        expect(url.searchParams.get("code")).toBe("mock-code");
        return Response.json({ access_token: "mock-system-token", expires_in: 0 });
      }
      if (url.pathname === "/v23.0/101") {
        expect(url.searchParams.get("fields")).toBe("id,username,media.limit(1){id}");
        return Response.json({ id: "101", username: "example_creator", media: { data: [] } });
      }
      if (url.pathname === "/v23.0/102") {
        return Response.json({ error: "Account not granted" }, { status: 403 });
      }
      if (url.pathname === "/v23.0/201" || url.pathname === "/v23.0/202") {
        return Response.json({ owner: { id: url.pathname.endsWith("/201") ? "101" : "102" } });
      }
      if (url.pathname === "/v23.0/201/comments") {
        return Response.json({ data: [{ id: "301", text: "receta", timestamp: "2026-01-01T12:05:00Z", from: { username: "example_reader" } }] });
      }
      expect(url.pathname).toBe("/v23.0/101/media");
      expect(options?.headers).toMatchObject({ Authorization: "Bearer mock-system-token" });
      return Response.json({ data: [{ id: "201", timestamp: "2026-01-01T12:00:00Z", comments_count: 7 }] });
    });
    vi.stubGlobal("fetch", fetchMock);

    const server = buildServer({ meta: {
      appId: "123",
      loginConfigurationId: "456",
      appSecret: "mock-app-secret",
      graphVersion: "v23.0",
      publicOrigin: "https://studio.example.test",
      allowedAccountIds: new Set(["101", "102"]),
      sessions: createMetaSessionStore("example-account", "example-database", "mock-d1-token", Buffer.alloc(32, 1)),
    } });

    try {
      const login = await server.inject({ url: "/api/meta/login" });
      const cookies = login.cookies;
      const loginUrl = new URL(String(login.headers.location));
      expect(loginUrl.searchParams.get("config_id")).toBe("456");
      expect(loginUrl.searchParams.get("override_default_response_type")).toBe("true");
      expect(loginUrl.searchParams.has("scope")).toBe(false);
      expect(loginUrl.searchParams.has("prompt")).toBe(false);
      const state = loginUrl.searchParams.get("state");
      expect(cookies[0]).toMatchObject({ value: state, httpOnly: true, secure: true });
      const callbackUrl = `/api/meta/callback?code=mock-code&state=${state}`;
      const invalid = await server.inject({ url: callbackUrl });
      expect(invalid.headers.location).toBe("/?meta=failed");
      expect(fetchMock).not.toHaveBeenCalled();

      const callback = await server.inject({ url: callbackUrl, cookies: { "__Host-manzanita_meta_state": String(state) } });
      expect(callback.headers.location).toBe("/");
      expect(fetchMock.mock.calls.filter(([url]) => new URL(url).pathname.endsWith("/oauth/access_token"))).toHaveLength(1);
      const sessionCookie = callback.cookies.find(({ name }) => name === "__Host-manzanita_meta_session");
      expect(sessionCookie).toMatchObject({ httpOnly: true, secure: true, maxAge: 30 * 24 * 60 * 60 });
      const connections = database.prepare("SELECT * FROM instagram_connections").all();
      expect(connections).toMatchObject([{ account_id: "101", token_expires_at: null }]);
      const sessions = database.prepare("SELECT * FROM meta_sessions").all();
      expect(sessions).toHaveLength(1);
      expect(JSON.stringify([connections, sessions])).not.toContain("mock-system-token");
      expect(JSON.stringify(sessions)).not.toContain(sessionCookie!.value);

      const sessionCookies = { "__Host-manzanita_meta_session": sessionCookie!.value };
      const returningLogin = await server.inject({ url: "/api/meta/login", cookies: sessionCookies });
      expect(returningLogin.headers.location).toBe("/");
      expect(returningLogin.cookies).toEqual([]);
      const session = await server.inject({ url: "/api/meta/session", cookies: sessionCookies });
      expect(session.json()).toEqual({ accounts: [{ id: "101", username: "example_creator" }] });
      expect(session.headers["cache-control"]).toBe("no-store");
      expect((await server.inject({ url: "/api/meta/accounts/102/posts", cookies: sessionCookies })).statusCode).toBe(404);
      const posts = await server.inject({ url: "/api/meta/accounts/101/posts", cookies: sessionCookies });
      expect(posts.json()).toMatchObject({ posts: [{ comments_count: 7 }] });

      const postPath = "/api/meta/accounts/101/posts/201";
      const comments = await server.inject({ url: `${postPath}/comments`, cookies: sessionCookies });
      expect(comments.json()).toMatchObject({ comments: [{ username: "example_reader", text: "receta" }], partial: false });
      expect((await server.inject({ url: "/api/meta/accounts/101/posts/202/comments", cookies: sessionCookies })).statusCode).toBe(404);

      const edit = {
        method: "PUT" as const,
        url: `${postPath}/automation`,
        cookies: sessionCookies,
        payload: { ...posts.json().posts[0].automation, keyword: "receta", enabled: true, testMode: false },
      };
      expect((await server.inject(edit)).statusCode).toBe(403);
      const forged = await server.inject({
        ...edit,
        url: "/api/meta/accounts/101/posts/202/automation",
        headers: { origin: "https://studio.example.test" },
      });
      expect(forged.statusCode).toBe(404);
      const saved = await server.inject({ ...edit, headers: { origin: "https://studio.example.test" } });
      expect(saved.json()).toMatchObject({ mediaId: "201", keyword: "receta", enabled: false, testMode: true });
      const reloaded = await server.inject({ url: "/api/meta/accounts/101/posts", cookies: sessionCookies });
      expect(reloaded.json().posts[0].automation).toEqual(saved.json());
      expect(database.prepare("SELECT account_id, media_id FROM instagram_automations").all())
        .toEqual([{ account_id: "101", media_id: "201" }]);
      expect(fetchMock.mock.calls.filter(([url]) => new URL(url).hostname === "graph.facebook.com")
        .every(([, options]) => options?.method === undefined || options.method === "GET")).toBe(true);

      const logout = await server.inject({
        method: "POST", url: "/api/meta/logout", cookies: sessionCookies,
        headers: { origin: "https://studio.example.test" },
      });
      expect(logout.statusCode).toBe(204);
      expect(database.prepare("SELECT * FROM meta_sessions").all()).toHaveLength(0);
      expect(database.prepare("SELECT * FROM instagram_connections").all()).toEqual(connections);
      expect((await server.inject({ url: "/api/meta/session", cookies: sessionCookies })).statusCode).toBe(401);
    } finally {
      await server.close();
      database.close();
    }
  });
});

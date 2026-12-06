import { afterEach, describe, expect, it, vi } from "vitest";
import { buildServer } from "./buildServer.js";
import { createMetaSessionStore } from "./metaSessionStore.js";

afterEach(() => vi.unstubAllGlobals());

describe("Meta creator login", () => {
  it("binds the login to the browser and serves only the connected account from an encrypted cloud session", async () => {
    const cloud = new Map<string, string>();
    const fetchMock = vi.fn(async (input: string | URL, options?: RequestInit) => {
      const url = new URL(input);
      if (url.hostname === "redis.example.test") {
        const [command, key, value] = JSON.parse(String(options?.body)) as [string, string, string];
        if (command === "SET") cloud.set(key, value);
        if (command === "DEL") cloud.delete(key);
        return Response.json({ result: cloud.get(key) ?? null });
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
      sessions: createMetaSessionStore("https://redis.example.test", "mock-redis-token", Buffer.alloc(32, 1)),
    } });

    try {
      const login = await server.inject({ url: "/api/meta/login" });
      const cookies = login.cookies;
      const loginUrl = new URL(String(login.headers.location));
      expect(loginUrl.searchParams.get("config_id")).toBe("456");
      expect(loginUrl.searchParams.get("override_default_response_type")).toBe("true");
      expect(loginUrl.searchParams.has("scope")).toBe(false);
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
      expect(sessionCookie).toMatchObject({ httpOnly: true, secure: true });
      expect(cloud.size).toBe(1);
      expect(JSON.stringify([...cloud])).not.toContain("mock-system-token");

      const sessionCookies = { "__Host-manzanita_meta_session": sessionCookie!.value };
      const session = await server.inject({ url: "/api/meta/session", cookies: sessionCookies });
      expect(session.json()).toEqual({ accounts: [{ id: "101", username: "example_creator" }] });
      expect(session.headers["cache-control"]).toBe("no-store");
      expect((await server.inject({ url: "/api/meta/accounts/102/posts", cookies: sessionCookies })).statusCode).toBe(404);
      const posts = await server.inject({ url: "/api/meta/accounts/101/posts", cookies: sessionCookies });
      expect(posts.json()).toMatchObject({ posts: [{ comments_count: 7 }] });

      const logout = await server.inject({
        method: "POST", url: "/api/meta/logout", cookies: sessionCookies,
        headers: { origin: "https://studio.example.test" },
      });
      expect(logout.statusCode).toBe(204);
      expect(cloud.size).toBe(0);
      expect((await server.inject({ url: "/api/meta/session", cookies: sessionCookies })).statusCode).toBe(401);
    } finally {
      await server.close();
    }
  });
});

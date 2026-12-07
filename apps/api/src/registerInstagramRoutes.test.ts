import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createDefaultAutomation } from "@manzanita/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildServer } from "./buildServer.js";
import { createInstagramAutomationStore } from "./instagramAutomationStore.js";
import { createNetlifyIdentity } from "./netlifyIdentity.js";

afterEach(() => vi.unstubAllGlobals());

const migration = readFileSync(new URL("../migrations/0006_instagram_automations.sql", import.meta.url), "utf8");

describe("Single-creator Instagram workspace", () => {
  it("preserves drafts and removes the obsolete connection and authentication tables", () => {
    const database = new DatabaseSync(":memory:");
    try {
      database.exec(`
        CREATE TABLE instagram_connections (account_id TEXT PRIMARY KEY NOT NULL);
        CREATE TABLE meta_sessions (session_hash TEXT PRIMARY KEY NOT NULL);
        CREATE TABLE email_login_links (token_hash TEXT PRIMARY KEY NOT NULL);
        CREATE TABLE instagram_automations (
          account_id TEXT NOT NULL REFERENCES instagram_connections (account_id),
          media_id TEXT NOT NULL,
          configuration TEXT NOT NULL,
          PRIMARY KEY (account_id, media_id)
        );
        INSERT INTO instagram_connections VALUES ('101');
        INSERT INTO instagram_automations VALUES ('101', '201', '{}');
      `);
      database.exec(migration);
      expect(database.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all())
        .toEqual([{ name: "instagram_automations" }]);
      expect(database.prepare("SELECT * FROM instagram_automations").all())
        .toEqual([{ account_id: "101", media_id: "201", configuration: "{}" }]);
      database.exec("INSERT INTO instagram_automations VALUES ('102', '202', '{}')");
    } finally {
      database.close();
    }
  });

  it("only lets the configured Identity user read Instagram and save test-mode automation in D1", async () => {
    const database = new DatabaseSync(":memory:");
    database.exec(migration);
    const original = createDefaultAutomation("201");
    database.prepare("INSERT INTO instagram_automations VALUES (?, ?, ?)").run("101", "201", JSON.stringify(original));

    const identityOrigin = "https://studio.example.test";
    const publicOrigin = "https://app.example.test";
    let profileAccountId = "101";
    let accessRevoked = false;
    const fetchMock = vi.fn(async (input: string | URL, options?: RequestInit) => {
      const url = new URL(input);
      const authorization = new Headers(options?.headers).get("Authorization");
      if (url.hostname === "api.cloudflare.com") {
        expect(authorization).toBe("Bearer mock-d1-token");
        const query = JSON.parse(String(options?.body)) as { sql: string; params: string[] };
        return Response.json({ success: true, result: [{ success: true, results: database.prepare(query.sql).all(...query.params) }] });
      }
      if (url.origin === identityOrigin) {
        expect(url.pathname).toBe("/.netlify/identity/user");
        switch (authorization) {
          case "Bearer owner.test.token": return Response.json({ id: "owner-id", confirmed_at: "2026-01-01" });
          case "Bearer other.test.token": return Response.json({ id: "other-id", confirmed_at: "2026-01-01" });
          case "Bearer pending.test.token": return Response.json({ id: "owner-id" });
          default: return new Response(null, { status: 401 });
        }
      }
      expect(url.origin).toBe("https://graph.instagram.com");
      expect(authorization).toBe("Bearer mock-instagram-token");
      expect(url.searchParams.has("access_token")).toBe(false);
      expect(options?.method).toBeUndefined();
      switch (url.pathname) {
        case "/v25.0/me":
          return accessRevoked ? Response.json({ error: { code: 190 } }, { status: 400 }) :
            Response.json({ id: "999", user_id: profileAccountId, username: "example_creator" });
        case "/v25.0/101/media":
          expect(url.searchParams.get("after")).toBe("page-one");
          return Response.json({
            data: [{ id: "201", timestamp: "2026-01-01T12:00:00Z", comments_count: 7 }],
            paging: { next: "https://example.invalid", cursors: { after: "page-two" } },
          });
        case "/v25.0/201": return Response.json({ owner: { id: "999" } });
        case "/v25.0/202": return Response.json({ owner: { id: "102" } });
        case "/v25.0/201/comments":
          return Response.json({ data: [{ id: "301", text: "receta", timestamp: "2026-01-01T12:05:00Z", from: { username: "example_reader" } }] });
        default: throw new Error("Unexpected Graph request");
      }
    });
    vi.stubGlobal("fetch", fetchMock);
    const automations = createInstagramAutomationStore("example-account", "example-database", "mock-d1-token");
    const server = buildServer({ instagram: {
      accountId: "101", accessToken: "mock-instagram-token", graphVersion: "v25.0", publicOrigin,
      ownerId: "owner-id", readIdentityUser: createNetlifyIdentity(identityOrigin), automations,
    } });
    try {
      const cookies = { nf_jwt: "owner.test.token" };
      const sessionFor = (jar?: Record<string, string>) => server.inject({ url: "/api/meta/session", cookies: jar });
      expect((await sessionFor()).statusCode).toBe(401);
      expect((await sessionFor({ nf_jwt: "pending.test.token" })).statusCode).toBe(401);
      expect((await sessionFor({ nf_jwt: "other.test.token" })).statusCode).toBe(403);
      expect((await server.inject({ url: "/api/meta/login", cookies })).statusCode).toBe(404);
      expect(fetchMock.mock.calls.every(([url]) => new URL(url).origin === identityOrigin)).toBe(true);
      expect((await sessionFor(cookies)).json()).toEqual({ accounts: [{ id: "101", username: "example_creator" }] });
      const posts = "/api/meta/accounts/101/posts";
      const postList = await server.inject({ url: `${posts}?after=page-one`, cookies });
      expect(postList.json()).toMatchObject({ posts: [{ id: "201", automation: original }], nextCursor: "page-two" });
      expect((await server.inject({ url: `${posts}/202/comments`, cookies })).statusCode).toBe(404);
      expect((await server.inject({ url: `${posts}/201/comments`, cookies })).json()).toMatchObject({
        comments: [{ id: "301", text: "receta", username: "example_reader" }],
      });

      const { mediaId: _mediaId, ...automation } = original;
      const save = (origin: string) => server.inject({
        method: "PUT", url: `${posts}/201/automation`, headers: { origin }, cookies,
        payload: { ...automation, keyword: "recipe", enabled: true, testMode: false },
      });
      expect((await save("https://other.example.test")).statusCode).toBe(403);
      const saved = await save(publicOrigin);
      expect(saved.json()).toMatchObject({ keyword: "recipe", enabled: false, testMode: true });
      expect(database.prepare("SELECT account_id, media_id FROM instagram_automations").all())
        .toEqual([{ account_id: "101", media_id: "201" }]);

      profileAccountId = "102";
      expect((await sessionFor(cookies)).json()).toEqual({ accounts: [], instagramUnavailable: true });
      expect((await server.inject({ url: posts, cookies })).statusCode).toBe(503);
      accessRevoked = true;
      expect((await sessionFor(cookies)).json()).toEqual({ accounts: [], instagramUnavailable: true });
    } finally {
      await server.close();
      database.close();
    }
  });
});

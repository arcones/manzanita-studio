import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createDefaultAutomation } from "@manzanita/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildServer } from "./buildServer.js";
import { createInstagramAutomationStore } from "./instagramAutomationStore.js";
import { createNetlifyIdentity } from "./netlifyIdentity.js";
import { createInstagramGraph } from "./instagramGraph.js";
import { scanInstagramAutomations } from "./instagramAutomationWorker.js";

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

  it("requires owner confirmation and posts one public reply after each confirmed matching DM", async () => {
    const database = new DatabaseSync(":memory:");
    database.exec(migration);
    database.exec(readFileSync(new URL("../migrations/0007_instagram_private_replies.sql", import.meta.url), "utf8"));
    database.exec(readFileSync(new URL("../migrations/0008_instagram_public_replies.sql", import.meta.url), "utf8"));
    database.exec(readFileSync(new URL("../migrations/0009_instagram_resource_deliveries.sql", import.meta.url), "utf8"));
    const original = createDefaultAutomation("201");
    database.prepare("INSERT INTO instagram_automations VALUES (?, ?, ?)").run("101", "201", JSON.stringify(original));

    const identityOrigin = "https://studio.example.test";
    const publicOrigin = "https://app.example.test";
    let profileAccountId = "101";
    let accessRevoked = false;
    const recentComment = new Date(Date.now() - 3_600_000).toISOString();
    const automaticRecipients: string[] = [];
    const publicMessages: { commentId: string; message: string }[] = [];
    let includeNewComment = false;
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
      expect(url.origin).toBe("https://graph.facebook.com");
      expect(authorization).toBe("Bearer mock-instagram-token");
      expect(url.searchParams.has("access_token")).toBe(false);
      const publicCommentId = /^\/v25\.0\/(\d+)\/replies$/.exec(url.pathname)?.[1];
      if (publicCommentId) {
        expect(options?.method).toBe("POST");
        expect(automaticRecipients).toContain(publicCommentId);
        const { message } = JSON.parse(String(options?.body));
        publicMessages.push({ commentId: publicCommentId, message });
        if (publicCommentId === "310") throw new Error("Network timeout");
        return Response.json({ id: "mock-public-reply-id" });
      }
      if (url.pathname === "/v25.0/101/messages") {
        expect(options?.method).toBe("POST");
        const { recipient } = JSON.parse(String(options?.body));
        if (recipient.comment_id === "304") throw new Error("Network timeout");
        if (["305", "306", "310"].includes(recipient.comment_id)) {
          expect(JSON.parse(String(options?.body)).message).toEqual({ text: "Hola @example_reader\n\nhttps://resource.example.test/recipe" });
          automaticRecipients.push(recipient.comment_id);
          return Response.json({ message_id: "mock-automatic-message-id" });
        }
        expect(JSON.parse(String(options?.body))).toEqual({
          recipient: { comment_id: "301" }, message: { text: "Hola" },
        });
        return Response.json({ message_id: "mock-message-id" });
      }
      expect(options?.method).toBeUndefined();
      switch (url.pathname) {
        case "/v25.0/101":
          expect(url.searchParams.get("fields")).toBe("id,username");
          return accessRevoked ? Response.json({ error: { code: 190 } }, { status: 400 }) :
            Response.json({ id: profileAccountId, username: "example_creator" });
        case "/v25.0/101/media":
          expect(url.searchParams.get("after")).toBe("page-one");
          return Response.json({
            data: [{ id: "201", timestamp: "2026-01-01T12:00:00Z", comments_count: 7 }],
            paging: { next: "https://example.invalid", cursors: { after: "page-two" } },
          });
        case "/v25.0/101/conversations": {
          const userId = url.searchParams.get("user_id");
          if (userId === "813") return Response.json({ error: { code: 200 } }, { status: 403 });
          return Response.json({ data: [
            { id: "unrelated-conversation", participants: { data: [{ id: "101" }, { id: "858" }] } },
            { id: userId === "812" ? "existing-resource" : "incoming-only", participants: { data: [{ id: "101" }, { id: userId }] } },
          ] });
        }
        case "/v25.0/existing-resource/messages":
          return Response.json({ data: [{ from: { id: "101" }, attachments: { data: [{ url: "https://resource.example.test/recipe?utm_source=provider" }] } }] });
        case "/v25.0/incoming-only/messages":
          return Response.json({ data: [{ from: { id: "999" }, message: "https://resource.example.test/recipe" }] });
        case "/v25.0/201": return Response.json({ owner: { id: "101" } });
        case "/v25.0/202": return Response.json({ owner: { id: "102" } });
        case "/v25.0/301":
        case "/v25.0/304": return Response.json({ media: { id: "201" }, timestamp: recentComment });
        case "/v25.0/302": return Response.json({ media: { id: "202" }, timestamp: recentComment });
        case "/v25.0/303": return Response.json({ media: { id: "201" }, timestamp: "2000-01-01T00:00:00Z" });
        case "/v25.0/201/comments": {
          if (url.searchParams.get("fields")?.includes("from{id,username}")) {
            const from = { username: "example_reader", id: "808" };
            const older = new Date(Date.now() - 7_200_000).toISOString();
            if (url.searchParams.get("after")) return Response.json({ data: [{ id: "306", text: "receta", timestamp: older, from: { ...from, id: "809" } }] });
            return Response.json({
              data: [
                { id: "305", text: "recetaa", timestamp: recentComment, from },
                { id: "307", text: "un mensaje distinto", timestamp: recentComment, from },
                { id: "308", text: "receta", timestamp: "2000-01-01T00:00:00Z", from },
                { id: "309", text: "receta", timestamp: recentComment, from: { username: "example_creator" } },
                { id: "311", text: "receta", timestamp: recentComment, from },
                { id: "312", text: "receta", timestamp: recentComment, from: { ...from, id: "812" } },
                { id: "313", text: "receta", timestamp: recentComment, from: { ...from, id: "813" } },
                ...(includeNewComment ? [{ id: "310", text: "receta", timestamp: recentComment, from: { ...from, id: "810" } }] : []),
              ],
              paging: { next: "https://example.invalid", cursors: { after: "next-comments" } },
            });
          }
          return Response.json({ data: [{ id: "301", text: "receta", timestamp: recentComment, from: { username: "example_reader" } }] });
        }
        default: throw new Error("Unexpected Graph request");
      }
    });
    vi.stubGlobal("fetch", fetchMock);
    const automations = createInstagramAutomationStore("example-account", "example-database", "mock-d1-token");
    const server = buildServer({ instagram: {
      accountId: "101", accessToken: "mock-instagram-token", graphVersion: "v25.0", publicOrigin,
      ownerId: "owner-id", privateRepliesEnabled: true, readIdentityUser: createNetlifyIdentity(identityOrigin), automations,
    } });
    try {
      const cookies = { nf_jwt: "owner.test.token" };
      const sessionFor = (jar?: Record<string, string>) => server.inject({ url: "/api/meta/session", cookies: jar });
      expect((await sessionFor()).statusCode).toBe(401);
      expect((await sessionFor({ nf_jwt: "pending.test.token" })).statusCode).toBe(401);
      expect((await sessionFor({ nf_jwt: "other.test.token" })).statusCode).toBe(403);
      expect((await server.inject({ url: "/api/meta/login", cookies })).statusCode).toBe(404);
      expect(fetchMock.mock.calls.every(([url]) => new URL(url).origin === identityOrigin)).toBe(true);
      expect((await sessionFor(cookies)).json()).toEqual({ accounts: [{ id: "101", username: "example_creator" }], automationAvailable: true });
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
        payload: { ...automation, keyword: "recipe" },
      });
      expect((await save("https://other.example.test")).statusCode).toBe(403);
      const saved = await save(publicOrigin);
      expect(saved.json()).toMatchObject({ keyword: "recipe", enabled: false, testMode: true });
      expect(database.prepare("SELECT account_id, media_id FROM instagram_automations").all())
        .toEqual([{ account_id: "101", media_id: "201" }]);

      const send = (commentId: string, confirmed = true, origin = publicOrigin) => server.inject({
        method: "POST", url: `${posts}/201/comments/${commentId}/private-reply`, headers: { origin }, cookies,
        payload: { message: "Hola", confirmed },
      });
      expect((await send("301", false)).statusCode).toBe(400);
      expect((await send("301", true, "https://other.example.test")).statusCode).toBe(403);
      expect((await send("302")).statusCode).toBe(404);
      expect((await send("303")).statusCode).toBe(409);
      const concurrent = await Promise.all([send("301"), send("301")]);
      expect(concurrent.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
      expect((await server.inject({ url: `${posts}/201/comments`, cookies })).json().privateReplies).toEqual({ "301": "sent" });
      expect((await send("304")).statusCode).toBe(502);
      expect((await send("304")).statusCode).toBe(409);
      expect(fetchMock.mock.calls.filter(([url]) => new URL(url).pathname.endsWith("/messages"))).toHaveLength(2);

      const activate = (enabled: boolean, confirmed: boolean, publicRepliesEnabled = false) => server.inject({
        method: "PUT", url: `${posts}/201/automation`, headers: { origin: publicOrigin }, cookies,
        payload: { ...automation, keyword: "receta", firstDmText: "Hola {nombre}",
          resourceLink: "https://resource.example.test/recipe", enabled, confirmed, publicRepliesEnabled,
          publicReplyVariants: ["Te envié el DM, {nombre}", "Revisa tus mensajes"] },
      });
      const scan = () => scanInstagramAutomations("101", createInstagramGraph("v25.0", "mock-instagram-token"), automations, () => false);
      expect((await activate(true, false)).statusCode).toBe(403);
      await scan();
      expect(automaticRecipients).toEqual([]);
      expect((await activate(true, true)).json()).toMatchObject({ enabled: true, testMode: false });
      await scan();
      await scan();
      expect(automaticRecipients).toEqual(["306", "305"]);
      expect(database.prepare("SELECT COUNT(*) AS count FROM instagram_resource_deliveries WHERE sent = 1").get())
        .toEqual({ count: 3 });
      expect(publicMessages).toEqual([]);
      expect((await activate(true, false, true)).statusCode).toBe(403);
      expect((await activate(true, true, true)).json()).toMatchObject({ publicRepliesEnabled: true });
      includeNewComment = true;
      await scan();
      await scan();
      expect(automaticRecipients).toEqual(["306", "305", "310"]);
      expect(publicMessages.map(({ commentId }) => commentId)).toEqual(["306", "305", "310"]);
      expect(new Set(publicMessages.slice(0, 2).map(({ message }) => message))).toEqual(
        new Set(["Te envié el DM, @example_reader", "Revisa tus mensajes"]),
      );
      expect(await automations.readPublicReplies("101", ["305", "306", "310"])).toEqual({
        "305": "sent", "306": "sent", "310": "unconfirmed",
      });
      expect((await activate(false, false)).json()).toMatchObject({ enabled: false, testMode: true });
      await scan();
      expect(automaticRecipients).toEqual(["306", "305", "310"]);
      expect(publicMessages).toHaveLength(3);

      profileAccountId = "102";
      expect((await sessionFor(cookies)).json()).toEqual({ accounts: [], instagramUnavailable: true });
      accessRevoked = true;
      expect((await sessionFor(cookies)).json()).toEqual({ accounts: [], instagramUnavailable: true });
    } finally {
      await server.close();
      database.close();
    }
  });
});

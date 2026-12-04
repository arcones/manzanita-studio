import { describe, expect, it } from "vitest";
import { createDefaultAutomation } from "@manzanita/shared";
import { AutomationStore } from "./automationStore.js";
import { buildServer } from "./buildServer.js";

describe("automation routes", () => {
  it("lists sample posts with a default test-mode automation", async () => {
    const server = buildServer({ automationStore: new AutomationStore() });
    const response = await server.inject({ method: "GET", url: "/api/posts" });
    const posts = response.json();
    expect(response.statusCode).toBe(200);
    expect(posts.length).toBeGreaterThan(0);
    expect(posts[0].automation.testMode).toBe(true);
    expect(posts[0].automation.enabled).toBe(false);
  });

  it("saves an automation and returns it on the next listing", async () => {
    const server = buildServer({ automationStore: new AutomationStore() });
    const [firstPost] = (await server.inject({ method: "GET", url: "/api/posts" })).json();
    const edited = { ...createDefaultAutomation(firstPost.mediaId), keyword: "receta" };
    const saveResponse = await server.inject({
      method: "PUT",
      url: `/api/posts/${firstPost.mediaId}/automation`,
      payload: edited,
    });
    expect(saveResponse.statusCode).toBe(200);
    const [reloadedPost] = (await server.inject({ method: "GET", url: "/api/posts" })).json();
    expect(reloadedPost.automation.keyword).toBe("receta");
  });

  it("checks a link with the injected checker", async () => {
    const linkChecker = async (url: string) => ({ accessible: url.endsWith("/ok"), message: "mensaje" });
    const server = buildServer({ automationStore: new AutomationStore(), linkChecker });
    const accessible = await server.inject({ method: "POST", url: "/api/check-link", payload: { url: "https://x.test/ok" } });
    const inaccessible = await server.inject({ method: "POST", url: "/api/check-link", payload: { url: "https://x.test/no" } });
    expect(accessible.json().accessible).toBe(true);
    expect(inaccessible.json().accessible).toBe(false);
  });

  it("rejects a link check without url", async () => {
    const server = buildServer({ automationStore: new AutomationStore() });
    const response = await server.inject({ method: "POST", url: "/api/check-link", payload: {} });
    expect(response.statusCode).toBe(400);
  });

  it("rejects saving an automation for an unknown post", async () => {
    const server = buildServer({ automationStore: new AutomationStore() });
    const response = await server.inject({
      method: "PUT",
      url: "/api/posts/unknown/automation",
      payload: createDefaultAutomation("unknown"),
    });
    expect(response.statusCode).toBe(404);
  });
});

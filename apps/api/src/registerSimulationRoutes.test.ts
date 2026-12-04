import { describe, expect, it } from "vitest";
import { AutomationStore } from "./automationStore.js";
import { buildServer } from "./buildServer.js";
import { SAMPLE_POSTS } from "./localSamplePosts.js";
import { SimulatedActivityStore } from "./simulatedActivityStore.js";

const recipePost = SAMPLE_POSTS[0]!;
const planPost = SAMPLE_POSTS[1]!;
const commentWithoutDelivery = recipePost.comments.find((comment) => comment.username === "aitana_n")!;
const commentWithDelivery = recipePost.comments.find((comment) => comment.username === "ana_ruiz")!;
const expiredComment = planPost.comments.find((comment) => comment.username === "rosa_n")!;

function newServer() {
  return buildServer({ automationStore: new AutomationStore(), simulatedActivityStore: new SimulatedActivityStore() });
}

const simulateAutomationUrl = (post: typeof recipePost, commentId: string) =>
  `/api/posts/${post.mediaId}/comments/${commentId}/simulate-automation`;
const simulateManualReplyUrl = (post: typeof recipePost, commentId: string) =>
  `/api/posts/${post.mediaId}/comments/${commentId}/simulate-manual-reply`;

describe("simulation routes", () => {
  it("simulates the automation for a comment without delivery and shows it in the post listing", async () => {
    const server = newServer();
    const response = await server.inject({ method: "POST", url: simulateAutomationUrl(recipePost, commentWithoutDelivery.id) });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ simulated: true });
    expect(response.json().firstDmSentAt).toBeTruthy();

    const posts = (await server.inject({ method: "GET", url: "/api/posts" })).json();
    expect(posts[0].deliveries[commentWithoutDelivery.id].firstDmSentAt).toBeTruthy();
  });

  it("refuses to send a second first DM to the same comment", async () => {
    const response = await newServer().inject({ method: "POST", url: simulateAutomationUrl(recipePost, commentWithDelivery.id) });
    expect(response.statusCode).toBe(409);
  });

  it("only simulates the public reply when the DM window is closed", async () => {
    const response = await newServer().inject({ method: "POST", url: simulateAutomationUrl(planPost, expiredComment.id) });
    expect(response.statusCode).toBe(200);
    expect(response.json().firstDmSentAt).toBeUndefined();
    expect(response.json().publicReplySentAt).toBeTruthy();
  });

  it("records a personalized manual reply", async () => {
    const response = await newServer().inject({
      method: "POST",
      url: simulateManualReplyUrl(recipePost, commentWithoutDelivery.id),
      payload: { channel: "public", message: "Gracias {nombre} 💛" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().manualReplies[0]).toMatchObject({ channel: "public", message: "Gracias @aitana_n 💛" });
  });

  it("refuses a manual DM when the window is closed", async () => {
    const response = await newServer().inject({
      method: "POST",
      url: simulateManualReplyUrl(planPost, expiredComment.id),
      payload: { channel: "dm", message: "Hola" },
    });
    expect(response.statusCode).toBe(409);
  });

  it("rejects incomplete manual replies and unknown comments", async () => {
    const server = newServer();
    const incomplete = await server.inject({ method: "POST", url: simulateManualReplyUrl(recipePost, commentWithoutDelivery.id), payload: { channel: "dm", message: " " } });
    const unknown = await server.inject({ method: "POST", url: simulateAutomationUrl(recipePost, "nope") });
    expect(incomplete.statusCode).toBe(400);
    expect(unknown.statusCode).toBe(404);
  });
});

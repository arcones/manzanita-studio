import { describe, expect, it } from "vitest";
import { createDefaultAutomation } from "./automation.js";
import { previewComments } from "./commentPreview.js";
import { computeTrackingStats } from "./trackingStats.js";

const now = new Date("2026-12-01T12:00:00.000Z");
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
const automation = { ...createDefaultAutomation("post"), keyword: "receta" };
const comments = [
  { id: "a", username: "a", text: "Receta", timestamp: hoursAgo(50) },
  { id: "b", username: "b", text: "Receta", timestamp: hoursAgo(30) },
  { id: "c", username: "c", text: "recetas", timestamp: hoursAgo(24 * 9) },
  { id: "d", username: "d", text: "Receta", timestamp: hoursAgo(2) },
  { id: "e", username: "e", text: "Qué bonito", timestamp: hoursAgo(1) },
];
const deliveries = {
  a: { firstDmSentAt: "x", publicReplySentAt: "x", buttonTappedAt: "x", resourceSentAt: "x" },
  b: { firstDmSentAt: "x", publicReplySentAt: "x", reminderSentAt: "x" },
};

describe("computeTrackingStats", () => {
  const stats = computeTrackingStats(previewComments(automation, comments), deliveries, now);

  it("counts matching and not matching comments", () => {
    expect(stats).toMatchObject({ totalComments: 5, matchingComments: 4, notMatchingComments: 1 });
  });

  it("counts the delivery funnel", () => {
    expect(stats).toMatchObject({ answered: 2, publicReplies: 2, buttonTaps: 1, resourcesDelivered: 1, remindersSent: 1 });
    expect(stats.buttonTapRatePercent).toBe(50);
  });

  it("counts matching comments without a first DM as pending, flagging the ones whose DM window closed", () => {
    expect(stats.pending).toBe(2);
    expect(stats.pendingWithClosedDmWindow).toBe(1);
  });

  it("has a zero tap rate when nothing was answered", () => {
    expect(computeTrackingStats(previewComments(automation, comments), {}, now).buttonTapRatePercent).toBe(0);
  });
});

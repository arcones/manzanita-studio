import { describe, expect, it } from "vitest";
import { createDefaultAutomation } from "./automation.js";
import { choosePublicReply, previewComments } from "./commentPreview.js";

const comments = [
  { id: "1", username: "ana", text: "Receta", timestamp: "2026-11-28T10:00:00+0000" },
  { id: "2", username: "luis", text: "Reserva", timestamp: "2026-11-28T10:05:00+0000" },
  { id: "3", username: "eva", text: "Qué bonito", timestamp: "2026-11-28T10:10:00+0000" },
];

describe("previewComments", () => {
  it("marks matching comments and gives them a public reply", () => {
    const automation = { ...createDefaultAutomation("post"), keyword: "receta" };
    const previews = previewComments(automation, comments);
    expect(previews.map((preview) => preview.matches)).toEqual([true, false, false]);
    expect(previews[0]?.publicReply).toBeTruthy();
    expect(previews[1]?.publicReply).toBeUndefined();
    expect(previews[1]?.firstDm).toBeUndefined();
  });

  it("matches nothing while the keyword is empty", () => {
    const previews = previewComments(createDefaultAutomation("post"), comments);
    expect(previews.every((preview) => !preview.matches)).toBe(true);
  });
});

describe("choosePublicReply", () => {
  it("is stable for the same comment", () => {
    const variants = ["a", "b", "c"];
    expect(choosePublicReply("123", "ana", variants)).toBe(choosePublicReply("123", "ana", variants));
  });

  it("fills the name placeholder", () => {
    expect(choosePublicReply("1", "ana", ["Hola {nombre}"])).toBe("Hola @ana");
  });

  it("returns nothing when there are no usable variants", () => {
    expect(choosePublicReply("1", "ana", ["", "  "])).toBeUndefined();
  });
});

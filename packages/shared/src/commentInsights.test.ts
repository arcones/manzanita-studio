import { describe, expect, it } from "vitest";
import { createDefaultAutomation } from "./automation.js";
import { analyzeComments } from "./commentInsights.js";

const automation = { ...createDefaultAutomation("post"), keyword: "receta" };
const comment = (id: string, text: string) => ({ id, username: `user_${id}`, text, timestamp: "2026-11-30T10:00:00.000Z" });

describe("analyzeComments", () => {
  const insights = analyzeComments(automation, [
    comment("1", "Receta"),
    comment("2", "Recetas porfa!!"),
    comment("3", "Yo la hice ayer con mi hijo y quedó genial"),
    comment("4", "Receta, la hago cada semana con mi abuela"),
    comment("5", "¿Cuánto cuesta el libro completo? ¿Lo vendéis en papel?"),
    comment("6", "¿Tenéis la bibliografía o la información de cada ingrediente?"),
    comment("7", "Gracias, me encanta tu forma de explicarlo"),
  ]);
  const commentCountOf = (themeId: string) => insights.themes.find((theme) => theme.id === themeId)?.commentCount;

  it("separates comments with extra text from keyword-only ones", () => {
    expect(insights.totalComments).toBe(7);
    expect(insights.commentsWithExtraText).toBe(5);
    expect(insights.commentsOnlyKeywordOrShort).toBe(2);
  });

  it("counts the comments of each theme", () => {
    expect(commentCountOf("gratitude")).toBe(2);
    expect(commentCountOf("questions")).toBe(2);
    expect(commentCountOf("personal-experience")).toBe(2);
    expect(commentCountOf("pricing")).toBe(1);
    expect(commentCountOf("more-content")).toBe(1);
    expect(commentCountOf("sources")).toBe(1);
  });

  it("lists at most two examples per theme", () => {
    expect(insights.themes.find((theme) => theme.id === "gratitude")?.examples).toHaveLength(2);
  });

  it("matches short words only exactly, so that mismo is not mi", () => {
    const shortWordInsights = analyzeComments(automation, [comment("1", "Lo mismo digo siempre aquí")]);
    expect(shortWordInsights.themes.map((theme) => theme.id)).toEqual(["personal-experience"]);
    const noPersonalWord = analyzeComments(automation, [comment("2", "Mientras tanto miramos el menú")]);
    expect(noPersonalWord.themes).toEqual([]);
  });

  it("omits themes nobody mentioned", () => {
    expect(analyzeComments(automation, [comment("1", "Receta")]).themes).toEqual([]);
  });

  it("sorts themes with the most mentions first", () => {
    const counts = insights.themes.map((theme) => theme.commentCount);
    expect(counts).toEqual([...counts].sort((first, second) => second - first));
  });
});

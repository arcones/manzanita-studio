import { describe, expect, it } from "vitest";
import { matchesKeyword } from "./keywordMatcher.js";

const recipeSettings = { keyword: "receta" };

describe("matchesKeyword", () => {
  it.each(["Receta", "receta", "RECETA!!", "Recetas", "Recta", "Rezeta", "Receeta", "Recetaa", "Re ceta", "Quiero la receta 🙏"])(
    "matches %s",
    (commentText) => {
      expect(matchesKeyword(commentText, recipeSettings)).toBe(true);
    },
  );

  it.each(["Reserva", "Recetario", "Recordar", "Gracias por compartir", "", "😍😍"])("does not match %s", (commentText) => {
    expect(matchesKeyword(commentText, recipeSettings)).toBe(false);
  });

  it("ignores accents and case", () => {
    expect(matchesKeyword("MÁNZANA", { keyword: "manzana" })).toBe(true);
  });

  it("requires an exact word for keywords shorter than the fuzzy threshold", () => {
    expect(matchesKeyword("yoga", { keyword: "yo" })).toBe(false);
    expect(matchesKeyword("quiero yo", { keyword: "yo" })).toBe(true);
  });
});

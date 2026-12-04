import { describe, expect, it } from "vitest";
import { levenshteinDistance } from "./levenshteinDistance.js";

describe("levenshteinDistance", () => {
  it("is zero for equal strings", () => {
    expect(levenshteinDistance("receta", "receta")).toBe(0);
  });

  it("counts insertions, deletions and substitutions", () => {
    expect(levenshteinDistance("rect", "receta")).toBe(2);
    expect(levenshteinDistance("recetas", "receta")).toBe(1);
    expect(levenshteinDistance("rezeta", "receta")).toBe(1);
  });

  it("handles empty strings", () => {
    expect(levenshteinDistance("", "abc")).toBe(3);
    expect(levenshteinDistance("abc", "")).toBe(3);
  });
});

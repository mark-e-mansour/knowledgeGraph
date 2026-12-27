import { describe, expect, it } from "vitest";
import { normalize, similarityScore } from "../src/domain/similarity";

describe("normalize", () => {
  it("lowercases, trims and collapses whitespace", () => {
    expect(normalize("  Machine   Learning ")).toBe("machine learning");
  });
});

describe("similarityScore", () => {
  it("returns 1 for titles that differ only in case and spacing", () => {
    expect(similarityScore("Machine Learning", "machinelearning")).toBe(1);
  });

  it("returns 0 when either title is empty", () => {
    expect(similarityScore("", "SEO")).toBe(0);
    expect(similarityScore("   ", "SEO")).toBe(0);
  });

  it("scores containment as shorter length over longer length", () => {
    // "spider" (6) inside "spiderman" (9)
    expect(similarityScore("spider", "Spider Man")).toBeCloseTo(6 / 9);
  });

  it("is symmetric", () => {
    expect(similarityScore("Spider Man", "spider")).toBe(similarityScore("spider", "Spider Man"));
    expect(similarityScore("marketing", "market share")).toBe(similarityScore("market share", "marketing"));
  });

  it("falls back to the shared prefix when neither contains the other", () => {
    // "marketing" vs "marketshare": shared prefix "market" (6), longer length 11
    expect(similarityScore("marketing", "market share")).toBeCloseTo(6 / 11);
  });

  it("returns 0 for unrelated titles", () => {
    expect(similarityScore("SEO", "Press releases")).toBe(0);
  });

  it("always stays within [0, 1]", () => {
    const titles = ["AI", "AI search", "search", "SEO", "LLMs", "LLM", "a", ""];
    for (const a of titles) {
      for (const b of titles) {
        const score = similarityScore(a, b);
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(1);
      }
    }
  });
});

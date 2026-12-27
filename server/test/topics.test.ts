import { describe, expect, it } from "vitest";
import { cleanTopics } from "../src/domain/topics";

describe("cleanTopics", () => {
  it("trims titles and drops empty ones", () => {
    expect(cleanTopics(["  SEO ", "", "   ", "LLMs"])).toEqual(["SEO", "LLMs"]);
  });

  it("removes case-insensitive duplicates and keeps the first spelling", () => {
    expect(cleanTopics(["SEO", "seo", "Seo", "AI Search", "ai  search"])).toEqual(["SEO", "AI Search"]);
  });

  it("preserves input order", () => {
    expect(cleanTopics(["c", "a", "b"])).toEqual(["c", "a", "b"]);
  });

  it("ignores non-string values", () => {
    expect(cleanTopics(["SEO", 42, null, undefined, { title: "x" }, "LLMs"])).toEqual(["SEO", "LLMs"]);
  });
});

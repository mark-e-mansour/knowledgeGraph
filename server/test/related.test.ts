import { describe, expect, it } from "vitest";
import { rankRelated } from "../src/domain/related";

const candidates = (...titles: string[]) => titles.map((title, i) => ({ id: i + 1, title }));

describe("rankRelated", () => {
  it("excludes candidates with zero similarity", () => {
    expect(rankRelated("SEO", candidates("Press releases", "Brand visibility"))).toEqual([]);
  });

  it("groups matches case-insensitively and counts occurrences", () => {
    const [result] = rankRelated("SEO", candidates("SEO", "seo", "Seo"));
    expect(result).toMatchObject({ id: 1, title: "SEO", occurrences: 3, similarity: 1, score: 3 });
    expect(result.reason).toBe("identical match found in 3 other graph(s)");
  });

  it("ranks a recurring topic above a one-off partial match", () => {
    const results = rankRelated("AI", candidates("AI search", "AI", "AI"));
    expect(results.map((r) => r.title)).toEqual(["AI", "AI search"]);
    expect(results[0].score).toBe(2);
  });

  it("keeps the best similarity within a group", () => {
    // "LLM" and "LLMs" normalize differently, so they are separate groups.
    const results = rankRelated("LLMs", candidates("LLM", "llm", "LLMs"));
    const llm = results.find((r) => r.title === "LLM");
    expect(llm).toMatchObject({ occurrences: 2, similarity: 0.75, score: 1.5 });
  });

  it("explains partial matches in the reason", () => {
    const [result] = rankRelated("spider", candidates("Spider Man"));
    expect(result.reason).toBe("partial match; best similarity=0.67 found in 1 other graph(s)");
  });

  it("breaks score ties by similarity", () => {
    // "data" vs "data science": 4/11 * 2 occurrences = 0.7273
    // "data" vs "database":     4/8  * 1 occurrence  = 0.5
    const results = rankRelated("data", candidates("database", "Data Science", "data science"));
    expect(results.map((r) => r.title)).toEqual(["Data Science", "database"]);
  });

  it("respects the limit", () => {
    const many = candidates(...Array.from({ length: 30 }, (_, i) => `topic ${i}`));
    expect(rankRelated("topic", many, 5)).toHaveLength(5);
  });
});

import { normalize } from "./similarity";

/**
 * Cleans user-supplied topics: trims them, drops empty and non-string values,
 * and removes case-insensitive duplicates. The first spelling seen is kept
 * for display, and input order is preserved.
 */
export function cleanTopics(input: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const title = raw.trim();
    if (!title) continue;

    const key = normalize(title);
    if (seen.has(key)) continue;

    seen.add(key);
    result.push(title);
  }

  return result;
}

import { normalize, similarityScore } from "./similarity";

export type CandidateTopic = { id: number; title: string };

export type RelatedTopic = {
  id: number;
  title: string;
  /** How many topics in other graphs matched this title. */
  occurrences: number;
  /** Best similarity seen for this title, in [0, 1]. */
  similarity: number;
  /** similarity * occurrences: rewards topics that recur across many graphs. */
  score: number;
  reason: string;
};

export const DEFAULT_RELATED_LIMIT = 20;

const round4 = (n: number): number => Number(n.toFixed(4));

/**
 * Ranks topics from other graphs by how related they are to `currentTitle`.
 *
 * Candidates are grouped by normalized title, so "SEO" in three graphs becomes
 * one result with 3 occurrences. The score multiplies the best similarity by
 * the number of occurrences, so a topic that keeps appearing across graphs
 * ranks above a one-off partial match.
 */
export function rankRelated(
  currentTitle: string,
  candidates: readonly CandidateTopic[],
  limit: number = DEFAULT_RELATED_LIMIT,
): RelatedTopic[] {
  const groups = new Map<string, { id: number; title: string; occurrences: number; maxSimilarity: number }>();

  for (const candidate of candidates) {
    const similarity = similarityScore(currentTitle, candidate.title);
    if (similarity <= 0) continue;

    const key = normalize(candidate.title);
    const group = groups.get(key);

    if (!group) {
      groups.set(key, { id: candidate.id, title: candidate.title, occurrences: 1, maxSimilarity: similarity });
    } else {
      group.occurrences += 1;
      group.maxSimilarity = Math.max(group.maxSimilarity, similarity);
    }
  }

  return Array.from(groups.values())
    .map((g) => ({
      id: g.id,
      title: g.title,
      occurrences: g.occurrences,
      similarity: round4(g.maxSimilarity),
      score: round4(g.maxSimilarity * g.occurrences),
      reason:
        g.maxSimilarity === 1
          ? `identical match found in ${g.occurrences} other graph(s)`
          : `partial match; best similarity=${g.maxSimilarity.toFixed(2)} found in ${g.occurrences} other graph(s)`,
    }))
    .sort((a, b) => b.score - a.score || b.similarity - a.similarity)
    .slice(0, limit);
}

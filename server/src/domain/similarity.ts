/** Lowercases and collapses whitespace so titles can be compared case-insensitively. */
export const normalize = (s: string): string => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Normalized form with all whitespace removed, used for length-based scoring. */
const compact = (s: string): string => normalize(s).replace(/\s+/g, "");

/**
 * Similarity between two topic titles, in the range [0, 1].
 *
 * Rules, in order:
 * 1. Identical after ignoring case and whitespace: 1.
 * 2. One title contains the other: shorter length / longer length
 *    ("spider" vs "spider man" = 6 / 9).
 * 3. Otherwise: length of the shared prefix / longer length.
 *
 * This is deliberately cheap (linear in title length, no dictionaries or models)
 * so it can run over every candidate topic on each request. It does not
 * understand meaning: "car" and "automobile" score 0. See the README roadmap.
 */
export const similarityScore = (a: string, b: string): number => {
  const A = compact(a);
  const B = compact(b);

  if (!A || !B) return 0;
  if (A === B) return 1;

  const [longer, shorter] = A.length >= B.length ? [A, B] : [B, A];

  if (longer.includes(shorter)) {
    return shorter.length / longer.length;
  }

  let i = 0;
  while (i < shorter.length && shorter[i] === longer[i]) i++;
  return i / longer.length;
};

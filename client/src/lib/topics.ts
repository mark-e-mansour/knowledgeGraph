/**
 * Parses a textarea value into topics: one per line, trimmed, empty lines
 * dropped, case-insensitive duplicates removed (first spelling and order kept).
 * Mirrors the server's cleanTopics so the UI count matches what gets saved.
 */
export function parseTopics(text: string): string[] {
  const seen = new Set<string>();
  const topics: string[] = [];

  for (const line of text.split("\n")) {
    const topic = line.trim();
    if (!topic) continue;

    const key = topic.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) continue;

    seen.add(key);
    topics.push(topic);
  }

  return topics;
}

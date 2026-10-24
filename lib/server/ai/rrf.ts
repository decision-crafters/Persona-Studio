/**
 * Reciprocal Rank Fusion (research R6, k = 60). Each input list is ordered best-first.
 * The relevance floor applies to the lexical score (ts_rank_cd) and the vector
 * similarity: a hit survives if either list scored it at or above its floor.
 */
export type RankedHit = { id: string; score: number };
export type FusedHit = {
  id: string;
  rrf: number;
  lexical?: number;
  vector?: number;
};

export const RRF_K = 60;
export const DEFAULT_FLOORS = { lexical: 0.01, vector: 0.3 };

export function rrfMerge(
  lexical: RankedHit[],
  vector: RankedHit[],
  opts: {
    k?: number;
    limit?: number;
    floors?: { lexical: number; vector: number };
  } = {},
): FusedHit[] {
  const k = opts.k ?? RRF_K;
  const floors = opts.floors ?? DEFAULT_FLOORS;
  const fused = new Map<string, FusedHit>();
  const add = (list: RankedHit[], key: "lexical" | "vector") =>
    list.forEach((hit, rank) => {
      const entry = fused.get(hit.id) ?? { id: hit.id, rrf: 0 };
      entry.rrf += 1 / (k + rank + 1);
      entry[key] = hit.score;
      fused.set(hit.id, entry);
    });
  add(lexical, "lexical");
  add(vector, "vector");
  return [...fused.values()]
    .filter(
      (h) =>
        (h.lexical ?? -Infinity) >= floors.lexical ||
        (h.vector ?? -Infinity) >= floors.vector,
    )
    .sort((a, b) => b.rrf - a.rrf || a.id.localeCompare(b.id))
    .slice(0, opts.limit ?? 8);
}

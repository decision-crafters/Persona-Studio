import "server-only";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { knowledgeChunks, knowledgeSources } from "../db/schema";
import { embedQuery } from "../ingestion/embed";
import type { RetrievedPassage } from "./citations";
import { rrfMerge, type RankedHit } from "./rrf";

/**
 * Hybrid retrieval (T052, research R6): owner- and persona-scoped full-text search plus
 * optional cosine KNN, merged with RRF (k = 60), top 8 above the relevance floor.
 */
export type RetrievalResult = {
  passages: RetrievedPassage[];
  mode: "hybrid" | "lexical";
  searched: number;
};

export const LEXICAL_FLOOR = 0.001;
export const VECTOR_FLOOR = 0.3;

/** OR of the question's words; stop words are dropped by to_tsquery('english'). */
export function toOrQuery(question: string): string | null {
  const words = (
    question.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []
  ).slice(0, 32);
  return words.length ? [...new Set(words)].join(" | ") : null;
}

export async function retrieve(
  db: Db,
  ownerId: string,
  personaId: string,
  question: string,
  opts: {
    limit?: number;
    embed?: (q: string) => Promise<number[] | null>;
  } = {},
): Promise<RetrievalResult> {
  const limit = opts.limit ?? 8;
  const scope = and(
    eq(knowledgeChunks.ownerId, ownerId),
    eq(knowledgeChunks.personaId, personaId),
    eq(knowledgeSources.status, "ready"),
    eq(knowledgeChunks.sourceVersion, knowledgeSources.version),
  );
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(knowledgeChunks)
    .innerJoin(
      knowledgeSources,
      eq(knowledgeSources.id, knowledgeChunks.sourceId),
    )
    .where(scope);
  if (!count) return { passages: [], mode: "lexical", searched: 0 };

  const q = toOrQuery(question);
  let lexical: RankedHit[] = [];
  if (q) {
    const tsq = sql`to_tsquery('english', ${q})`;
    const rank = sql<number>`ts_rank_cd(${knowledgeChunks.tsv}, ${tsq})`;
    lexical = (
      await db
        .select({ id: knowledgeChunks.id, score: rank })
        .from(knowledgeChunks)
        .innerJoin(
          knowledgeSources,
          eq(knowledgeSources.id, knowledgeChunks.sourceId),
        )
        .where(and(scope, sql`${knowledgeChunks.tsv} @@ ${tsq}`))
        .orderBy(sql`${rank} desc`)
        .limit(32)
    ).map((r) => ({ id: r.id, score: Number(r.score) }));
  }

  let vector: RankedHit[] = [];
  const embedding = await (opts.embed ?? embedQuery)(question).catch(
    () => null,
  );
  if (embedding) {
    const v = sql`${JSON.stringify(embedding)}::vector`;
    const similarity = sql<number>`1 - (${knowledgeChunks.embedding} <=> ${v})`;
    vector = (
      await db
        .select({ id: knowledgeChunks.id, score: similarity })
        .from(knowledgeChunks)
        .innerJoin(
          knowledgeSources,
          eq(knowledgeSources.id, knowledgeChunks.sourceId),
        )
        .where(and(scope, isNotNull(knowledgeChunks.embedding)))
        .orderBy(sql`${knowledgeChunks.embedding} <=> ${v}`)
        .limit(32)
    ).map((r) => ({ id: r.id, score: Number(r.score) }));
  }

  const fused = rrfMerge(lexical, vector, {
    limit,
    floors: { lexical: LEXICAL_FLOOR, vector: VECTOR_FLOOR },
  });
  const mode = vector.length ? "hybrid" : "lexical";
  if (!fused.length) return { passages: [], mode, searched: count };

  const rows = await db
    .select({
      id: knowledgeChunks.id,
      sourceId: knowledgeChunks.sourceId,
      sourceVersion: knowledgeChunks.sourceVersion,
      ordinal: knowledgeChunks.ordinal,
      text: knowledgeChunks.text,
      location: knowledgeChunks.location,
      title: knowledgeSources.title,
      kind: knowledgeSources.kind,
    })
    .from(knowledgeChunks)
    .innerJoin(
      knowledgeSources,
      eq(knowledgeSources.id, knowledgeChunks.sourceId),
    )
    .where(
      and(
        scope,
        inArray(
          knowledgeChunks.id,
          fused.map((h) => h.id),
        ),
      ),
    );
  const byId = new Map(rows.map((r) => [r.id, r]));

  // Neighbouring chunks give the citation snapshot its context (≤ 600 chars each side).
  const wanted = rows.flatMap((r) => [
    sql`(${r.sourceId}, ${r.ordinal - 1})`,
    sql`(${r.sourceId}, ${r.ordinal + 1})`,
  ]);
  const neighbours = wanted.length
    ? await db
        .select({
          sourceId: knowledgeChunks.sourceId,
          ordinal: knowledgeChunks.ordinal,
          text: knowledgeChunks.text,
        })
        .from(knowledgeChunks)
        .where(
          and(
            eq(knowledgeChunks.ownerId, ownerId),
            sql`(${knowledgeChunks.sourceId}, ${knowledgeChunks.ordinal}) in (${sql.join(wanted, sql`, `)})`,
          ),
        )
    : [];
  const at = (sourceId: string, ordinal: number) =>
    neighbours.find((n) => n.sourceId === sourceId && n.ordinal === ordinal)
      ?.text;

  const passages: RetrievedPassage[] = fused.flatMap((hit, i) => {
    const r = byId.get(hit.id);
    if (!r) return [];
    return [
      {
        n: i + 1,
        chunkId: r.id,
        sourceId: r.sourceId,
        sourceVersion: r.sourceVersion,
        sourceTitle: r.title,
        sourceKind: r.kind,
        location: r.location,
        text: r.text,
        contextBefore: at(r.sourceId, r.ordinal - 1)?.slice(-600),
        contextAfter: at(r.sourceId, r.ordinal + 1)?.slice(0, 600),
      },
    ];
  });
  passages.forEach((p, i) => (p.n = i + 1));
  return { passages, mode, searched: count };
}

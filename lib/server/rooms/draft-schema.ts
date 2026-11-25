import { z } from "zod";

/**
 * The outcome draft the drafter returns (002 FR-016). Its own module, with no database
 * code, so the 017 model benchmark checks a model's draft against the very same schema.
 */
export const draftSchema = z.object({
  summary: z.string().min(1).max(4000),
  positions: z
    .array(
      z.object({
        personaId: z.string().max(100),
        position: z.string().max(1000),
      }),
    )
    .max(10),
  agreement: z.enum(["agree", "disagree", "unclear"]),
  confidence: z.enum(["high", "medium", "low"]),
  citedMessageIds: z.array(z.string().max(100)).max(50),
});

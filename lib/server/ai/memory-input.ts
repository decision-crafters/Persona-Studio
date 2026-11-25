import { z } from "zod";
import { MEMORY_TEXT_MAX } from "@/lib/memory-states";

/**
 * The `propose_memory` tool's input (T092). Its own module, with no database code, so the
 * 017 model benchmark can check a model's proposal against the very same schema.
 */
export const proposeMemoryInput = z.object({
  text: z
    .string()
    .min(1)
    .max(MEMORY_TEXT_MAX)
    .describe("One short sentence to remember, in the third person."),
});

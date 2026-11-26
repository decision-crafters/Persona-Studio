/**
 * 017 T009: the mock provider's benchmark model ids, in their own module so production
 * code can list them (only when AI_PROVIDER=mock) without loading the mock models.
 */
export const BENCH_MOCK_IDS = [
  "mock:bench-pass",
  "mock:bench-no-cite",
  "mock:bench-loop-tools",
  "mock:bench-error",
] as const;

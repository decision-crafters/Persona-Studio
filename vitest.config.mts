import { fileURLToPath } from "node:url";
import { workflow } from "@workflow/vitest";
import { defineConfig } from "vitest/config";

const alias = { "@": fileURLToPath(new URL("./", import.meta.url)) };

export default defineConfig({
  resolve: { alias },
  test: {
    passWithNoTests: true,
    projects: [
      {
        resolve: { alias },
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        resolve: { alias },
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          setupFiles: ["tests/integration/setup.ts"],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
      {
        // 007 (research R1): workflows run in-process on the Local World. `vi.mock()`
        // doesn't work inside workflow tests; inject fakes through arguments instead.
        plugins: [workflow()],
        // `vi.mock()` doesn't reach workflow code, so "server-only" resolves to its empty
        // build here (Next does the same with the react-server condition).
        resolve: {
          alias: {
            ...alias,
            "server-only": fileURLToPath(
              new URL("./node_modules/server-only/empty.js", import.meta.url),
            ),
          },
        },
        test: {
          name: "workflow",
          include: ["tests/workflow/**/*.test.ts"],
          // Never the developer's .pglite: tests set an in-memory database, and this is
          // only a fallback.
          env: { PGLITE_DIR: ".pglite-workflow-test" },
          environment: "node",
          setupFiles: ["tests/integration/setup.ts"],
          testTimeout: 60_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
});

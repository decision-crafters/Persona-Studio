import { start } from "workflow/api";
import { describe, expect, it } from "vitest";
import { smokeWorkflow } from "./fixtures/smoke";

/** 007 T005: the workflow Vitest project runs a workflow and a step in-process. */
describe("workflow engine", () => {
  it("runs a workflow with one step to completion", async () => {
    const run = await start(smokeWorkflow, ["ok"]);
    expect(await run.returnValue).toBe("OK!");
    expect(await run.status).toBe("completed");
  });
});

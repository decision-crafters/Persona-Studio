import { describe, expect, it, vi } from "vitest";
import { startWorkflowWorld } from "@/lib/server/workflow/boot";

/** #202: the engine's World is started at boot, so interrupted runs resume. */
describe("startWorkflowWorld", () => {
  it("starts a World that has start()", async () => {
    const start = vi.fn(async () => {});
    expect(await startWorkflowWorld("nodejs", async () => ({ start }))).toBe(
      true,
    );
    expect(start).toHaveBeenCalledOnce();
  });

  it("does nothing for a World without start() (Vercel's managed World)", async () => {
    expect(await startWorkflowWorld("nodejs", async () => ({}))).toBe(false);
  });

  it("never loads the World on the edge runtime", async () => {
    const getWorld = vi.fn(async () => ({ start: async () => {} }));
    expect(await startWorkflowWorld("edge", getWorld)).toBe(false);
    expect(getWorld).not.toHaveBeenCalled();
  });

  it("logs a failed start instead of crashing the server", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = async () => ({
      start: async () => {
        throw new Error("data dir locked");
      },
    });
    expect(await startWorkflowWorld("nodejs", failing)).toBe(false);
    expect(err).toHaveBeenCalledWith(
      expect.stringContaining("[workflow-boot]"),
    );
    err.mockRestore();
  });
});

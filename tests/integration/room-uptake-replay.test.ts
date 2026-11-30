import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { getRoom } from "@/lib/server/rooms/service";
import { roomCtx, setupRoom } from "./rooms-helpers";
import { chunksOfStream } from "./rooms-helpers";
import { savedReply, setUptake } from "./uptake-helpers";

/**
 * 021 T026 (quickstart V12; SC-001, FR-015): a synthetic four-member outline room, with
 * and without uptake. The members are scripted: each writes a whole outline unless it is
 * asked to take up another's. It shows the mechanism, not what real models do (SC-006).
 */
process.env.RATE_LIMIT_CHAT_PER_10_MIN = "1000";
const NAMES = ["Mira", "Tomas", "Ines", "Olu"];
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

function writer() {
  let calls = 0;
  const reply = (name: string, raw: string) => {
    const asked = raw.includes("responds_to: <the id");
    if (!raw.includes("discuss: respond"))
      return `${name} would open at the river.`;
    if (!asked) return `OUTLINE by ${name}: 1. river 2. mill 3. storm`;
    const peers = [
      ...raw.matchAll(
        /<room_reply id="(t-[0-9a-f]{16})"[^>]*>(.*?)<\/room_reply>/g,
      ),
    ].filter((m) => !m[2].startsWith(name));
    const outline = peers.findLast((m) => m[2].includes("OUTLINE"));
    const [, id, text] = outline ?? peers.at(-1)!;
    const wrong = [
      ...raw.matchAll(
        /<restated of="[^"]*" in="(t-[0-9a-f]{16})" by="[^"]*">(.*?)<\/restated>/g,
      ),
    ].filter((m) => m[2].includes("mill first"));
    return [
      `responds_to: ${id} "${text.slice(0, 20)}"`,
      `move: ${outline ? "agree-and-extend" : "answer"}`,
      // Ines gets it wrong; everyone else restates it plainly.
      `restatement: ${name === "Ines" ? "They want the mill first." : "They want to begin at the river."}`,
      ...wrong.map(
        (m) => `correction: ${m[1]} "The river first, then the mill."`,
      ),
      "",
      raw.includes("OUTLINE by")
        ? `${name} adds a scene to it.`
        : `OUTLINE by ${name}: 1. river 2. mill 3. storm`,
    ].join("\n");
  };
  const model = new MockLanguageModelV4({
    provider: "mock",
    modelId: "outline",
    doStream: async (o) => {
      calls++;
      const system = JSON.stringify(
        o.prompt.filter((m) => m.role === "system"),
      );
      const rest = o.prompt
        .filter((m) => m.role !== "system")
        .map((m) => JSON.stringify(m.content))
        .join("\n")
        .replaceAll('\\"', '"');
      const name = NAMES.find((n) => system.includes(n)) ?? "?";
      return {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start" as const, id: "t" },
            { type: "text-delta" as const, id: "t", delta: reply(name, rest) },
            { type: "text-end" as const, id: "t" },
            {
              type: "finish" as const,
              usage,
              finishReason: { unified: "stop" as const, raw: "stop" },
            },
          ],
        }),
      };
    },
  });
  return { model, count: () => calls };
}

async function replay(on: boolean) {
  const ctx = await setupRoom(NAMES);
  await setUptake(ctx, on);
  const w = writer();
  const room = roomCtx(ctx.db, ctx.ownerId, ctx.roomId, w.model);
  const later = [];
  for (const kind of ["message", "discuss", "discuss"] as const) {
    const s = await room.start(
      kind === "message" ? { text: "Draft the book's outline." } : { kind },
    );
    if (!s.ok) throw new Error(s.error.message);
    for (const n of NAMES) {
      await chunksOfStream(await room.turn(s.data.roundId, ctx.personas[n]));
      if (kind === "discuss")
        later.push(await savedReply(ctx, s.data.roundId, n));
    }
  }
  const r = await getRoom(ctx.db, ctx.ownerId, { roomId: ctx.roomId });
  if (!r.ok) throw new Error(r.error.message);
  return {
    calls: w.count(),
    later,
    outlines: later.filter((m) => m.text.includes("OUTLINE")).length,
    states: Object.values(r.data.uptakeStates),
  };
}

describe("the outline room, replayed", () => {
  it("on: every due reply has a valid uptake, a wrong restatement is corrected, one outline", async () => {
    const on = await replay(true);
    expect(on.later).toHaveLength(8);
    for (const m of on.later) {
      expect(m.meta.uptakeNotes ?? []).not.toContain("missing");
      expect(m.meta.uptake).toBeDefined();
      expect(m.text).not.toContain("responds_to");
    }
    expect(on.outlines).toBe(1);
    expect(on.states.filter((s) => s.state === "corrected")).toContainEqual({
      state: "corrected",
      correction: "The river first, then the mill.",
    });
  });
  it("off: the same room writes the same outline over and over, and takes nothing up", async () => {
    const off = await replay(false);
    expect(off.outlines).toBe(8);
    expect(off.states).toEqual([]);
    for (const m of off.later) expect(m.meta.uptake).toBeUndefined();
  });
  it("makes the same number of model calls on and off (FR-015)", async () => {
    expect((await replay(true)).calls).toBe((await replay(false)).calls);
  });
});

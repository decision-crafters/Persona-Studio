import assert from "node:assert/strict";
import { test } from "vitest";
import { createEmptyPersona, mockData } from "@/lib/mock-data";
import type { PersonaData } from "@/lib/types";

const profiles = Object.values(mockData.personas);

test("mock records and citations stay scoped to their persona", () => {
  for (const [id, entry] of Object.entries(mockData.personas)) {
    assert.equal(entry.persona.id, id);
    assert.equal(typeof id, "string");
    for (const records of [
      entry.knowledge,
      entry.memories,
      entry.toolSources,
      entry.conversations,
      entry.toolCalls,
    ]) {
      assert.ok(records.every((record) => record.personaId === id));
    }
    for (const citation of entry.citations) {
      assert.equal(typeof citation.n, "string");
      assert.ok(citation.passage.length > 0);
      assert.ok(citation.location.length > 0);
      assert.equal(citation.conversationId, entry.conversations[0].id);
      if (citation.kind === "passage") {
        const source = entry.knowledge.find(
          (source) => source.id === citation.sourceId,
        );
        assert.equal(source?.status, "ready");
        assert.equal(citation.sourceKind, source.kind);
      } else {
        assert.equal(citation.sourceKind, "tool");
        assert.ok(
          entry.toolCalls.some(
            (call) => call.id === citation.toolCallId && call.kind === "read",
          ),
        );
      }
    }
  }
});

test("fixtures cover changed passages, tool results and independent approvals", () => {
  for (const entry of profiles) {
    const passages = entry.citations.filter((c) => c.kind === "passage");
    assert.equal(passages.length, 2);
    assert.equal(new Set(passages.map((c) => c.location)).size, 2);
    assert.equal(passages.filter((c) => c.status === "changed").length, 1);
    assert.equal(
      entry.citations.filter((c) => c.kind === "tool_result").length,
      1,
    );
    assert.equal(entry.toolCalls.filter((c) => c.kind === "read").length, 1);
    assert.equal(
      entry.toolCalls.filter(
        (c) => c.kind === "write" && c.status === "pending",
      ).length,
      2,
    );
    assert.ok(entry.memories.every((m) => m.visibility === "private"));
    assert.ok(entry.persona.createdAt);
    assert.ok(
      entry.knowledge.every((s) => s.createdAt && s.version >= 1 && s.kind),
    );
    assert.equal("documents" in entry, false);
    for (const call of entry.toolCalls) {
      const source = entry.toolSources.find((s) => s.name === call.sourceName);
      const tool = source?.tools.find((t) => t.name === call.toolName);
      assert.equal(tool?.kind, call.kind);
      if (call.status === "pending") assert.equal(call.decidedAt, undefined);
    }
  }
});

test("each persona has one seeded assistant message whose references resolve", () => {
  for (const entry of profiles) {
    const conversation = entry.conversations[0];
    const messages = entry.messages[conversation.id];
    assert.equal(messages.length, 1);
    const [message] = messages;
    assert.equal(message.role, "assistant");
    const chips = message.parts.filter((p) => p.type === "data-citation");
    assert.deepEqual(
      chips.map((p) => p.data.n),
      ["1", "2", "T1"],
    );
    assert.equal(chips[1].data.status, "changed");
    for (const citation of entry.citations) {
      assert.equal(citation.conversationId, conversation.id);
      assert.ok(
        messages.some((m) => m.id === citation.messageId),
        `citation ${citation.citationId} messageId resolves`,
      );
      if (citation.kind === "passage") {
        assert.ok(citation.contextBefore && citation.contextAfter);
      }
    }
    const toolParts = message.parts.filter((p) => p.type === "tool-call");
    assert.deepEqual(
      toolParts.map((p) => p.toolCallId).sort(),
      entry.toolCalls.map((c) => c.id).sort(),
    );
    for (const part of toolParts) {
      assert.ok(entry.toolCalls.some((c) => c.id === part.toolCallId));
    }
  }
});

test("new personas start empty and never inherit another persona profile", () => {
  const existing = profiles.map((entry) => entry.persona);
  const first = createEmptyPersona(
    existing,
    "new-one",
    "2026-10-18T12:00:00.000Z",
  );
  const second = createEmptyPersona(
    [...existing, first.persona],
    "new-two",
    "2026-10-18T12:01:00.000Z",
  );
  for (const entry of [first, second]) {
    for (const key of [
      "knowledge",
      "memories",
      "toolSources",
      "conversations",
      "citations",
      "toolCalls",
    ]) {
      assert.deepEqual(entry[key as keyof PersonaData], []);
    }
    assert.deepEqual(entry.messages, {});
    assert.deepEqual(entry.persona.values, []);
    assert.deepEqual(entry.persona.boundaries, []);
    assert.equal(entry.persona.voiceGuide, "");
    assert.equal(entry.persona.backstory, "");
    assert.ok(
      !existing.some((persona) => persona.accent === entry.persona.accent),
    );
  }
  assert.deepEqual(first.persona.avatar, { kind: "preset", index: 6 });
  assert.deepEqual(second.persona.avatar, { kind: "preset", index: 7 });
  assert.notEqual(first.persona.accent, second.persona.accent);
  first.memories.push({
    id: "test",
    personaId: "new-one",
    text: "Private",
    status: "accepted",
    visibility: "private",
    createdAt: "2026-10-18T12:00:00.000Z",
  });
  assert.deepEqual(second.memories, []);
});

test("default write tools require approval and room turns use known persona ids", () => {
  for (const entry of profiles) {
    for (const source of entry.toolSources) {
      for (const tool of source.tools) {
        if (tool.kind !== "read") assert.equal(tool.permission, "approval");
      }
    }
  }
  for (const room of mockData.rooms) {
    assert.ok(room.members.every((id) => mockData.personas[id]));
    assert.ok(
      mockData.roomTurns[room.id].every(
        (turn) => turn.id === "user" || room.members.includes(turn.id),
      ),
    );
  }
});

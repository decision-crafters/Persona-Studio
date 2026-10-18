import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyPersona, mockData } from '../lib/mock-data.ts';

const profiles = Object.values(mockData.personas);

test('mock records and citations stay scoped to their persona', () => {
  for (const [id, entry] of Object.entries(mockData.personas)) {
    assert.equal(entry.persona.id, id);
    assert.equal(typeof id, 'string');
    for (const records of [entry.knowledge, entry.memories, entry.toolSources, entry.conversations, entry.citations]) {
      assert.ok(records.every(record => record.personaId === id));
    }
    for (const citation of entry.citations) {
      const source = entry.knowledge.find(source => source.id === citation.sourceId);
      const document = entry.documents.find(document => document.id === citation.sourceId);
      assert.equal(source?.status, 'ready');
      assert.equal(document?.paragraphs[citation.paragraphIndex], citation.quote);
    }
  }
});

test('one-on-one conversations have no canned seed transcript', () => {
  for (const entry of profiles) {
    for (const conversation of entry.conversations) {
      assert.deepEqual(entry.messages[conversation.id], []);
    }
  }
});

test('new personas start empty and never inherit another persona profile', () => {
  const existing = profiles.map(entry => entry.persona);
  const first = createEmptyPersona(existing, 'new-one', '2026-10-18T12:00:00.000Z');
  const second = createEmptyPersona([...existing, first.persona], 'new-two', '2026-10-18T12:01:00.000Z');
  for (const entry of [first, second]) {
    for (const key of ['knowledge', 'memories', 'toolSources', 'conversations', 'citations', 'documents', 'toolCalls']) {
      assert.deepEqual(entry[key], []);
    }
    assert.deepEqual(entry.messages, {});
    assert.deepEqual(entry.persona.values, []);
    assert.deepEqual(entry.persona.boundaries, []);
    assert.equal(entry.persona.voiceGuide, '');
    assert.equal(entry.persona.backstory, '');
    assert.ok(!existing.some(persona => persona.accent === entry.persona.accent));
  }
  assert.deepEqual(first.persona.avatar, { kind: 'preset', index: 6 });
  assert.deepEqual(second.persona.avatar, { kind: 'preset', index: 7 });
  assert.notEqual(first.persona.accent, second.persona.accent);
  first.memories.push({ id: 'test', personaId: 'new-one', text: 'Private', status: 'accepted', visibility: 'private', createdAt: '2026-10-18T12:00:00.000Z' });
  assert.deepEqual(second.memories, []);
});

test('default write tools require approval and room turns use known persona ids', () => {
  for (const entry of profiles) {
    for (const source of entry.toolSources) {
      for (const tool of source.tools) {
        if (tool.kind !== 'read') assert.equal(tool.permission, 'approval');
      }
    }
  }
  for (const room of mockData.rooms) {
    assert.ok(room.members.every(id => mockData.personas[id]));
    assert.ok(mockData.roomTurns[room.id].every(turn => turn.id === 'user' || room.members.includes(turn.id)));
  }
});

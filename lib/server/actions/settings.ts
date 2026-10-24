"use server";
import { withOwner } from "../require-owner";
import { testChatModel as runTest } from "../ai/test-model";
import { ok } from "./result";

/** Settings › testChatModel. Reports reachability only, never key values. */
export async function testChatModel(input: { model?: string } = {}) {
  return withOwner(async () => ok(await runTest(input.model)));
}

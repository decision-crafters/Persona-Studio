/**
 * pnpm session-grants:races  (027 T030; FR-009, FR-016, SC-004)
 *
 * Runs session read grants under concurrency on a THROWAWAY database, such as a schema-only
 * Neon branch: no grant past its allowance, one row per call, one escalation per step, and
 * Stop allowing and End session holding for the next call. It writes and deletes rows, so it
 * refuses a database that holds any. It prompts for the connection string (hidden), takes no
 * arguments and reads no environment. Calls no tool and sends nothing. Record counts only in
 * specs/027-session-read-grants/reviews/grant.md.
 * Exit codes: 0 passed · 1 a race failed · 2 not run · 3 inconclusive.
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { sql } from "drizzle-orm";
import type { Db } from "@/lib/server/db/client";
import * as schema from "@/lib/server/db/schema";
import {
  exitCode,
  refusal,
  runSessionGrantRaces,
} from "../tests/races/session-grant-races";

const ROUNDS = 10;
const say = (line: string) => void process.stdout.write(`${line}\n`);

async function ask(text: string, hidden: boolean): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!muted) process.stdout.write(chunk, encoding);
      done();
    },
  });
  const rl = createInterface({
    input: process.stdin,
    output,
    terminal: true,
    historySize: 0,
  });
  try {
    return await new Promise<string>((resolve, reject) => {
      rl.on("SIGINT", () => rl.close());
      rl.on("close", () => reject(new Error("cancelled")));
      if (hidden) process.stdout.write(text);
      muted = hidden;
      rl.question(hidden ? "" : text, resolve);
    });
  } finally {
    muted = false;
    if (hidden) process.stdout.write("\n");
    rl.close();
  }
}

async function main(): Promise<number> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    process.stderr.write(
      "session-grants:races needs a terminal, so what you type can be hidden.\n",
    );
    return 2;
  }
  if (typeof globalThis.WebSocket !== "function") {
    say("session-grants:races needs Node 24. Nothing was run.");
    return 2;
  }
  let url: string;
  let label: string;
  try {
    url = (
      await ask("Throwaway branch's POOLED connection string (hidden): ", true)
    ).trim();
    const u = new URL(url);
    if (!["postgres:", "postgresql:"].includes(u.protocol)) throw new Error();
    label = `${u.hostname}${u.pathname}`;
  } catch {
    say("That isn't a connection string. Nothing was run.");
    return 2;
  }
  // As production does (lib/server/db/client.ts): queries over HTTP, transactions over a
  // WebSocket.
  neonConfig.webSocketConstructor = globalThis.WebSocket; // Node 24 built-in
  neonConfig.poolQueryViaFetch = true;
  // Two pools, like two server instances.
  const pools = [0, 1].map(() => {
    const p = new Pool({ connectionString: url, max: 10 });
    p.on("error", () => {}); // an unhandled one would print connection details
    return p;
  });
  try {
    const dbs = pools.map(
      (client) => drizzle({ client, schema }) as unknown as Db,
    ) as [Db, Db];
    say(`Database: ${label}`);
    if (!label.includes("-pooler."))
      say("Note: that isn't a pooled address. Production uses the pooled one.");
    let refused: string | null;
    try {
      refused = await refusal(dbs[0]);
    } catch {
      say(
        "Couldn't read that database, or it doesn't have the studio's tables. Nothing was run.",
      );
      return 2;
    }
    if (refused) {
      say(`REFUSED: ${refused} Use a schema-only branch. Nothing was changed.`);
      return 2;
    }
    const typed = await ask(
      "It's empty. Type 'throwaway' to write test rows to it: ",
      false,
    ).catch(() => "");
    if (typed.trim() !== "throwaway") {
      say("Stopped. Nothing was run.");
      return 2;
    }
    const setting = (await dbs[0].execute(
      sql`select current_setting('default_transaction_isolation') as level`,
    )) as unknown as { rows: { level: string }[] };
    say(`Default isolation: ${setting.rows[0]?.level}`);
    const results = await runSessionGrantRaces(dbs, ROUNDS, say);
    const code = exitCode(results);
    say(
      code === 0
        ? "PASSED: no grant went past its allowance, and the locks are shown to matter."
        : code === 1
          ? "FAILED: see above."
          : "INCONCLUSIVE: no race failed, but an error, or a removed lock that never mattered, means the passes don't show that the locks work. Run it again.",
    );
    say("The test rows were deleted. Now delete the branch.");
    return code;
  } catch (e) {
    say(
      `Stopped by an error (${(e as Error)?.name ?? "error"}). Delete the branch.`,
    );
    return 1;
  } finally {
    await Promise.all(pools.map((p) => p.end().catch(() => {})));
  }
}

void main().then((code) => {
  process.exitCode = code;
});

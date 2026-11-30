/**
 * pnpm account:races  (019 T053, specs/019-owner-account-recovery/checklists/release-check.md)
 *
 * Runs the account recovery races on a THROWAWAY database, such as a schema-only Neon
 * branch. It writes and deletes rows, so it refuses a database that holds any. It prompts
 * for the connection string (hidden), takes no arguments and reads no environment. Sends no
 * email. Exit codes: 0 passed · 1 a race failed · 2 not run · 3 inconclusive.
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import type { Db } from "@/lib/server/db/client";
import * as schema from "@/lib/server/db/schema";
import {
  exitCode,
  runAccountRaces,
  tablesWithRows,
} from "../tests/races/account-races";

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
      "account:races needs a terminal, so what you type can be hidden.\n",
    );
    return 2;
  }
  let url: string;
  let label: string;
  try {
    url = (
      await ask("Throwaway database connection string (hidden): ", true)
    ).trim();
    const u = new URL(url);
    if (!["postgres:", "postgresql:"].includes(u.protocol)) throw new Error();
    label = `${u.hostname}${u.pathname}`;
  } catch {
    say("That isn't a connection string. Nothing was run.");
    return 2;
  }
  neonConfig.webSocketConstructor = globalThis.WebSocket; // Node 24 built-in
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
    let used: string[];
    try {
      used = await tablesWithRows(dbs[0]);
    } catch {
      say(
        "Couldn't read that database, or it doesn't have the studio's tables. Nothing was run.",
      );
      return 2;
    }
    if (used.length) {
      say(
        `REFUSED: this database holds data (${used.length} tables, such as ${used[0]}). Use a schema-only branch. Nothing was changed.`,
      );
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
    const results = await runAccountRaces(dbs, ROUNDS, say);
    const code = exitCode(results);
    say(
      code === 0
        ? "PASSED: every race held, and both locks are shown to matter."
        : code === 1
          ? "FAILED: see above."
          : "INCONCLUSIVE: a race with its lock removed never broke, so the passes don't show that the lock works. Run it again.",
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

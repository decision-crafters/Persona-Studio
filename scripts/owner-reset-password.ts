/**
 * pnpm owner:reset-password  (019 US4, FR-020, docs/account-recovery.md)
 *
 * Resets the studio owner's password, given access to its database. Prompts for everything;
 * takes no arguments and reads no environment. Secrets are typed hidden and never printed.
 * Exit codes: 0 changed · 1 not changed or not confirmed (says which) · 2 no terminal.
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { neonConfig, Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import {
  runOwnerReset,
  type OwnerResetIo,
} from "@/lib/server/account/reset-command";
import type { Db } from "@/lib/server/db/client";
import * as schema from "@/lib/server/db/schema";

const open: OwnerResetIo["open"] = async (url) => {
  neonConfig.webSocketConstructor = globalThis.WebSocket; // Node 24 built-in
  const pool = new Pool({ connectionString: url });
  pool.on("error", () => {}); // an unhandled one would print connection details
  return {
    db: drizzle({ client: pool, schema }) as unknown as Db,
    close: () => pool.end(),
  };
};

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    process.stderr.write(
      "owner:reset-password needs a terminal, so what you type can be hidden.\n",
    );
    process.exitCode = 2;
    return;
  }
  // readline echoes what is typed through this stream, so dropping writes hides it.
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
  let cancel = () => {};
  rl.on("SIGINT", () => rl.close());
  rl.on("close", () => cancel()); // Ctrl-C or Ctrl-D

  const ask: OwnerResetIo["ask"] = (text, { hidden }) =>
    new Promise((resolve, reject) => {
      const done = () => {
        muted = false;
        cancel = () => {};
        if (hidden) process.stdout.write("\n");
      };
      cancel = () => {
        done();
        reject(new Error("cancelled"));
      };
      // readline redraws its line, so a visible prompt must be its own; a hidden one is
      // written here, because muting would hide it too.
      if (hidden) process.stdout.write(text);
      muted = hidden;
      rl.question(hidden ? "" : text, (answer) => {
        done();
        resolve(answer);
      });
    });

  try {
    process.exitCode = await runOwnerReset({
      ask,
      print: (line) => process.stdout.write(`${line}\n`),
      open,
    });
  } finally {
    rl.close();
  }
}

void main();

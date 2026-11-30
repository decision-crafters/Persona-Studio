import { randomUUID } from "node:crypto";
import { getTableColumns, getTableName, is, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it } from "vitest";
import { createAuthForTests } from "@/lib/server/auth";
import { getDb, type Db } from "@/lib/server/db/client";
import * as schema from "@/lib/server/db/schema";
import { runOwnerReset } from "@/lib/server/account/reset-command";
import { createPersona } from "@/lib/server/repos/personas";

/** 019 T046 (FR-020, US4): recovery with database access, without email. */
const URL_SECRET = "connection-secret";
const url = `postgresql://user:${URL_SECRET}@db.example.test/studio?sslmode=require`;
const email = "owner@example.test";
const OLD = "old password one";
const NEW = "new password two";
const env = {
  BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-00",
  BETTER_AUTH_URL: "http://localhost:3000",
};
let auth: Awaited<ReturnType<typeof createAuthForTests>>;

async function run(answers: string[], db?: Db) {
  const left = [...answers];
  const prompts: { text: string; hidden: boolean }[] = [];
  const lines: string[] = [];
  const opened: string[] = [];
  let closed = 0;
  const code = await runOwnerReset({
    ask: async (text, { hidden }) => {
      prompts.push({ text, hidden });
      const next = left.shift();
      if (next === undefined) throw new Error("no more answers");
      return next;
    },
    print: (line) => lines.push(line),
    open: async (u) => {
      opened.push(u);
      return { db: db ?? (await getDb()), close: async () => void closed++ };
    },
  });
  return { code, prompts, output: lines.join("\n"), opened, closed };
}

/** Every row of every table, so "nothing else changed" means all of them. */
async function snapshot() {
  const db = await getDb();
  const out: Record<string, unknown> = {};
  for (const table of Object.values(schema)) {
    if (!is(table, PgTable)) continue;
    expect(Object.keys(getTableColumns(table)).length).toBeGreaterThan(0);
    out[getTableName(table)] = await db.select().from(table as PgTable);
  }
  return out;
}

const signsIn = (password: string) =>
  auth.api.signInEmail({ body: { email, password } }).then(
    () => true,
    () => false,
  );

beforeEach(async () => {
  const db = await getDb();
  await db.delete(schema.deployment);
  await db.delete(schema.user);
  auth = await createAuthForTests(db, env);
  await auth.api.signUpEmail({ body: { email, password: OLD, name: "Owner" } });
  await auth.api.signInEmail({ body: { email, password: OLD } });
});

describe("owner:reset-password", () => {
  it("resets the password, ends every session and closes the connection", async () => {
    const r = await run([url, email, NEW, NEW]);
    expect(r).toMatchObject({ code: 0, opened: [url], closed: 1 });
    expect(await (await getDb()).select().from(schema.session)).toEqual([]);
    expect(await signsIn(OLD)).toBe(false);
    expect(await signsIn(NEW)).toBe(true);
  });

  it("changes nothing but the password and the sessions", async () => {
    const db = await getDb();
    const [{ id }] = await db.select().from(schema.user);
    await createPersona(db, id, { name: "Keeper" });
    const before = await snapshot();
    await run([url, email, NEW, NEW]);
    const after = await snapshot();
    for (const s of [before, after]) {
      delete s.session;
      for (const a of s.account as Record<string, unknown>[]) {
        delete a.password;
        delete a.updatedAt;
      }
    }
    expect(after).toEqual(before);
  });

  it("hides every secret, and shows the database and owner before the password", async () => {
    const r = await run([url, email, NEW, NEW]);
    expect(r.prompts.map((p) => p.hidden)).toEqual([true, false, true, true]);
    expect(r.output).toContain("db.example.test/studio");
    expect(r.output).toContain(email);
    const [{ password: hash }] = await (
      await getDb()
    )
      .select()
      .from(schema.account);
    const shown = r.output + r.prompts.map((p) => p.text).join("\n");
    for (const secret of [URL_SECRET, NEW, OLD, hash!])
      expect(shown).not.toContain(secret);
  });

  it("accepts the owner's address in any case, with spaces around it", async () => {
    const r = await run([` ${url} `, ` ${email.toUpperCase()} `, NEW, NEW]);
    expect(r.code).toBe(0);
  });

  it.each([
    ["a wrong address", [url, "other@example.test"], /doesn't match/],
    ["an empty address", [url, ""], /doesn't match/],
    ["a short password", [url, email, "short"], /at least 10/],
    ["a long password", [url, email, "x".repeat(129)], /at most 128/],
    ["passwords that differ", [url, email, NEW, "another one"], /don't match/],
  ])("changes nothing for %s", async (_, answers, message) => {
    const before = await snapshot();
    const r = await run(answers as string[]);
    expect(r).toMatchObject({ code: 1, closed: 1 });
    expect(r.output).toMatch(message as RegExp);
    expect(r.output).toMatch(/Nothing was changed/);
    expect(await snapshot()).toEqual(before);
  });

  it.each([
    "",
    "not a url",
    "https://db.example.test/x",
    `mysql://u:${URL_SECRET}@h/d`,
  ])("refuses %j without connecting or repeating it", async (bad) => {
    const r = await run([bad]);
    expect(r).toMatchObject({ code: 1, opened: [], closed: 0 });
    expect(r.output).not.toContain(URL_SECRET);
  });

  it("changes nothing when there is no owner", async () => {
    const db = await getDb();
    await db.delete(schema.deployment);
    const r = await run([url]);
    expect(r).toMatchObject({ code: 1, closed: 1 });
    expect(r.output).toMatch(/no owner/i);
  });

  it("changes nothing when cancelled", async () => {
    const before = await snapshot();
    const r = await run([url, email, NEW]); // the last prompt is interrupted
    expect(r).toMatchObject({ code: 1, closed: 1 });
    expect(await snapshot()).toEqual(before);
  });

  it("never shows an unexpected error's text", async () => {
    const lines: string[] = [];
    const code = await runOwnerReset({
      ask: async () => {
        throw new Error(`unexpected, with ${URL_SECRET}`);
      },
      print: (l) => lines.push(l),
      open: async () => ({ db: await getDb(), close: async () => {} }),
    });
    expect(code).toBe(1);
    expect(lines).toEqual(["Stopped. Nothing was changed."]);
  });

  it("never shows a raw database error", async () => {
    const broken = new Proxy({} as Db, {
      get() {
        throw new Error(`connect failed for ${url} (${randomUUID()})`);
      },
    });
    const r = await run([url], broken);
    expect(r).toMatchObject({ code: 1, closed: 1 });
    expect(r.output).toMatch(/Couldn't read/);
    expect(r.output).not.toContain(URL_SECRET);
  });

  it("doesn't claim nothing changed when the write's outcome is unknown", async () => {
    const db = await getDb();
    const broken = new Proxy(db, {
      get(target, prop) {
        if (prop === "transaction")
          return async () => {
            throw new Error(`lost connection to ${url}`);
          };
        const v = Reflect.get(target, prop);
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
    const r = await run([url, email, NEW, NEW], broken);
    expect(r.code).toBe(1);
    expect(r.output).toMatch(/try signing in/i);
    expect(r.output).not.toMatch(/Nothing was changed/);
    expect(r.output).not.toContain(URL_SECRET);
  });

  it("refuses when the password changed while it was running", async () => {
    const db = await getDb();
    const lines: string[] = [];
    const answers = [url, email, NEW, NEW];
    const code = await runOwnerReset({
      ask: async () => {
        if (answers.length === 1)
          await db.execute(
            sql`update account set password = 'changed meanwhile'`,
          );
        return answers.shift()!;
      },
      print: (l) => lines.push(l),
      open: async () => ({ db, close: async () => {} }),
    });
    expect(code).toBe(1);
    expect(lines.join("\n")).toMatch(/Nothing was changed/);
    const [a] = await db.select().from(schema.account);
    expect(a.password).toBe("changed meanwhile");
  });
});

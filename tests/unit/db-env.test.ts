import { describe, expect, it } from "vitest";
import { databaseUrl, databaseUrlUnpooled } from "@/lib/server/db/env";

describe("database env aliases", () => {
  it("prefers DATABASE_URL, falls back to POSTGRES_URL", () => {
    expect(databaseUrl({ DATABASE_URL: "a", POSTGRES_URL: "b" } as never)).toBe(
      "a",
    );
    expect(databaseUrl({ POSTGRES_URL: "b" } as never)).toBe("b");
    expect(databaseUrl({} as never)).toBeUndefined();
  });
  it("unpooled prefers DATABASE_URL_UNPOOLED, then POSTGRES_URL_NON_POOLING, then pooled", () => {
    expect(
      databaseUrlUnpooled({
        DATABASE_URL_UNPOOLED: "u",
        POSTGRES_URL_NON_POOLING: "n",
      } as never),
    ).toBe("u");
    expect(
      databaseUrlUnpooled({
        POSTGRES_URL_NON_POOLING: "n",
        POSTGRES_URL: "p",
      } as never),
    ).toBe("n");
    expect(databaseUrlUnpooled({ POSTGRES_URL: "p" } as never)).toBe("p");
  });
});

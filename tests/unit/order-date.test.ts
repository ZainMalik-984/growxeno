import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * An order's date is `createdAt`: it is what the forms save, and what reports,
 * sorting and worker deadlines use. The `orderDate` column only holds the time
 * the row was inserted, so reading it shows a different date (2026-12-25).
 */
const queries = (readdirSync(join(process.cwd(), "src/lib"), { recursive: true }) as string[]).filter((file) => file.endsWith("queries.ts"));

describe("order date", () => {
  it("no query reads the orderDate column", () => {
    expect(queries.length).toBeGreaterThan(5);
    const reading = queries.filter((file) =>
      /orderDate:\s*(true|"asc"|"desc")|order\.orderDate|_m(in|ax)\??\.orderDate/.test(readFileSync(join(process.cwd(), "src/lib", file), "utf8")),
    );
    expect(reading).toEqual([]);
  });
});

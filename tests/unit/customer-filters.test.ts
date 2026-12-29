import { describe, expect, it } from "vitest";

import { customerFilterClauses } from "@/lib/customers/filters";

/** 2026-12-29, 02:00 in Pakistan (still the 28th in UTC). */
const NOW = new Date("2026-12-28T21:00:00Z");

describe("customerFilterClauses", () => {
  it("adds nothing when no filter is on", () => {
    expect(customerFilterClauses({}, { now: NOW })).toEqual([]);
  });

  it("keeps both order filters, one clause each", () => {
    const clauses = customerFilterClauses({ orders: "active", lastOrder: "quiet30" }, { now: NOW });
    expect(clauses).toHaveLength(2);
    expect(clauses[0]).toEqual({ orders: { some: { status: { in: expect.arrayContaining(["PENDING", "IN_REVISION"]) } } } });
    expect(clauses[1]).toEqual({ orders: { some: {}, none: { createdAt: { gte: new Date("2026-11-29T19:00:00Z") } } } });
  });

  it("counts Pakistan days, today included", () => {
    expect(customerFilterClauses({ added: "today" }, { now: NOW })).toEqual([{ createdAt: { gte: new Date("2026-12-28T19:00:00Z") } }]);
    expect(customerFilterClauses({ added: "7d" }, { now: NOW })).toEqual([{ createdAt: { gte: new Date("2026-12-22T19:00:00Z") } }]);
  });

  it("includes both ends of chosen dates, and ignores dates without that choice", () => {
    expect(customerFilterClauses({ added: "custom", from: "2026-12-01", to: "2026-12-01" }, { now: NOW })).toEqual([
      { createdAt: { gte: new Date("2026-11-30T19:00:00Z"), lt: new Date("2026-12-01T19:00:00Z") } },
    ]);
    expect(customerFilterClauses({ added: "custom" }, { now: NOW })).toEqual([]);
    expect(customerFilterClauses({ from: "2026-12-01" }, { now: NOW })).toEqual([]);
  });

  it("narrows repeat customers to the ids it is given", () => {
    expect(customerFilterClauses({ orders: "repeat" }, { now: NOW, repeatIds: ["a"] })).toEqual([{ id: { in: ["a"] } }]);
  });

  it("finds customers with no contact details", () => {
    expect(customerFilterClauses({ contact: "missing" }, { now: NOW })).toEqual([{ email: null, phone: null, whatsappNumber: null }]);
  });
});

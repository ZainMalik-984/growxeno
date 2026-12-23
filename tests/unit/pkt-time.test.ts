import { describe, expect, it } from "vitest";

import { nowPktInputValue, parseInstant, pktDateKey, pktInputToIso, toPktInputValue } from "@/lib/time/pkt";

describe("Pakistan time helpers", () => {
  it("reads a zone-less datetime-local value as PKT", () => {
    expect(pktInputToIso("2026-12-24T09:30")).toBe("2026-12-24T04:30:00.000Z");
    expect(pktInputToIso("2026-12-24T00:10")).toBe("2026-12-23T19:10:00.000Z");
  });

  it("keeps a value that already has a zone", () => {
    expect(parseInstant("2026-12-24T04:30:00.000Z")?.toISOString()).toBe("2026-12-24T04:30:00.000Z");
    expect(parseInstant("2026-12-24T09:30:00+05:00")?.toISOString()).toBe("2026-12-24T04:30:00.000Z");
  });

  it("rejects text that is not a date", () => {
    expect(parseInstant("nope")).toBeNull();
    expect(pktInputToIso("")).toBeNull();
  });

  it("round-trips an instant through the input value", () => {
    const iso = "2026-12-24T19:45:00.000Z";
    expect(toPktInputValue(iso)).toBe("2026-12-25T00:45");
    expect(pktInputToIso(toPktInputValue(iso))).toBe(iso);
  });

  it("the current PKT time is never in the future once converted back", () => {
    const now = new Date("2026-12-24T20:00:30.000Z");
    const input = nowPktInputValue(now);
    expect(input).toBe("2026-12-25T01:00");
    expect(Date.parse(pktInputToIso(input)!)).toBeLessThanOrEqual(now.getTime());
  });

  it("names the Pakistan calendar day", () => {
    expect(pktDateKey("2026-12-24T20:00:00.000Z")).toBe("2026-12-25");
    expect(pktDateKey("2026-12-24T18:59:00.000Z")).toBe("2026-12-24");
  });

  it("empty values give an empty input", () => {
    expect(toPktInputValue(null)).toBe("");
    expect(toPktInputValue("garbage")).toBe("");
  });
});

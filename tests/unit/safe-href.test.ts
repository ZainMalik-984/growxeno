import { describe, expect, it } from "vitest";

import { safeExternalHref } from "@/lib/orders/safe-href";

describe("safeExternalHref", () => {
  it.each(["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "vbscript:msgbox", "file:///etc/passwd", "not a url"])(
    "returns null for %s, so it can never become an href",
    (value) => {
      expect(safeExternalHref(value)).toBeNull();
    },
  );

  it("keeps http and https links", () => {
    expect(safeExternalHref("http://example.com/a")).toBe("http://example.com/a");
    expect(safeExternalHref("  https://example.com/a?b=1#c  ")).toBe("https://example.com/a?b=1#c");
  });
});

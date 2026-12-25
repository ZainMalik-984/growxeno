import { beforeEach, describe, expect, it, vi } from "vitest";

/** Setting another user's password, and revealing an email account credential (2026-12-25). */

vi.mock("server-only", () => ({}));

let target: Record<string, unknown>;
const updateUserById = vi.fn(async () => ({ error: null }));
const recordAudit = vi.fn<(tx: unknown, entry: Record<string, unknown>) => Promise<void>>(async () => {});
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(async () => target) },
    emailAccount: { findUnique: vi.fn(async () => ({ email: "box@example.com", passwordEncrypted: "secret" })) },
    $transaction: (fn: (t: object) => unknown) => fn({}),
  },
}));
vi.mock("@/lib/audit/record", () => ({ recordAudit }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ auth: { admin: { updateUserById } } }) }));
vi.mock("@/lib/crypto/secret-box", () => ({ decryptSecret: () => "plain", encryptSecret: (v: string) => v }));

const { setUserPassword } = await import("@/lib/access/service");
const { revealCredential } = await import("@/lib/email-accounts/service");

const actor = (...keys: string[]) => ({ user: { id: "u1", email: "a@b.c", fullName: "Manager" }, permissions: new Set(keys) }) as never;
const grant = (key: string) => ({ permission: { key } });
const user = (roleKeys: string[], direct: Array<{ key: string; effect: "ALLOW" | "DENY" }> = []) => ({
  fullName: "Sam",
  email: "sam@example.com",
  authUserId: "auth-1",
  invitePending: false,
  isActive: true,
  roles: [{ role: { name: "Role", permissions: roleKeys.map(grant) } }],
  directPermissions: direct.map((d) => ({ effect: d.effect, ...grant(d.key) })),
});

beforeEach(() => {
  updateUserById.mockClear();
  recordAudit.mockClear();
});

describe("setUserPassword", () => {
  it("allows a user whose permissions the actor holds", async () => {
    target = user(["orders.view"]);
    expect((await setUserPassword(actor("users.edit", "orders.view"), "u2", "a-long-password")).ok).toBe(true);
    expect(updateUserById).toHaveBeenCalled();
  });

  it("refuses a user with a permission the actor lacks, from a role or given directly", async () => {
    for (const next of [user(["orders.view", "finance.view"]), user(["orders.view"], [{ key: "finance.view", effect: "ALLOW" }])]) {
      target = next;
      const result = await setUserPassword(actor("users.edit", "orders.view"), "u2", "a-long-password");
      expect(result).toEqual({ ok: false, error: "You can't set the password for Sam: they have permissions you don't have yourself." });
    }
    target = { ...user(["finance.view"]), isActive: false };
    expect((await setUserPassword(actor("users.edit"), "u2", "a-long-password")).ok).toBe(false);
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it("ignores a permission that is denied to them", async () => {
    target = user(["orders.view", "finance.view"], [{ key: "finance.view", effect: "DENY" }]);
    expect((await setUserPassword(actor("users.edit", "orders.view"), "u2", "a-long-password")).ok).toBe(true);
  });
});

describe("revealCredential", () => {
  it("writes an audit row naming the field and the account", async () => {
    expect(await revealCredential(actor("email_accounts.view"), "e1", "passwordEncrypted" as never)).toEqual({ ok: true, data: { value: "plain" } });
    expect(recordAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ action: "email_account.credential_revealed", entityId: "e1", summary: "Manager revealed Password for email account box@example.com" }),
    );
  });
});

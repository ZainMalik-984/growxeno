import { beforeEach, describe, expect, it, vi } from "vitest";

/** No handing out permissions you don't hold, and auditing email credential reveals (2026-12-25). */

vi.mock("server-only", () => ({}));

let target: Record<string, unknown> | null;
let override: { effect: "ALLOW" | "DENY"; user: { fullName: string } };
const write = vi.fn(async () => ({}));
const invite = vi.fn(async () => ({ ok: true as const, authUserId: "auth-2" }));
const tx = {
  user: {
    findUnique: vi.fn(async () => ({ fullName: "Sam" })),
    findMany: vi.fn(async () => [{ directPermissions: [{ effect: "ALLOW" }], roles: [] }]),
    create: vi.fn(async () => ({ id: "u3" })),
  },
  permission: { findUnique: vi.fn(async () => ({ id: "p1" })) },
  userPermission: { findUnique: vi.fn(async () => override), upsert: write, delete: write },
  userRole: { createMany: write },
  role: { findUnique: vi.fn(async () => ({ name: "Helper" })) },
  rolePermission: { upsert: write, deleteMany: write },
};
const updateUserById = vi.fn(async () => ({ error: null }));
const recordAudit = vi.fn<(tx: unknown, entry: Record<string, unknown>) => Promise<void>>(async () => {});
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(async () => target) },
    role: {
      findMany: vi.fn(async () => [{ name: "Super Admin", permissions: [{ permission: { key: "finance.view" } }] }]),
    },
    emailAccount: { findUnique: vi.fn(async () => ({ email: "box@example.com", passwordEncrypted: "secret" })) },
    $transaction: (fn: (t: object) => unknown) => fn(tx),
  },
}));
vi.mock("@/lib/audit/record", () => ({ recordAudit }));
vi.mock("@/lib/supabase/admin", () => ({ createSupabaseAdminClient: () => ({ auth: { admin: { updateUserById } } }) }));
vi.mock("@/lib/crypto/secret-box", () => ({ decryptSecret: () => "plain", encryptSecret: (v: string) => v }));

vi.mock("@/lib/auth/invite", () => ({ inviteByEmail: invite }));

const { clearDirectPermission, createUser, setDirectPermission, setRolePermission, setUserPassword } = await import("@/lib/access/service");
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
  write.mockClear();
  invite.mockClear();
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

describe("handing out permissions", () => {
  const manager = actor("users.edit", "users.create", "roles.edit", "orders.view");

  it("refuses to allow, unblock or add to a role a permission the actor lacks", async () => {
    override = { effect: "DENY", user: { fullName: "Sam" } };
    expect((await setDirectPermission(manager, "u2", "finance.view", "ALLOW")).ok).toBe(false);
    expect((await clearDirectPermission(manager, "u2", "finance.view")).ok).toBe(false);
    expect((await setRolePermission(manager, "r1", "finance.view", true)).ok).toBe(false);
    expect(write).not.toHaveBeenCalled();
  });

  it("allows handing out a permission the actor holds, and taking any away", async () => {
    override = { effect: "ALLOW", user: { fullName: "Sam" } };
    expect((await setDirectPermission(manager, "u2", "orders.view", "ALLOW")).ok).toBe(true);
    expect((await setDirectPermission(manager, "u2", "finance.view", "DENY")).ok).toBe(true);
    expect((await clearDirectPermission(manager, "u2", "finance.view")).ok).toBe(true);
    expect((await setRolePermission(manager, "r1", "finance.view", false)).ok).toBe(true);
  });

  it("refuses to invite someone into a role stronger than the actor, before emailing them", async () => {
    target = null;
    const result = await createUser(manager, { email: "new@example.com", fullName: "New", roleIds: ["r1"] });
    expect(result).toEqual({ ok: false, error: "You can't give the Super Admin role: it includes permissions you don't have yourself." });
    expect(invite).not.toHaveBeenCalled();
    expect((await createUser(actor("users.create", "finance.view"), { email: "new@example.com", fullName: "New", roleIds: ["r1"] })).ok).toBe(true);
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

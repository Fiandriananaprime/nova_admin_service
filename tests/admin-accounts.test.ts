import { describe, expect, it, vi } from "vitest";
import { AdminAccountsService } from "../src/service/admin-accounts.service.js";
import type { AdminAccountsClient } from "../src/client/admin-accounts.client.js";

describe("admin account role checks", () => {
  it("rejects administrator invitations from regular admins", async () => {
    const client = { create: vi.fn() };
    const service = new AdminAccountsService(client as unknown as AdminAccountsClient);

    expect(() =>
      service.create(
        {
          firstName: "Alex",
          lastName: "Doe",
          email: "alex@example.com",
          adminRole: "admin",
        },
        { id: "admin-id", role: "admin" },
      ),
    ).toThrow("Only a super administrator can invite administrators");
    expect(client.create).not.toHaveBeenCalled();
  });

  it("allows an admin to invite moderators", async () => {
    const account = { id: "moderator-id", adminRole: "moderator" };
    const client = { create: vi.fn().mockResolvedValue(account) };
    const service = new AdminAccountsService(client as unknown as AdminAccountsClient);

    await expect(
      service.create(
        {
          firstName: "Alex",
          lastName: "Doe",
          email: "alex@example.com",
          adminRole: "moderator",
        },
        { id: "admin-id", role: "admin" },
      ),
    ).resolves.toBe(account);
    expect(client.create).toHaveBeenCalledOnce();
  });
});

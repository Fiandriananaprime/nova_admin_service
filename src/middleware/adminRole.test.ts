import { describe, expect, it } from "vitest";
import { isAdministratorRole } from "./adminRole.js";

describe("admin role guard", () => {
    it("allows admin roles only, case-insensitively", () => {
        expect(isAdministratorRole("admin")).toBe(true);
        expect(isAdministratorRole("SUPER_ADMIN")).toBe(true);
        expect(isAdministratorRole("moderator")).toBe(false);
        expect(isAdministratorRole(undefined)).toBe(false);
    });
});

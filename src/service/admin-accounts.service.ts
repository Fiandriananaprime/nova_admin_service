import { AppError } from "../errorHandler/AppError.js";
import type { AdminAccountsClient } from "../client/admin-accounts.client.js";
import type {
  AdminAccountQuery,
  AdminAccountStatus,
  CreateAdminAccountRequest,
} from "../types/admin-account.js";

type AdminActor = { id: string; role: "admin" | "super_admin" };

export class AdminAccountsService {
  constructor(private readonly client: AdminAccountsClient) {}

  list(query: AdminAccountQuery) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new AppError("VALIDATION_ERROR", 400, "page must be positive and limit must be between 1 and 100");
    }
    return this.client.list({ ...query, page, limit });
  }

  get(id: string) {
    return this.client.get(id);
  }

  create(data: CreateAdminAccountRequest, actor: AdminActor) {
    if (data.adminRole === "admin" && actor.role !== "super_admin") {
      throw new AppError("ADMIN_ROLE_REQUIRED", 403, "Only a super administrator can invite administrators");
    }
    return this.client.create(data, actor);
  }

  updateStatus(id: string, status: AdminAccountStatus, actor: AdminActor) {
    if (id === actor.id && status === "suspended") {
      throw new AppError("ADMIN_SELF_SUSPENSION", 409, "You cannot suspend your own account");
    }
    return this.client.updateStatus(id, status, actor);
  }
}

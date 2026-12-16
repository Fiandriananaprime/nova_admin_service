import { AppError } from "../errorHandler/AppError.js";
import type {
  AdminAccountQuery,
  AdminAccountStatus,
  CreateAdminAccountRequest,
} from "../types/admin-account.js";

type AdminActor = { id: string; role: "admin" | "super_admin" };

export class AdminAccountsClient {
  constructor(
    private readonly authServiceUrl = process.env["AUTH_SERVICE_URL"],
    private readonly internalToken = process.env["INTERNAL_SERVICE_TOKEN"],
  ) {}

  list(query: AdminAccountQuery) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) params.set(key, String(value));
    }
    return this.request(`/admin-accounts?${params.toString()}`);
  }

  get(id: string) {
    return this.request(`/admin-accounts/${encodeURIComponent(id)}`);
  }

  create(data: CreateAdminAccountRequest, actor: AdminActor) {
    return this.request("/admin-accounts", {
      method: "POST",
      actor,
      body: data,
    });
  }

  updateStatus(id: string, status: AdminAccountStatus, actor: AdminActor) {
    return this.request(`/admin-accounts/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      actor,
      body: { status },
    });
  }

  private async request<T = unknown>(
    path: string,
    options: {
      method?: "GET" | "POST" | "PATCH";
      actor?: AdminActor;
      body?: unknown;
    } = {},
  ): Promise<T> {
    if (!this.authServiceUrl || !this.internalToken) {
      throw new AppError("AUTH_SERVICE_NOT_CONFIGURED", 503, "Admin account service configuration is incomplete");
    }

    let response: Response;
    try {
      response = await fetch(
        `${this.authServiceUrl.replace(/\/$/, "")}/internal${path}`,
        {
          method: options.method ?? "GET",
          headers: {
            "Content-Type": "application/json",
            "x-internal-service-token": this.internalToken,
            ...(options.actor ? {
              "x-admin-actor-id": options.actor.id,
              "x-admin-actor-role": options.actor.role,
            } : {}),
          },
          ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
          signal: AbortSignal.timeout(5000),
        },
      );
    } catch {
      throw new AppError("AUTH_SERVICE_UNAVAILABLE", 503, "Auth service is unavailable for admin account management");
    }

    if (!response.ok) {
      const status = response.status < 500 ? response.status : 503;
      throw new AppError("AUTH_ADMIN_ACCOUNT_REQUEST_FAILED", status, "Auth service rejected the admin account request");
    }
    if (response.status === 204) return undefined as T;
    return await response.json() as T;
  }
}

import type { FastifyReply, FastifyRequest } from "fastify";
import { AppError } from "../errorHandler/AppError.js";
import type { AdminAccountsService } from "../service/admin-accounts.service.js";
import type {
  AdminAccountQuery,
  AdminAccountStatus,
  CreateAdminAccountRequest,
} from "../types/admin-account.js";

export class AdminAccountsController {
  constructor(private readonly service: AdminAccountsService) {}

  list(request: FastifyRequest<{
    Querystring: Omit<AdminAccountQuery, "page" | "limit"> & { page?: string; limit?: string };
  }>) {
    const { page, limit, ...filters } = request.query;
    return this.service.list({
      ...filters,
      ...(page === undefined ? {} : { page: Number(page) }),
      ...(limit === undefined ? {} : { limit: Number(limit) }),
    });
  }

  get(request: FastifyRequest<{ Params: { id: string } }>) {
    return this.service.get(request.params.id);
  }

  create(
    request: FastifyRequest<{ Body: CreateAdminAccountRequest }>,
    reply: FastifyReply,
  ) {
    return this.service.create(request.body, this.actor(request)).then((account) =>
      reply.code(201).send(account),
    );
  }

  updateStatus(request: FastifyRequest<{
    Params: { id: string };
    Body: { status: AdminAccountStatus };
  }>) {
    return this.service.updateStatus(
      request.params.id,
      request.body.status,
      this.actor(request),
    );
  }

  private actor(request: FastifyRequest): { id: string; role: "admin" | "super_admin" } {
    const id = request.headers["x-user-id"];
    const role = request.headers["x-user-role"];
    if (typeof id !== "string" || !id || (role !== "admin" && role !== "super_admin")) {
      throw new AppError("ADMIN_ACTOR_REQUIRED", 401, "Administrator identity is required");
    }
    return { id, role };
  }
}

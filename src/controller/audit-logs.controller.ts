import type { FastifyReply, FastifyRequest } from "fastify";
import type { AuditLogEntry, AuditLogFilters, AuditLogService } from "../service/audit-log.service.js";

type AuditLogQuery = AuditLogFilters & {
  page?: string;
  limit?: string;
};

export class AuditLogsController {
  constructor(private readonly service: AuditLogService) {}

  async list(request: FastifyRequest<{ Querystring: AuditLogQuery }>) {
    const page = this.positive(request.query.page, 1);
    const limit = Math.min(100, this.positive(request.query.limit, 20));
    const { page: _page, limit: _limit, ...filters } = request.query;
    return this.service.list(filters, page, limit);
  }

  async get(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const log = await this.service.get(request.params.id);
    if (!log) return reply.code(404).send({ error: "Audit log not found" });
    return log;
  }

  ingest(request: FastifyRequest<{ Body: AuditLogEntry }>, reply: FastifyReply) {
    return this.service.record(request.body).then(() => reply.code(204).send());
  }

  private positive(value: string | undefined, fallback: number): number {
    const parsed = value == null ? fallback : Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
  }
}

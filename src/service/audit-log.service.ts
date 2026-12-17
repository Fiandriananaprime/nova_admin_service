import type { Prisma } from "../generated/prisma/index.js";
import type { AuditLogRepository } from "../repository/audit-log.repository.js";

export type AuditLogFilters = {
  adminId?: string;
  action?: string;
  resource?: string;
  resourceId?: string;
  dateFrom?: string;
  dateTo?: string;
};

export type AuditLogEntry = {
  adminId: string;
  adminName: string;
  action: string;
  resource: string;
  resourceId?: string;
  ipAddress: string;
  metadata: Prisma.InputJsonValue;
};

export class AuditLogService {
  constructor(private readonly repository: AuditLogRepository) {}

  record(entry: AuditLogEntry) {
    return this.repository.create(entry);
  }

  async list(filters: AuditLogFilters, page: number, limit: number) {
    const where: Prisma.AuditLogWhereInput = {
      ...(filters.adminId ? { adminId: filters.adminId } : {}),
      ...(filters.action ? { action: filters.action } : {}),
      ...(filters.resource ? { resource: filters.resource } : {}),
      ...(filters.resourceId ? { resourceId: filters.resourceId } : {}),
      ...(filters.dateFrom || filters.dateTo
        ? {
            createdAt: {
              ...(filters.dateFrom ? { gte: new Date(filters.dateFrom) } : {}),
              ...(filters.dateTo ? { lte: new Date(filters.dateTo) } : {}),
            },
          }
        : {}),
    };
    return this.repository.findMany(where, page, limit);
  }

  get(id: string) {
    return this.repository.findById(id);
  }
}

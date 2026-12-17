import { prisma } from "../database/prisma.js";
import type { Prisma } from "../generated/prisma/index.js";

export class AuditLogRepository {
  async create(data: Prisma.AuditLogUncheckedCreateInput) {
    return prisma.auditLog.create({ data });
  }

  async findMany(where: Prisma.AuditLogWhereInput, page: number, limit: number) {
    const [data, total] = await prisma.$transaction([
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.auditLog.count({ where }),
    ]);

    return {
      data,
      meta: {
        page,
        limit,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async findById(id: string) {
    return prisma.auditLog.findUnique({ where: { id } });
  }
}

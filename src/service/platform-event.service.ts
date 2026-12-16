import { prisma } from "../database/prisma.js";
import type { Prisma } from "../generated/prisma/index.js";

export type PlatformEventFilter = {
  search?: string;
  actorType?: string;
  eventType?: string;
  resourceType?: string;
  resourceId?: string;
  actorId?: string;
  dateFrom?: string;
  dateTo?: string;
};

export class PlatformEventService {
  async list(filters: PlatformEventFilter, page: number, limit: number) {
    const where: Record<string, unknown> = {};
    if (filters["actorType"]) where["actorType"] = filters["actorType"];
    if (filters["eventType"]) where["eventType"] = filters["eventType"];
    if (filters["resourceType"]) where["resourceType"] = filters["resourceType"];
    if (filters["resourceId"]) where["resourceId"] = filters["resourceId"];
    if (filters["actorId"]) where["actorId"] = filters["actorId"];
    if (filters.search) {
      where["OR"] = [
        { actorName: { contains: filters.search, mode: "insensitive" } },
        { eventType: { contains: filters.search, mode: "insensitive" } },
        { resourceType: { contains: filters.search, mode: "insensitive" } },
        { resourceId: { contains: filters.search, mode: "insensitive" } },
      ];
    }
    if (filters.dateFrom || filters.dateTo) {
      where["createdAt"] = {
        ...(filters.dateFrom ? { gte: new Date(filters.dateFrom) } : {}),
        ...(filters.dateTo ? { lte: new Date(filters.dateTo) } : {}),
      };
    }

    const [items, total] = await prisma.$transaction([
      prisma.platformEvent.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.platformEvent.count({ where }),
    ]);
    return {
      data: items,
      meta: {
        page,
        limit,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async get(id: string) {
    return prisma.platformEvent.findUnique({ where: { id } });
  }

  async ingest(body: Record<string, unknown>) {
    const actorType = this.requiredText(body["actorType"], "actorType", 32);
    const eventType = this.requiredText(body["eventType"], "eventType", 160);
    const resourceType = body["resourceType"] == null
      ? null
      : this.requiredText(body["resourceType"], "resourceType", 80);
    const resourceId = body["resourceId"] == null
      ? null
      : this.requiredText(body["resourceId"], "resourceId", 120);
    const actorId = body["actorId"] == null ? null : this.requiredText(body["actorId"], "actorId", 36);
    const actorName = body["actorName"] == null
      ? null
      : this.requiredText(body["actorName"], "actorName", 200);
    if (!body["metadata"] || typeof body["metadata"] !== "object" || Array.isArray(body["metadata"])) {
      throw new Error("metadata must be a JSON object");
    }
    const metadata = this.sanitizeMetadata(body["metadata"] as Record<string, unknown>);
    if (Buffer.byteLength(JSON.stringify(metadata), "utf8") > 16_384) {
      throw new Error("metadata must not exceed 16 KiB");
    }
    return prisma.platformEvent.create({
      data: {
        actorType,
        eventType,
        resourceType,
        resourceId,
        actorId,
        actorName,
        metadata: metadata as Prisma.JsonObject,
        ipAddress: body["ipAddress"] == null
          ? null
          : this.requiredText(body["ipAddress"], "ipAddress", 45),
      },
    });
  }

  private requiredText(value: unknown, name: string, maxLength: number): string {
    if (typeof value !== "string" || value.trim().length === 0 || value.length > maxLength) {
      throw new Error(`${name} is required and must contain at most ${maxLength} characters`);
    }
    return value.trim();
  }

  private sanitizeMetadata(
    metadata: Record<string, unknown>,
    depth = 0,
  ): Record<string, Prisma.InputJsonValue> {
    if (depth > 5) throw new Error("metadata nesting must not exceed five levels");
    const sanitized: Record<string, Prisma.InputJsonValue> = {};
    for (const [key, value] of Object.entries(metadata)) {
      if (/password|passwd|secret|token|credential|authorization|cookie|csrf|verification|recovery|card|cvv|cvc|private.?key/i.test(key)) {
        continue;
      }
      if (typeof value === "string") {
        sanitized[key] = value.slice(0, 2000);
      } else if (value === null) {
        continue;
      } else if (typeof value === "number" || typeof value === "boolean") {
        sanitized[key] = value;
      } else if (Array.isArray(value)) {
        if (value.length > 100) throw new Error(`metadata array "${key}" must contain at most 100 items`);
        sanitized[key] = value.map((item) => {
          if (item === null || typeof item === "string" || typeof item === "number" || typeof item === "boolean") {
            return typeof item === "string" ? item.slice(0, 2000) : item;
          }
          if (Array.isArray(item)) throw new Error("metadata arrays cannot be nested");
          if (typeof item === "object") return this.sanitizeMetadata(item as Record<string, unknown>, depth + 1);
          throw new Error("metadata contains an unsupported value");
        });
      } else if (typeof value === "object") {
        sanitized[key] = this.sanitizeMetadata(value as Record<string, unknown>, depth + 1);
      } else {
        throw new Error("metadata contains an unsupported value");
      }
    }
    return sanitized;
  }
}

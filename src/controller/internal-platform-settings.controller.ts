import type { FastifyReply, FastifyRequest } from "fastify";
import type { PlatformSettingsService } from "../service/platform-settings.service.js";

export class InternalPlatformSettingsController {
  constructor(private readonly service: PlatformSettingsService) {}

  async commission(_request: FastifyRequest, reply: FastifyReply) {
    const settings = await this.service.get();
    if (settings?.commissionRate == null) {
      return reply.code(503).send({ error: "Marketplace commission rate is not configured" });
    }

    return { commissionRate: Number(settings.commissionRate) };
  }
}

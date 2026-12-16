import type { FastifyReply, FastifyRequest } from "fastify";
import type { PlatformSettingsService } from "../service/platform-settings.service.js";
import type { PlatformSettingsPatch } from "../types/platform-settings.js";

export class PlatformSettingsController {
  constructor(private readonly service: PlatformSettingsService) {}

  async get(_request: FastifyRequest, reply: FastifyReply) {
    const settings = await this.service.get();
    if (!settings) return reply.code(404).send({ error: "Platform settings have not been configured" });
    return settings;
  }

  async update(request: FastifyRequest<{ Body: PlatformSettingsPatch }>, reply: FastifyReply) {
    return reply.code(200).send(await this.service.update(request.body));
  }
}

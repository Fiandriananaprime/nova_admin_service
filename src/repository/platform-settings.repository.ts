import { prisma } from "../database/prisma.js";
import type { PlatformSettingsPatch } from "../types/platform-settings.js";

export class PlatformSettingsRepository {
  async get() {
    return prisma.platformSettings.findUnique({ where: { id: true } });
  }

  async update(data: PlatformSettingsPatch) {
    return prisma.platformSettings.upsert({
      where: { id: true },
      create: { id: true, ...data },
      update: data,
    });
  }
}

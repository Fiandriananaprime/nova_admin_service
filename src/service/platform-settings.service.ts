import type { PlatformSettingsRepository } from "../repository/platform-settings.repository.js";
import type { PlatformSettingsPatch } from "../types/platform-settings.js";

export class PlatformSettingsService {
  constructor(private readonly repository: PlatformSettingsRepository) {}

  get() {
    return this.repository.get();
  }

  update(data: PlatformSettingsPatch) {
    return this.repository.update(data);
  }
}

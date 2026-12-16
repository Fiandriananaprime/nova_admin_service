export type PlatformSettingsPatch = {
  platformName?: string;
  commissionRate?: number;
  defaultDeliveryFee?: number;
  maintenanceMode?: boolean;
  allowNewRegistrations?: boolean;
  allowNewSellerApplications?: boolean;
  requireProductModeration?: boolean;
  requireSellerApproval?: boolean;
  defaultLanguage?: string;
  timezone?: string;
};

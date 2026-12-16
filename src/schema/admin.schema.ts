export const auditLogIdSchema = {
  params: {
    type: "object",
    required: ["id"],
    properties: {
      id: { type: "string", format: "uuid" },
    },
  },
} as const;

export const platformSettingsSchema = {
  body: {
    type: "object",
    minProperties: 1,
    additionalProperties: false,
    properties: {
      platformName: { type: "string", minLength: 1, maxLength: 120 },
      commissionRate: { type: "number", minimum: 0, maximum: 100 },
      defaultDeliveryFee: { type: "number", minimum: 0 },
      maintenanceMode: { type: "boolean" },
      allowNewRegistrations: { type: "boolean" },
      allowNewSellerApplications: { type: "boolean" },
      requireProductModeration: { type: "boolean" },
      requireSellerApproval: { type: "boolean" },
      defaultLanguage: { type: "string", minLength: 2, maxLength: 12 },
      timezone: { type: "string", minLength: 1, maxLength: 100 },
    },
  },
} as const;

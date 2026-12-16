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

export const adminAccountIdSchema = {
  params: {
    type: "object",
    required: ["id"],
    properties: { id: { type: "string", format: "uuid" } },
  },
} as const;

export const adminAccountListSchema = {
  querystring: {
    type: "object",
    properties: {
      search: { type: "string", maxLength: 100 },
      adminRole: { type: "string", enum: ["super_admin", "admin", "moderator", "delivery"] },
      status: { type: "string", enum: ["active", "suspended"] },
      page: { type: "string", pattern: "^[1-9][0-9]*$" },
      limit: { type: "string", pattern: "^[1-9][0-9]*$" },
    },
    additionalProperties: false,
  },
} as const;

export const createAdminAccountSchema = {
  body: {
    type: "object",
    required: ["firstName", "lastName", "email", "adminRole"],
    properties: {
      firstName: { type: "string", minLength: 1, maxLength: 100 },
      lastName: { type: "string", minLength: 1, maxLength: 100 },
      email: { type: "string", format: "email", maxLength: 255 },
      adminRole: { type: "string", enum: ["admin", "moderator", "delivery"] },
    },
    additionalProperties: false,
  },
} as const;

export const adminAccountStatusSchema = {
  ...adminAccountIdSchema,
  body: {
    type: "object",
    required: ["status"],
    properties: { status: { type: "string", enum: ["active", "suspended"] } },
    additionalProperties: false,
  },
} as const;

export const auditLogIngestSchema = {
  body: {
    type: "object",
    required: ["adminId", "adminName", "action", "resource", "ipAddress", "metadata"],
    properties: {
      adminId: { type: "string", format: "uuid" },
      adminName: { type: "string", minLength: 1, maxLength: 200 },
      action: { type: "string", minLength: 1, maxLength: 200 },
      resource: { type: "string", minLength: 1, maxLength: 100 },
      resourceId: { type: "string", maxLength: 100 },
      ipAddress: { type: "string", minLength: 1, maxLength: 64 },
      metadata: {
        type: "object",
        required: ["actorRole", "method", "path", "statusCode"],
        properties: {
          actorRole: { type: "string", enum: ["admin", "super_admin", "moderator"] },
          method: { type: "string", enum: ["POST", "PUT", "PATCH", "DELETE"] },
          path: { type: "string", minLength: 1, maxLength: 512 },
          statusCode: { type: "integer", minimum: 100, maximum: 599 },
        },
        additionalProperties: false,
      },
    },
    additionalProperties: false,
  },
} as const;

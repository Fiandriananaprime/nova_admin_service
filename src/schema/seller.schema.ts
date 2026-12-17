export const createSellerApplicationSchema = {
  body: {
    type: "object",
    required: ["store"],
    additionalProperties: false,
    properties: {
      status: {
        type: "string",
        enum: ["not_submitted", "pending", "approved", "rejected"],
      },
      comments: {
        type: "string",
      },

      store: {
        type: "object",
        required: ["location", "businessType"],
        additionalProperties: false,
        properties: {
          location: {
            type: "string",
          },
          storeName: {
            type: "string"
          },
          name: {
            type: "string",
          },
          businessType: {
            type: "string",
            enum: ["individual", "company"],
          },

          taxId: {
            type: "string",
          },

          registrationNumber: {
            type: "string",
          },
          documents: {
            type: "array",
            minItems: 1,
            maxItems: 10,
            items: {
              type: "object",
              required: ["type", "fileUrl"],
              additionalProperties: false,
              properties: {
                type: {
                  type: "string",
                  enum: [
                    "identity",
                    "business_registration",
                    "tax_document",
                    "bank_account",
                  ],
                },

                fileUrl: {
                  type: "string",
                  minLength: 1,
                  maxLength: 1024,
                },
              },
            },
          },
        },
      },
      documents: {
        type: "array",
        minItems: 1,
        maxItems: 10,
        items: {
          type: "object",
          required: ["type", "fileUrl"],
          additionalProperties: false,
          properties: {
            type: {
              type: "string",
              enum: ["identity", "business_registration", "tax_document", "bank_account"],
            },
            fileUrl: {
              type: "string",
              minLength: 1,
              maxLength: 1024,
            },
          },
        },
      },
    },
    anyOf: [
      { required: ["documents"] },
      { properties: { store: { required: ["documents"] } } },
    ],
  },
} as const;

export const applicationDecisionSchema = {
  body: {
    type: "object",
    properties: {
      reason: { type: "string", maxLength: 2000 },
    },
    additionalProperties: false,
  },
} as const;

export const applicationRejectionSchema = {
  body: {
    type: "object",
    required: ["reason"],
    properties: {
      reason: { type: "string", minLength: 1, maxLength: 2000 },
    },
    additionalProperties: false,
  },
} as const;

export const applicationReviewSchema = {
  body: {
    type: "object",
    required: ["status"],
    properties: {
      status: { type: "string", enum: ["approved", "rejected"] },
      reason: { type: "string", maxLength: 2000 },
    },
    additionalProperties: false,
  },
} as const;

export const documentDecisionSchema = {
  body: {
    type: "object",
    required: ["status"],
    properties: {
      status: { type: "string", enum: ["approved", "rejected"] },
      reason: { type: "string", maxLength: 2000 },
    },
    additionalProperties: false,
  },
} as const;
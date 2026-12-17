import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    platformEvent: {
      findMany: vi.fn(),
      count: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("../src/database/prisma.js", () => ({ prisma: prismaMock }));

import { SellerService } from "../src/service/seller.service.js";
import { AdminAccountsService } from "../src/service/admin-accounts.service.js";
import { AuditLogService } from "../src/service/audit-log.service.js";
import { PlatformSettingsService } from "../src/service/platform-settings.service.js";
import { PlatformEventService } from "../src/service/platform-event.service.js";
import {
  SellerApplicationConflict,
  SellerApplicationNotFound,
  UserAlreadyApplied,
} from "../src/errorHandler/ApplicationError.js";

const userId = "8d61f39f-0c1a-4a2d-b627-4170953a00b0";
const applicationId = "4385bc7f-f0d0-41a1-9c70-9bcb14398810";
const adminId = "11111111-1111-4111-8111-111111111111";
const uploadedAt = new Date("2026-12-01T11:00:00.000Z");
const createdAt = new Date("2026-12-01T10:00:00.000Z");

const application = (overrides: Record<string, unknown> = {}) => ({
  id: applicationId,
  applicantUserId: userId,
  status: "pending" as const,
  createdAt,
  verifiedAt: null as Date | null,
  comments: null as string | null,
  storeName: "Example" as string | null,
  location: "Antananarivo" as string | null,
  businessType: "individual" as "individual" | "company" | null,
  taxId: null as string | null,
  registrationNumber: null as string | null,
  documents: [
    {
      id: "doc-1",
      type: "identity",
      status: "approved",
      uploadedAt,
      rejectionReason: null,
      fileUrl: `seller-kyc/${userId}/id.pdf`,
    },
  ],
  approvedAt: null as Date | null,
  approvedByAdminId: null as string | null,
  rejectionReason: null as string | null,
  ...overrides,
});

const sellerMocks = () => {
  const repository = {
    findMany: vi.fn(),
    count: vi.fn(),
    countByStatus: vi.fn(),
    findByUserId: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    replaceApplication: vi.fn(),
    updateDocumentReview: vi.fn(),
    recordApplicationReview: vi.fn(),
  };
  const storage = {
    verifyOwnedDocument: vi.fn(async () => undefined),
    createAdminReadUrl: vi.fn(async () => "https://signed.example.test/doc"),
  };
  const lifecycle = {
    activateSeller: vi.fn(),
    provisionStore: vi.fn(async () => ({ id: "store-1", name: "Example", slug: "example" })),
  };
  const service = new SellerService(repository as any, storage as any, lifecycle as any);
  return { service, repository, storage, lifecycle };
};

const validDocuments = [{ type: "identity" as const, fileUrl: `seller-kyc/${userId}/id.pdf` }];
const validApplication = {
  userId,
  comments: "Please review",
  store: {
    location: "Antananarivo",
    businessType: "individual" as const,
    name: "Example",
    documents: validDocuments,
  },
};

describe("SellerService applications", () => {
  it("paginates applications with status filters and status counts", async () => {
    const { service, repository } = sellerMocks();
    repository.findMany.mockResolvedValue([application()]);
    repository.count.mockResolvedValue(5);
    repository.countByStatus.mockResolvedValue({ all: 5, pending: 2, approved: 2, rejected: 1 });

    const result = await service.getApplication({ page: 2, limit: 2, status: "pending" });

    expect(repository.findMany).toHaveBeenCalledWith("pending", 2, 2);
    expect(repository.count).toHaveBeenCalledWith("pending");
    expect(result.meta).toEqual({ page: 2, limit: 2, total: 5, totalPages: 3 });
    expect(result.counts).toEqual({ all: 5, pending: 2, approved: 2, rejected: 1 });
  });

  it("handles missing and existing applications for the current user", async () => {
    const { service, repository } = sellerMocks();
    repository.findByUserId.mockResolvedValueOnce(null).mockResolvedValueOnce(application());

    await expect(service.getMyApplication(userId)).resolves.toEqual({ status: "not_submitted", documents: [] });

    const result = await service.getMyApplication(userId);
    expect(result).toEqual({
      status: "pending",
      submittedAt: createdAt.toISOString(),
      verifiedAt: null,
      comments: null,
      store: {
        name: "Example",
        location: "Antananarivo",
        businessType: "individual",
        taxId: undefined,
        registrationNumber: undefined,
      },
      documents: [
        {
          id: "doc-1",
          type: "identity",
          status: "approved",
          fileUrl: null,
          uploadedAt: uploadedAt.toISOString(),
          rejectionReason: null,
        },
      ],
      approvedAt: null,
      approvedByAdminId: null,
      rejectionReason: null,
    });
  });

  it("rejects a submission without verification documents before touching storage", async () => {
    const { service, repository, storage } = sellerMocks();
    await expect(
      service.submitApplication({ userId, store: { location: "Antananarivo", businessType: "individual" } }),
    ).rejects.toThrow("At least one verification document is required");
    expect(storage.verifyOwnedDocument).not.toHaveBeenCalled();
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("verifies document ownership and creates a first application with the fallback store name", async () => {
    const { service, repository, storage } = sellerMocks();
    repository.findByUserId.mockResolvedValue(null);
    repository.create.mockResolvedValue(application());

    const result = await service.submitApplication(validApplication);

    expect(storage.verifyOwnedDocument).toHaveBeenCalledWith(userId, `seller-kyc/${userId}/id.pdf`);
    expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({
      userId,
      store: expect.objectContaining({ storeName: "Example" }),
    }));
    expect(result.status).toBe("pending");
  });

  it("blocks an approved seller from changing the application", async () => {
    const { service, repository } = sellerMocks();
    repository.findByUserId.mockResolvedValue(application({ status: "approved" }));

    await expect(service.submitApplication(validApplication)).rejects.toMatchObject({
      code: "SELLER_APPLICATION_CONFLICT",
      statusCode: 409,
    });
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.replaceApplication).not.toHaveBeenCalled();
  });

  it("blocks a pending application without rejected documents", async () => {
    const { service, repository } = sellerMocks();
    repository.findByUserId.mockResolvedValue(application());

    await expect(service.submitApplication(validApplication)).rejects.toBeInstanceOf(UserAlreadyApplied);
    expect(repository.replaceApplication).not.toHaveBeenCalled();
  });

  it("replaces a pending application when a document was rejected", async () => {
    const { service, repository } = sellerMocks();
    repository.findByUserId.mockResolvedValue(application({
      documents: [{ ...application().documents[0], status: "rejected" }],
    }));
    repository.replaceApplication.mockResolvedValue(application());

    await service.submitApplication(validApplication);

    expect(repository.replaceApplication).toHaveBeenCalledWith(expect.objectContaining({
      userId,
      documents: validDocuments,
      store: expect.objectContaining({ storeName: "Example" }),
    }));
  });

  it("returns 404 for a missing application detail and signs stored documents", async () => {
    const { service, repository, storage } = sellerMocks();
    repository.findById.mockResolvedValueOnce(null).mockResolvedValueOnce(application({
      documents: [
        { ...application().documents[0], fileUrl: `seller-kyc/${userId}/id.pdf` },
        { ...application().documents[0], id: "doc-2", fileUrl: null },
      ],
    }));

    await expect(service.getApplicationDetail(applicationId)).rejects.toBeInstanceOf(SellerApplicationNotFound);

    const detail = await service.getApplicationDetail(applicationId);
    expect(storage.createAdminReadUrl).toHaveBeenCalledWith(userId, `seller-kyc/${userId}/id.pdf`);
    expect(detail.documents[0].fileUrl).toBe("https://signed.example.test/doc");
    expect(detail.documents[1].fileUrl).toBeNull();
  });

  it("validates document rejection reasons and delegates reviews", async () => {
    const { service, repository } = sellerMocks();
    await expect(
      service.reviewDocument(applicationId, "doc-1", "rejected", "   "),
    ).rejects.toBeInstanceOf(SellerApplicationConflict);
    expect(repository.updateDocumentReview).not.toHaveBeenCalled();

    repository.updateDocumentReview.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "doc-1", status: "rejected" });
    await expect(service.reviewDocument(applicationId, "doc-1", "approved")).rejects.toBeInstanceOf(
      SellerApplicationNotFound,
    );
    expect(repository.updateDocumentReview).toHaveBeenNthCalledWith(
      1,
      applicationId,
      "doc-1",
      "approved",
      undefined,
    );

    await expect(
      service.reviewDocument(applicationId, "doc-1", "rejected", "  Blurry  "),
    ).resolves.toEqual({ id: "doc-1", status: "rejected" });
    expect(repository.updateDocumentReview).toHaveBeenLastCalledWith(
      applicationId,
      "doc-1",
      "rejected",
      "Blurry",
    );
  });
});

describe("SellerService decisions and activation", () => {
  it("rejects approval when no application exists or documents are not approved", async () => {
    const { service, repository, lifecycle } = sellerMocks();
    repository.findById.mockResolvedValueOnce(null).mockResolvedValueOnce(application({
      documents: [{ ...application().documents[0], status: "pending" }],
    })).mockResolvedValueOnce(application({ status: "rejected" }));

    await expect(service.approveApplication(applicationId, adminId)).rejects.toBeInstanceOf(
      SellerApplicationNotFound,
    );
    await expect(service.approveApplication(applicationId, adminId)).rejects.toThrow(
      "All verification documents must be approved first",
    );
    await expect(service.approveApplication(applicationId, adminId)).rejects.toThrow(
      "Only pending applications can be approved",
    );
    expect(repository.recordApplicationReview).not.toHaveBeenCalled();
    expect(lifecycle.activateSeller).not.toHaveBeenCalled();
  });

  it("approves, activates, and provisions a complete seller", async () => {
    const { service, repository, lifecycle } = sellerMocks();
    repository.findById.mockResolvedValue(application());
    repository.recordApplicationReview.mockResolvedValue(application({ status: "approved" }));
    lifecycle.activateSeller.mockResolvedValue({
      userId,
      firstName: "A",
      lastName: "Seller",
      email: "seller@example.test",
      phone: "+261340000000",
    });

    const result = await service.approveApplication(applicationId, adminId, "  Verified  ");

    expect(repository.recordApplicationReview).toHaveBeenCalledWith(
      applicationId,
      adminId,
      "approved",
      "Verified",
    );
    expect(lifecycle.activateSeller).toHaveBeenCalledWith(userId);
    expect(lifecycle.provisionStore).toHaveBeenCalledWith({
      userId,
      name: "Example",
      location: "Antananarivo",
      businessType: "individual",
      email: "seller@example.test",
      phone: "+261340000000",
    });
    expect(result.activation).toEqual({ role: "seller", storeProvisioning: "provisioned" });
  });

  it("falls back to the seller name when the store name is empty", async () => {
    const { service, repository, lifecycle } = sellerMocks();
    repository.findById.mockResolvedValue(application({ storeName: "" }));
    repository.recordApplicationReview.mockResolvedValue(application({ status: "approved", storeName: "" }));
    lifecycle.activateSeller.mockResolvedValue({
      userId,
      firstName: "A",
      lastName: "Seller",
      email: "seller@example.test",
      phone: "+261340000000",
    });

    await service.approveApplication(applicationId, adminId);

    expect(lifecycle.provisionStore).toHaveBeenCalledWith(
      expect.objectContaining({ name: "A Seller's Store" }),
    );
  });

  it("reports missing contact details or store details instead of provisioning", async () => {
    const { service, repository, lifecycle } = sellerMocks();
    repository.findById.mockImplementation(async () => application());
    repository.recordApplicationReview.mockResolvedValue(application({ status: "approved" }));
    lifecycle.activateSeller
      .mockResolvedValueOnce({
        userId,
        firstName: "A",
        lastName: "Seller",
        email: null,
        phone: "+261340000000",
      })
      .mockResolvedValueOnce({
        userId,
        firstName: "A",
        lastName: "Seller",
        email: "seller@example.test",
        phone: "+261340000000",
      });

    const missingContact = await service.approveApplication(applicationId, adminId);
    expect(missingContact.activation.storeProvisioning).toBe("contact_details_required");

    repository.findById.mockResolvedValue(application({ location: null, businessType: null }));
    repository.recordApplicationReview.mockResolvedValue(
      application({ status: "approved", location: null, businessType: null }),
    );
    const missingStoreDetails = await service.approveApplication(applicationId, adminId);
    expect(missingStoreDetails.activation.storeProvisioning).toBe("store_details_required");
    expect(lifecycle.provisionStore).not.toHaveBeenCalled();
  });

  it("is idempotent for an already approved application and handles a missing record", async () => {
    const { service, repository, lifecycle } = sellerMocks();
    repository.findById.mockResolvedValueOnce(application({ status: "approved" }))
      .mockResolvedValueOnce(application());
    repository.recordApplicationReview.mockResolvedValueOnce(null);
    lifecycle.activateSeller.mockResolvedValue({
      userId,
      firstName: "A",
      lastName: "Seller",
      email: "seller@example.test",
      phone: "+261340000000",
    });

    await expect(service.approveApplication(applicationId, adminId)).rejects.toBeInstanceOf(
      SellerApplicationNotFound,
    );
    expect(lifecycle.activateSeller).not.toHaveBeenCalled();
    expect(repository.recordApplicationReview).toHaveBeenCalledWith(applicationId, adminId, "approved", undefined);
  });

  it("requires and trims a rejection reason, then records the review", async () => {
    const { service, repository } = sellerMocks();
    await expect(service.rejectApplication(applicationId, adminId, "   ")).rejects.toBeInstanceOf(
      SellerApplicationConflict,
    );
    expect(repository.recordApplicationReview).not.toHaveBeenCalled();

    repository.recordApplicationReview.mockResolvedValueOnce(null).mockResolvedValueOnce(
      application({ status: "rejected", rejectionReason: "Incomplete" }),
    );
    await expect(service.rejectApplication(applicationId, adminId, "Incomplete")).rejects.toBeInstanceOf(
      SellerApplicationNotFound,
    );
    await expect(service.rejectApplication(applicationId, adminId, "  Incomplete  ")).resolves.toMatchObject({
      status: "rejected",
    });
    expect(repository.recordApplicationReview).toHaveBeenLastCalledWith(
      applicationId,
      adminId,
      "rejected",
      "Incomplete",
    );
  });
});

describe("AdminAccountsService", () => {
  const client = () => ({
    list: vi.fn(async (query) => query),
    get: vi.fn(async (id) => ({ id })),
    create: vi.fn(async (data) => ({ id: "new-admin", ...data })),
    updateStatus: vi.fn(async (id, status) => ({ id, status })),
  });

  it("validates and normalizes list pagination", () => {
    const mock = client();
    const service = new AdminAccountsService(mock as any);

    expect(() => service.list({ page: 0 })).toThrow("page must be positive and limit must be between 1 and 100");
    expect(() => service.list({ limit: 101 })).toThrow("page must be positive and limit must be between 1 and 100");
    expect(() => service.list({ page: 1.5 })).toThrow("page must be positive and limit must be between 1 and 100");
    expect(mock.list).not.toHaveBeenCalled();

    service.list({ search: "alex", status: "active" });
    expect(mock.list).toHaveBeenCalledWith({ search: "alex", status: "active", page: 1, limit: 20 });
  });

  it("delegates lookups and super admin invitations", async () => {
    const mock = client();
    const service = new AdminAccountsService(mock as any);
    const actor = { id: adminId, role: "super_admin" as const };

    await expect(service.get("admin-2")).resolves.toEqual({ id: "admin-2" });
    await expect(service.create({
      firstName: "Alex",
      lastName: "Doe",
      email: "alex@example.test",
      adminRole: "admin",
    }, actor)).resolves.toMatchObject({ adminRole: "admin" });
    expect(mock.create).toHaveBeenCalledWith(expect.objectContaining({ adminRole: "admin" }), actor);
  });

  it("prevents self suspension but allows other status changes", async () => {
    const mock = client();
    const service = new AdminAccountsService(mock as any);
    const actor = { id: adminId, role: "admin" as const };

    expect(() => service.updateStatus(adminId, "suspended", actor)).toThrow("You cannot suspend your own account");
    expect(mock.updateStatus).not.toHaveBeenCalled();

    await expect(service.updateStatus("other", "suspended", actor)).resolves.toEqual({
      id: "other",
      status: "suspended",
    });
    await expect(service.updateStatus(adminId, "active", actor)).resolves.toEqual({
      id: adminId,
      status: "active",
    });
  });
});

describe("AuditLogService and PlatformSettingsService", () => {
  it("records and filters audit logs including date bounds", async () => {
    const repository = {
      create: vi.fn(async (entry) => entry),
      findMany: vi.fn(async () => ({ data: [], meta: {} })),
      findById: vi.fn(async (id) => ({ id })),
    };
    const service = new AuditLogService(repository as any);
    const entry = {
      adminId,
      adminName: "Admin",
      action: "seller.approved",
      resource: "seller_application",
      ipAddress: "127.0.0.1",
      metadata: {},
    };

    await expect(service.record(entry)).resolves.toEqual(entry);
    expect(repository.create).toHaveBeenCalledWith(entry);

    await service.list({}, 1, 20);
    expect(repository.findMany).toHaveBeenLastCalledWith({}, 1, 20);

    await service.list({
      adminId,
      action: "seller.approved",
      resource: "seller_application",
      resourceId: applicationId,
      dateFrom: "2026-12-01T00:00:00.000Z",
      dateTo: "2026-12-02T00:00:00.000Z",
    }, 2, 10);
    expect(repository.findMany).toHaveBeenLastCalledWith(
      {
        adminId,
        action: "seller.approved",
        resource: "seller_application",
        resourceId: applicationId,
        createdAt: {
          gte: new Date("2026-12-01T00:00:00.000Z"),
          lte: new Date("2026-12-02T00:00:00.000Z"),
        },
      },
      2,
      10,
    );
    await expect(service.get("log-1")).resolves.toEqual({ id: "log-1" });
  });

  it("delegates platform settings reads and updates", async () => {
    const repository = {
      get: vi.fn(async () => ({ commissionRate: 10 })),
      update: vi.fn(async (data) => data),
    };
    const service = new PlatformSettingsService(repository as any);

    await expect(service.get()).resolves.toEqual({ commissionRate: 10 });
    await expect(service.update({ maintenanceMode: true })).resolves.toEqual({ maintenanceMode: true });
    expect(repository.update).toHaveBeenCalledWith({ maintenanceMode: true });
  });
});

describe("PlatformEventService", () => {
  const build = () => new PlatformEventService();

  beforeEach(() => {
    prismaMock.platformEvent.findMany.mockReset();
    prismaMock.platformEvent.count.mockReset();
    prismaMock.platformEvent.findUnique.mockReset();
    prismaMock.platformEvent.create.mockReset();
    prismaMock.$transaction.mockReset().mockImplementation(async (operations: Array<Promise<unknown>>) =>
      Promise.all(operations),
    );
  });

  it("lists events with all filters, search, date bounds, and pagination", async () => {
    const events = [{ id: "event-1" }];
    prismaMock.platformEvent.findMany.mockResolvedValue(events);
    prismaMock.platformEvent.count.mockResolvedValue(5);

    const result = await build().list({
      search: "seller",
      actorType: "admin",
      eventType: "seller.approved",
      resourceType: "seller_application",
      resourceId: applicationId,
      actorId: adminId,
      dateFrom: "2026-12-01T00:00:00.000Z",
      dateTo: "2026-12-02T00:00:00.000Z",
    }, 2, 2);

    const where = {
      actorType: "admin",
      eventType: "seller.approved",
      resourceType: "seller_application",
      resourceId: applicationId,
      actorId: adminId,
      OR: [
        { actorName: { contains: "seller", mode: "insensitive" } },
        { eventType: { contains: "seller", mode: "insensitive" } },
        { resourceType: { contains: "seller", mode: "insensitive" } },
        { resourceId: { contains: "seller", mode: "insensitive" } },
      ],
      createdAt: {
        gte: new Date("2026-12-01T00:00:00.000Z"),
        lte: new Date("2026-12-02T00:00:00.000Z"),
      },
    };
    expect(prismaMock.platformEvent.findMany).toHaveBeenCalledWith({
      where,
      orderBy: { createdAt: "desc" },
      skip: 2,
      take: 2,
    });
    expect(prismaMock.platformEvent.count).toHaveBeenCalledWith({ where });
    expect(result).toEqual({
      data: events,
      meta: { page: 2, limit: 2, total: 5, pages: 3 },
    });
  });

  it("returns zero pages for an empty event list and delegates by-id lookups", async () => {
    prismaMock.platformEvent.findMany.mockResolvedValue([]);
    prismaMock.platformEvent.count.mockResolvedValue(0);
    prismaMock.platformEvent.findUnique.mockResolvedValue({ id: "event-1" });

    const result = await build().list({}, 1, 20);
    expect(result.meta).toEqual({ page: 1, limit: 20, total: 0, pages: 0 });
    await expect(build().get("event-1")).resolves.toEqual({ id: "event-1" });
    expect(prismaMock.platformEvent.findUnique).toHaveBeenCalledWith({ where: { id: "event-1" } });
  });

  it("sanitizes metadata and normalizes event fields on ingest", async () => {
    prismaMock.platformEvent.create.mockResolvedValue({ id: "event-1" });
    const longSecret = "x".repeat(2500);

    await build().ingest({
      actorType: "  admin  ",
      eventType: "seller.approved",
      resourceType: "seller_application",
      resourceId: applicationId,
      actorId: adminId,
      actorName: "Admin",
      ipAddress: " 127.0.0.1 ",
      metadata: {
        status: "approved",
        password: "do-not-store",
        accessToken: "do-not-store",
        nested: { cardNumber: "4111111111111111", cvv: "123", safe: "ok" },
        note: longSecret,
        nullable: null,
        count: 2,
        enabled: true,
        items: ["a", null, 1, false],
      },
    });

    expect(prismaMock.platformEvent.create).toHaveBeenCalledWith({
      data: {
        actorType: "admin",
        eventType: "seller.approved",
        resourceType: "seller_application",
        resourceId: applicationId,
        actorId: adminId,
        actorName: "Admin",
        metadata: {
          status: "approved",
          nested: { safe: "ok" },
          note: "x".repeat(2000),
          count: 2,
          enabled: true,
          items: ["a", null, 1, false],
        },
        ipAddress: "127.0.0.1",
      },
    });
  });

  it("defaults optional event fields to null", async () => {
    prismaMock.platformEvent.create.mockResolvedValue({ id: "event-2" });
    await build().ingest({
      actorType: "system",
      eventType: "order.created",
      metadata: {},
    });

    expect(prismaMock.platformEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        resourceType: null,
        resourceId: null,
        actorId: null,
        actorName: null,
        ipAddress: null,
      }),
    });
  });

  it("rejects missing or oversized required text fields", async () => {
    const service = build();
    await expect(service.ingest({ eventType: "x", metadata: {} })).rejects.toThrow(
      "actorType is required and must contain at most 32 characters",
    );
    await expect(service.ingest({ actorType: "admin", eventType: "   ", metadata: {} })).rejects.toThrow(
      "eventType is required and must contain at most 160 characters",
    );
    await expect(service.ingest({
      actorType: "admin",
      eventType: "x".repeat(161),
      metadata: {},
    })).rejects.toThrow("eventType is required and must contain at most 160 characters");
    await expect(service.ingest({
      actorType: "admin",
      eventType: "order.created",
      metadata: [],
    })).rejects.toThrow("metadata must be a JSON object");
    await expect(service.ingest({
      actorType: "admin",
      eventType: "order.created",
      metadata: null,
    })).rejects.toThrow("metadata must be a JSON object");
    expect(prismaMock.platformEvent.create).not.toHaveBeenCalled();
  });

  it("enforces metadata sanitization limits", async () => {
    const service = build();
    await expect(service.ingest({
      actorType: "admin",
      eventType: "order.created",
      metadata: { tags: Array.from({ length: 101 }, () => "x") },
    })).rejects.toThrow('metadata array "tags" must contain at most 100 items');
    await expect(service.ingest({
      actorType: "admin",
      eventType: "order.created",
      metadata: { tags: [[1]] },
    })).rejects.toThrow("metadata arrays cannot be nested");
    await expect(service.ingest({
      actorType: "admin",
      eventType: "order.created",
      metadata: { bad: 1n },
    })).rejects.toThrow("metadata contains an unsupported value");
    await expect(service.ingest({
      actorType: "admin",
      eventType: "order.created",
      metadata: { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } },
    })).rejects.toThrow("metadata nesting must not exceed five levels");
    await expect(service.ingest({
      actorType: "admin",
      eventType: "order.created",
      metadata: { blob: Array.from({ length: 100 }, () => "x".repeat(2000)) },
    })).rejects.toThrow("metadata must not exceed 16 KiB");
    expect(prismaMock.platformEvent.create).not.toHaveBeenCalled();
  });
});

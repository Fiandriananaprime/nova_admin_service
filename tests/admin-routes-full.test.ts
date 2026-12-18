import Fastify from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    sellerApplication: {
      findMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findFirst: vi.fn(),
    },
    sellerApplicationDocument: {
      createMany: vi.fn(),
      deleteMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    sellerApplicationReview: { create: vi.fn() },
    auditLog: { create: vi.fn(), findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn() },
    platformSettings: { findUnique: vi.fn(), upsert: vi.fn() },
    platformEvent: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn(), create: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("../src/database/prisma.js", () => ({ prisma: prismaMock }));

import { routes } from "../src/route.js";
import { internalServiceAuth } from "../src/middleware/internalServiceAuth.js";

const TOKEN = "admin-test-internal-service-token-with-more-than-32-bytes";
const adminId = "11111111-1111-4111-8111-111111111111";
const userId = "8d61f39f-0c1a-4a2d-b627-4170953a00b0";
const applicationId = "4385bc7f-f0d0-41a1-9c70-9bcb14398810";
const eventId = "33333333-3333-4333-8333-333333333333";

const adminHeaders = (role = "admin", id = adminId) => ({
  "x-internal-service-token": TOKEN,
  "x-user-id": id,
  "x-user-role": role,
});
const internalHeaders = { "x-internal-service-token": TOKEN };

const applicationRecord = (overrides: Record<string, unknown> = {}) => ({
  id: applicationId,
  applicantUserId: userId,
  status: "pending",
  createdAt: new Date("2026-12-01T10:00:00.000Z"),
  verifiedAt: null,
  comments: null,
  storeName: "Example",
  location: "Antananarivo",
  businessType: "individual",
  taxId: null,
  registrationNumber: null,
  documents: [
    {
      id: "doc-1",
      type: "identity",
      status: "approved",
      uploadedAt: new Date("2026-12-01T11:00:00.000Z"),
      rejectionReason: null,
      fileUrl: `seller-kyc/${userId}/id.pdf`,
    },
  ],
  reviews: [],
  approvedAt: null,
  approvedByAdminId: null,
  rejectionReason: null,
  ...overrides,
});

async function buildApp() {
  const app = Fastify();
  app.addHook("onRequest", internalServiceAuth);
  routes(app);
  await app.ready();
  return app;
}

beforeEach(() => {
  process.env["INTERNAL_SERVICE_TOKEN"] = TOKEN;
  for (const model of Object.values(prismaMock)) {
    if (model === prismaMock.$transaction) continue;
    for (const fn of Object.values(model as Record<string, ReturnType<typeof vi.fn>>)) fn.mockReset();
  }
  prismaMock.$transaction.mockReset().mockImplementation(async (operation: unknown) => {
    if (typeof operation === "function") {
      return (operation as (client: typeof prismaMock) => unknown)(prismaMock);
    }
    return Promise.all(operation as Array<Promise<unknown>>);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Admin service route composition", () => {
  it("registers all documented admin, internal, event, audit, and settings endpoints", async () => {
    const app = await buildApp();
    const expected: Array<[string, string]> = [
      ["GET", "/api/admin/dashboard"],
      ["GET", "/api/admin/top-sellers"],
      ["GET", "/api/admin/reports/overview"],
      ["GET", "/api/admin/reports/orders"],
      ["GET", "/api/admin/audit-logs"],
      ["GET", "/api/admin/audit-logs/:id"],
      ["GET", "/api/admin/platform-settings"],
      ["PATCH", "/api/admin/platform-settings"],
      ["GET", "/api/admin/admins"],
      ["GET", "/api/admin/admins/:id"],
      ["POST", "/api/admin/admins"],
      ["PATCH", "/api/admin/admins/:id"],
      ["GET", "/api/admin/sellers/applications"],
      ["GET", "/api/admin/sellers/applications/:id"],
      ["PATCH", "/api/admin/sellers/applications/:id"],
      ["PATCH", "/api/admin/sellers/applications/:id/documents/:documentId"],
      ["POST", "/api/admin/sellers/applications/:id/approve"],
      ["POST", "/api/admin/sellers/applications/:id/reject"],
      ["GET", "/api/admin/events"],
      ["GET", "/api/admin/events/:id"],
      ["GET", "/api/admin/events/stream"],
      ["POST", "/internal/platform-events"],
      ["POST", "/internal/audit-logs"],
      ["GET", "/internal/platform-settings/commission"],
      ["GET", "/internal/seller-applications"],
      ["POST", "/internal/seller-applications"],
    ];
    for (const [method, url] of expected) {
      expect(app.hasRoute({ method: method as any, url }), `${method} ${url}`).toBe(true);
    }
    await app.close();
  });

  it("enforces gateway token and administrator role on admin routes", async () => {
    const app = await buildApp();

    const noToken = await app.inject({ method: "GET", url: "/api/admin/audit-logs" });
    expect(noToken.statusCode).toBe(401);

    const buyer = await app.inject({
      method: "GET",
      url: "/api/admin/audit-logs",
      headers: adminHeaders("buyer"),
    });
    expect(buyer.statusCode).toBe(403);

    const deferred = await app.inject({
      method: "GET",
      url: "/api/admin/dashboard",
      headers: adminHeaders(),
    });
    expect(deferred.statusCode).toBe(501);
    expect(deferred.json()).toEqual({
      error: { code: "NOT_IMPLEMENTED", message: "This feature is not implemented yet." },
    });

    const eventsNoToken = await app.inject({ method: "GET", url: "/api/admin/events" });
    expect(eventsNoToken.statusCode).toBe(401);
    const eventsBuyer = await app.inject({
      method: "GET",
      url: "/api/admin/events",
      headers: adminHeaders("buyer"),
    });
    expect(eventsBuyer.statusCode).toBe(403);
    const streamBuyer = await app.inject({
      method: "GET",
      url: "/api/admin/events/stream",
      headers: adminHeaders("buyer"),
    });
    expect(streamBuyer.statusCode).toBe(403);
    await app.close();
  });

  it("protects internal platform event, audit, and commission routes with the internal token", async () => {
    const app = await buildApp();

    for (const [method, url] of [
      ["POST", "/internal/platform-events"],
      ["POST", "/internal/audit-logs"],
      ["GET", "/internal/platform-settings/commission"],
    ] as const) {
      const response = await app.inject({ method, url });
      expect(response.statusCode, `${method} ${url}`).toBe(401);
    }
    await app.close();
  });
});

describe("Admin audit log and platform event routes", () => {
  it("lists and fetches audit logs with pagination sanitation and 404 handling", async () => {
    prismaMock.auditLog.findMany.mockResolvedValue([{ id: "log-1" }]);
    prismaMock.auditLog.count.mockResolvedValue(7);
    prismaMock.auditLog.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: eventId });
    const app = await buildApp();

    const list = await app.inject({
      method: "GET",
      url: "/api/admin/audit-logs?page=2&limit=5&action=seller.approved",
      headers: adminHeaders(),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual({
      data: [{ id: "log-1" }],
      meta: { page: 2, limit: 5, total: 7, pages: 2 },
    });
    expect(prismaMock.auditLog.findMany).toHaveBeenCalledWith({
      where: { action: "seller.approved" },
      orderBy: { createdAt: "desc" },
      skip: 5,
      take: 5,
    });

    const invalidId = await app.inject({
      method: "GET",
      url: "/api/admin/audit-logs/not-a-uuid",
      headers: adminHeaders(),
    });
    expect(invalidId.statusCode).toBe(400);

    const missing = await app.inject({
      method: "GET",
      url: `/api/admin/audit-logs/${eventId}`,
      headers: adminHeaders(),
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: "Audit log not found" });

    const found = await app.inject({
      method: "GET",
      url: `/api/admin/audit-logs/${eventId}`,
      headers: adminHeaders(),
    });
    expect(found.statusCode).toBe(200);
    expect(found.json()).toEqual({ id: eventId });
    await app.close();
  });

  it("ingests internal audit logs and rejects invalid payloads", async () => {
    prismaMock.auditLog.create.mockResolvedValue({ id: "log-1" });
    const app = await buildApp();
    const payload = {
      adminId,
      adminName: "Admin",
      action: "seller.approved",
      resource: "seller_application",
      resourceId: applicationId,
      ipAddress: "127.0.0.1",
      metadata: { actorRole: "admin", method: "POST", path: "/api/x", statusCode: 200 },
    };

    const invalid = await app.inject({
      method: "POST",
      url: "/internal/audit-logs",
      headers: internalHeaders,
      payload: { adminId },
    });
    expect(invalid.statusCode).toBe(400);

    const badMetadata = await app.inject({
      method: "POST",
      url: "/internal/audit-logs",
      headers: internalHeaders,
      payload: { ...payload, metadata: { actorRole: "buyer" } },
    });
    expect(badMetadata.statusCode).toBe(400);

    const ok = await app.inject({
      method: "POST",
      url: "/internal/audit-logs",
      headers: internalHeaders,
      payload,
    });
    expect(ok.statusCode).toBe(204);
    expect(prismaMock.auditLog.create).toHaveBeenCalledWith({ data: payload });
    await app.close();
  });

  it("lists, fetches, and ingests platform events with validation and 404 handling", async () => {
    prismaMock.platformEvent.findMany.mockResolvedValue([{ id: eventId }]);
    prismaMock.platformEvent.count.mockResolvedValue(3);
    prismaMock.platformEvent.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: eventId });
    prismaMock.platformEvent.create.mockResolvedValue({ id: eventId, eventType: "order.created" });
    const app = await buildApp();

    const list = await app.inject({
      method: "GET",
      url: "/api/admin/events?page=2&limit=2&eventType=order.created",
      headers: adminHeaders(),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual({
      data: [{ id: eventId }],
      meta: { page: 2, limit: 2, total: 3, pages: 2 },
    });

    const missing = await app.inject({
      method: "GET",
      url: `/api/admin/events/${eventId}`,
      headers: adminHeaders(),
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: "Platform event not found" });

    const found = await app.inject({
      method: "GET",
      url: `/api/admin/events/${eventId}`,
      headers: adminHeaders(),
    });
    expect(found.statusCode).toBe(200);
    expect(found.json()).toEqual({ id: eventId });

    const invalid = await app.inject({
      method: "POST",
      url: "/internal/platform-events",
      headers: internalHeaders,
      payload: { actorType: "admin", eventType: "order.created", metadata: "not-object" },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json()).toEqual({ error: "metadata must be a JSON object" });

    const created = await app.inject({
      method: "POST",
      url: "/internal/platform-events",
      headers: internalHeaders,
      payload: { actorType: "admin", eventType: "order.created", metadata: { orderId: "o-1" } },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({ id: eventId, eventType: "order.created" });
    expect(prismaMock.platformEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorType: "admin",
        eventType: "order.created",
        metadata: { orderId: "o-1" },
      }),
    });
    await app.close();
  });
});

describe("Admin platform settings routes", () => {
  it("reads and validates platform settings updates", async () => {
    prismaMock.platformSettings.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: true,
      commissionRate: 12.5,
    });
    prismaMock.platformSettings.upsert.mockResolvedValue({
      id: true,
      commissionRate: 15,
      maintenanceMode: true,
    });
    const app = await buildApp();

    const missing = await app.inject({
      method: "GET",
      url: "/api/admin/platform-settings",
      headers: adminHeaders(),
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: "Platform settings have not been configured" });

    const found = await app.inject({
      method: "GET",
      url: "/api/admin/platform-settings",
      headers: adminHeaders(),
    });
    expect(found.statusCode).toBe(200);
    expect(found.json()).toEqual({ id: true, commissionRate: 12.5 });

    const empty = await app.inject({
      method: "PATCH",
      url: "/api/admin/platform-settings",
      headers: adminHeaders(),
      payload: {},
    });
    expect(empty.statusCode).toBe(400);

    const invalidRate = await app.inject({
      method: "PATCH",
      url: "/api/admin/platform-settings",
      headers: adminHeaders(),
      payload: { commissionRate: 150 },
    });
    expect(invalidRate.statusCode).toBe(400);

    const updated = await app.inject({
      method: "PATCH",
      url: "/api/admin/platform-settings",
      headers: adminHeaders(),
      payload: { commissionRate: 15, maintenanceMode: true },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({ id: true, commissionRate: 15, maintenanceMode: true });
    expect(prismaMock.platformSettings.upsert).toHaveBeenCalledWith({
      where: { id: true },
      create: { id: true, commissionRate: 15, maintenanceMode: true },
      update: { commissionRate: 15, maintenanceMode: true },
    });
    await app.close();
  });

  it("exposes the internal commission endpoint only when configured", async () => {
    prismaMock.platformSettings.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ commissionRate: "12.5" });
    const app = await buildApp();

    const unconfigured = await app.inject({
      method: "GET",
      url: "/internal/platform-settings/commission",
      headers: internalHeaders,
    });
    expect(unconfigured.statusCode).toBe(503);
    expect(unconfigured.json()).toEqual({ error: "Marketplace commission rate is not configured" });

    const configured = await app.inject({
      method: "GET",
      url: "/internal/platform-settings/commission",
      headers: internalHeaders,
    });
    expect(configured.statusCode).toBe(200);
    expect(configured.json()).toEqual({ commissionRate: 12.5 });
    await app.close();
  });
});

describe("Admin seller application routes", () => {
  it("lists applications with status counts and returns 404 for missing detail", async () => {
    prismaMock.sellerApplication.findMany.mockResolvedValue([applicationRecord()]);
    prismaMock.sellerApplication.count.mockResolvedValue(1);
    prismaMock.sellerApplication.groupBy.mockResolvedValue([
      { status: "pending", _count: { _all: 1 } },
    ]);
    prismaMock.sellerApplication.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(applicationRecord({ documents: [] }));
    const app = await buildApp();

    const list = await app.inject({
      method: "GET",
      url: "/api/admin/sellers/applications?page=1&limit=10&status=pending",
      headers: adminHeaders(),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      counts: { all: 1, pending: 1, approved: 0, rejected: 0 },
    });
    expect(prismaMock.sellerApplication.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: "pending" },
      skip: 0,
      take: 10,
    }));

    const missing = await app.inject({
      method: "GET",
      url: `/api/admin/sellers/applications/${applicationId}`,
      headers: adminHeaders(),
    });
    expect(missing.statusCode).toBe(404);

    const found = await app.inject({
      method: "GET",
      url: `/api/admin/sellers/applications/${applicationId}`,
      headers: adminHeaders(),
    });
    expect(found.statusCode).toBe(200);
    expect(found.json()).toMatchObject({ id: applicationId, status: "pending", documents: [] });
    await app.close();
  });

  it("validates document reviews and application rejection payloads", async () => {
    prismaMock.sellerApplicationDocument.findFirst.mockResolvedValue({
      id: "doc-1",
      application: { status: "pending" },
    });
    prismaMock.sellerApplicationDocument.update.mockResolvedValue({ id: "doc-1", status: "approved" });
    const app = await buildApp();

    const missingReason = await app.inject({
      method: "PATCH",
      url: `/api/admin/sellers/applications/${applicationId}/documents/doc-1`,
      headers: adminHeaders(),
      payload: { status: "rejected" },
    });
    expect(missingReason.statusCode).toBe(409);

    const invalidStatus = await app.inject({
      method: "PATCH",
      url: `/api/admin/sellers/applications/${applicationId}/documents/doc-1`,
      headers: adminHeaders(),
      payload: { status: "maybe" },
    });
    expect(invalidStatus.statusCode).toBe(400);

    const approved = await app.inject({
      method: "PATCH",
      url: `/api/admin/sellers/applications/${applicationId}/documents/doc-1`,
      headers: adminHeaders(),
      payload: { status: "approved" },
    });
    expect(approved.statusCode).toBe(200);
    expect(approved.json()).toEqual({ id: "doc-1", status: "approved" });

    const rejectWithoutReason = await app.inject({
      method: "POST",
      url: `/api/admin/sellers/applications/${applicationId}/reject`,
      headers: adminHeaders(),
      payload: {},
    });
    expect(rejectWithoutReason.statusCode).toBe(400);

    prismaMock.sellerApplication.findUnique.mockResolvedValue(applicationRecord());
    prismaMock.sellerApplication.update.mockResolvedValue({ id: applicationId });
    prismaMock.sellerApplicationReview.create.mockResolvedValue({});
    prismaMock.sellerApplication.findUniqueOrThrow.mockResolvedValue(
      applicationRecord({ status: "rejected", rejectionReason: "Incomplete" }),
    );
    const rejected = await app.inject({
      method: "POST",
      url: `/api/admin/sellers/applications/${applicationId}/reject`,
      headers: adminHeaders(),
      payload: { reason: "Incomplete" },
    });
    expect(rejected.statusCode).toBe(200);
    expect(rejected.json()).toMatchObject({ status: "rejected", rejectionReason: "Incomplete" });
    expect(prismaMock.sellerApplicationReview.create).toHaveBeenCalledWith({
      data: {
        applicationId,
        adminId,
        action: "rejected",
        reason: "Incomplete",
      },
    });
    await app.close();
  });

  it("approves a seller and provisions the store through the internal clients", async () => {
    prismaMock.sellerApplication.findUnique
      .mockResolvedValueOnce(applicationRecord())
      .mockResolvedValueOnce(applicationRecord({ documents: [] }));
    prismaMock.sellerApplicationDocument.count
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0);
    prismaMock.sellerApplication.update.mockResolvedValue({ id: applicationId });
    prismaMock.sellerApplicationReview.create.mockResolvedValue({});
    prismaMock.sellerApplication.findUniqueOrThrow.mockResolvedValue(
      applicationRecord({ status: "approved" }),
    );
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.endsWith("/seller-role")) {
        return new Response(JSON.stringify({
          userId,
          firstName: "A",
          lastName: "Seller",
          email: "seller@example.test",
          phone: "+261340000000",
        }), { status: 200 });
      }
      if (url.endsWith("/internal/seller-provisioning/stores")) {
        return new Response(JSON.stringify({ id: "store-1", name: "Example", slug: "example" }), { status: 200 });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    const app = await buildApp();

    const response = await app.inject({
      method: "POST",
      url: `/api/admin/sellers/applications/${applicationId}/approve`,
      headers: adminHeaders(),
      payload: { reason: "Verified" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: "approved",
      activation: { role: "seller", storeProvisioning: "provisioned" },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(`/internal/users/${userId}/seller-role`),
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "x-internal-service-token": TOKEN,
        }),
      }),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/internal/seller-provisioning/stores"),
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining('"name":"Example"'),
      }),
    );
    await app.close();
  });

  it("serves internal seller application status and validates submissions", async () => {
    prismaMock.sellerApplication.findUnique.mockResolvedValueOnce(null);
    const app = await buildApp();
    const buyerHeaders = {
      ...internalHeaders,
      "x-user-id": userId,
      "x-user-role": "buyer",
    };

    const noToken = await app.inject({
      method: "GET",
      url: "/internal/seller-applications",
      headers: { "x-user-id": userId, "x-user-role": "buyer" },
    });
    expect(noToken.statusCode).toBe(401);

    const noUser = await app.inject({
      method: "GET",
      url: "/internal/seller-applications",
      headers: internalHeaders,
    });
    expect(noUser.statusCode).toBe(401);

    const notSubmitted = await app.inject({
      method: "GET",
      url: "/internal/seller-applications",
      headers: buyerHeaders,
    });
    expect(notSubmitted.statusCode).toBe(200);
    expect(notSubmitted.json()).toEqual({ status: "not_submitted", documents: [] });
    expect(prismaMock.sellerApplication.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { applicantUserId: userId },
    }));

    const invalid = await app.inject({
      method: "POST",
      url: "/internal/seller-applications",
      headers: buyerHeaders,
      payload: { store: { location: "Antananarivo", businessType: "individual" } },
    });
    expect(invalid.statusCode).toBe(400);

    const badType = await app.inject({
      method: "POST",
      url: "/internal/seller-applications",
      headers: buyerHeaders,
      payload: {
        store: {
          location: "Antananarivo",
          businessType: "other",
          documents: [{ type: "identity", fileUrl: "p" }],
        },
      },
    });
    expect(badType.statusCode).toBe(400);
    await app.close();
  });
});

describe("Admin account management routes", () => {
  it("validates admin account payloads and delegates through the auth client", async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ id: "admin-new", adminRole: "moderator" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const app = await buildApp();

    const invalidRole = await app.inject({
      method: "POST",
      url: "/api/admin/admins",
      headers: adminHeaders(),
      payload: {
        firstName: "Alex",
        lastName: "Doe",
        email: "alex@example.test",
        adminRole: "super_admin",
      },
    });
    expect(invalidRole.statusCode).toBe(400);

    const invalidBody = await app.inject({
      method: "PATCH",
      url: `/api/admin/admins/${adminId}`,
      headers: adminHeaders(),
      payload: { status: "deleted" },
    });
    expect(invalidBody.statusCode).toBe(400);

    const badPage = await app.inject({
      method: "GET",
      url: "/api/admin/admins?page=0",
      headers: adminHeaders(),
    });
    expect(badPage.statusCode).toBe(400);

    const created = await app.inject({
      method: "POST",
      url: "/api/admin/admins",
      headers: adminHeaders("super_admin"),
      payload: {
        firstName: "Alex",
        lastName: "Doe",
        email: "alex@example.test",
        adminRole: "moderator",
      },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({ id: "admin-new", adminRole: "moderator" });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/internal/admin-accounts"),
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "x-admin-actor-id": adminId,
          "x-admin-actor-role": "super_admin",
          "x-internal-service-token": TOKEN,
        }),
      }),
    );
    await app.close();
  });
});

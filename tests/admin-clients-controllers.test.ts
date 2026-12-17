import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    platformEvent: { findMany: vi.fn() },
  },
}));
vi.mock("../src/database/prisma.js", () => ({ prisma: prismaMock }));

import { AdminAccountsClient } from "../src/client/admin-accounts.client.js";
import { SellerLifecycleClient } from "../src/client/seller-lifecycle.client.js";
import { SellerController } from "../src/controller/sellers.controller.js";
import { AuditLogsController } from "../src/controller/audit-logs.controller.js";
import { PlatformEventsController } from "../src/controller/platform-events.controller.js";
import { PlatformSettingsController } from "../src/controller/platform-settings.controller.js";
import { InternalPlatformSettingsController } from "../src/controller/internal-platform-settings.controller.js";
import { AdminAccountsController } from "../src/controller/admin-accounts.controller.js";

const uuid = "11111111-1111-4111-8111-111111111111";
const baseUrl = "http://auth.test/";

const makeReply = () => {
  const state: { statusCode: number; body: unknown; hijacked: boolean } = {
    statusCode: 200,
    body: undefined,
    hijacked: false,
  };
  const reply: any = {
    status(code: number) {
      state.statusCode = code;
      return reply;
    },
    code(code: number) {
      state.statusCode = code;
      return reply;
    },
    send(payload?: unknown) {
      state.body = payload;
      return reply;
    },
    hijack() {
      state.hijacked = true;
    },
    raw: {
      destroyed: false,
      writeHead: vi.fn(),
      write: vi.fn(),
      end: vi.fn(),
    },
  };
  return { reply, state };
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("AdminAccountsClient", () => {
  it("lists admins with query parameters and internal auth", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const client = new AdminAccountsClient(baseUrl, "internal-token");

    await expect(client.list({ search: "alex", page: 2, status: undefined })).resolves.toEqual({ data: [] });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://auth.test/internal/admin-accounts?search=alex&page=2");
    expect(init).toMatchObject({
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "x-internal-service-token": "internal-token",
      },
    });
    expect(init.body).toBeUndefined();
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("encodes ids and forwards actor headers for create and status updates", async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ id: "admin-2" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const client = new AdminAccountsClient(baseUrl, "internal-token");
    const actor = { id: uuid, role: "super_admin" as const };

    await expect(client.get("admin/a b")).resolves.toEqual({ id: "admin-2" });
    expect(fetchMock.mock.calls[0]![0]).toBe("http://auth.test/internal/admin-accounts/admin%2Fa%20b");

    await client.create({
      firstName: "Alex",
      lastName: "Doe",
      email: "alex@example.test",
      adminRole: "moderator",
    }, actor);
    expect(fetchMock.mock.calls[1]![1]).toMatchObject({
      method: "POST",
      headers: {
        "x-admin-actor-id": uuid,
        "x-admin-actor-role": "super_admin",
        "x-internal-service-token": "internal-token",
      },
      body: JSON.stringify({
        firstName: "Alex",
        lastName: "Doe",
        email: "alex@example.test",
        adminRole: "moderator",
      }),
    });

    await client.updateStatus("admin-2", "suspended", actor);
    expect(fetchMock.mock.calls[2]![0]).toBe("http://auth.test/internal/admin-accounts/admin-2/status");
    expect(fetchMock.mock.calls[2]![1]).toMatchObject({
      method: "PATCH",
      body: JSON.stringify({ status: "suspended" }),
    });
  });

  it("returns undefined for 204 responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    const client = new AdminAccountsClient(baseUrl, "internal-token");
    await expect(client.get("admin-2")).resolves.toBeUndefined();
  });

  it("fails with configuration, availability, and upstream status errors", async () => {
    await expect(new AdminAccountsClient("", "token").list({})).rejects.toMatchObject({
      code: "AUTH_SERVICE_NOT_CONFIGURED",
      statusCode: 503,
    });
    await expect(new AdminAccountsClient(baseUrl, "").get("id")).rejects.toMatchObject({
      code: "AUTH_SERVICE_NOT_CONFIGURED",
      statusCode: 503,
    });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("connection refused")));
    await expect(new AdminAccountsClient(baseUrl, "token").get("id")).rejects.toMatchObject({
      code: "AUTH_SERVICE_UNAVAILABLE",
      statusCode: 503,
    });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 400 })));
    await expect(new AdminAccountsClient(baseUrl, "token").get("id")).rejects.toMatchObject({
      code: "AUTH_ADMIN_ACCOUNT_REQUEST_FAILED",
      statusCode: 400,
    });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 502 })));
    await expect(new AdminAccountsClient(baseUrl, "token").get("id")).rejects.toMatchObject({
      code: "AUTH_ADMIN_ACCOUNT_REQUEST_FAILED",
      statusCode: 503,
    });
  });
});

describe("SellerLifecycleClient", () => {
  it("activates sellers and provisions stores with the internal token", async () => {
    const fetchMock = vi.fn().mockImplementation(async () =>
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const client = new SellerLifecycleClient("http://auth.test/", "http://store.test/", "internal-token");

    await expect(client.activateSeller("user/1")).resolves.toEqual({ ok: true });
    expect(fetchMock.mock.calls[0]![0]).toBe("http://auth.test/internal/users/user%2F1/seller-role");
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-service-token": "internal-token",
      },
      body: "{}",
    });

    await client.provisionStore({
      userId: "user-1",
      name: "Shop",
      location: "Antananarivo",
      businessType: "individual",
      email: "seller@example.test",
      phone: "+261340000000",
    });
    expect(fetchMock.mock.calls[1]![0]).toBe("http://store.test/internal/seller-provisioning/stores");
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body)).toMatchObject({ name: "Shop", userId: "user-1" });
  });

  it("fails when configuration is incomplete, unreachable, or rejected", async () => {
    await expect(new SellerLifecycleClient("", "http://store.test", "token").activateSeller("u"))
      .rejects.toMatchObject({ code: "SELLER_ACTIVATION_NOT_CONFIGURED", statusCode: 503 });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    await expect(new SellerLifecycleClient("http://auth.test", "http://store.test", "token").activateSeller("u"))
      .rejects.toMatchObject({ code: "SELLER_ACTIVATION_UNAVAILABLE", statusCode: 503 });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));
    await expect(new SellerLifecycleClient("http://auth.test", "http://store.test", "token").activateSeller("u"))
      .rejects.toMatchObject({ code: "SELLER_ACTIVATION_FAILED", statusCode: 503 });
  });
});

describe("SellerController", () => {
  const build = () => {
    const service = {
      submitApplication: vi.fn(async (body) => ({ id: "app-1", body })),
      getMyApplication: vi.fn(async () => ({ status: "not_submitted", documents: [] })),
      getApplication: vi.fn(async () => ({ data: [], meta: {}, counts: {} })),
      getApplicationDetail: vi.fn(async () => ({ id: "app-1" })),
      reviewDocument: vi.fn(async () => ({ id: "doc-1" })),
      approveApplication: vi.fn(async () => ({ id: "app-1", status: "approved" })),
      rejectApplication: vi.fn(async () => ({ id: "app-1", status: "rejected" })),
    };
    return { controller: new SellerController(service as any), service };
  };

  it("requires an authenticated buyer or seller for applicant endpoints", async () => {
    const { controller, service } = build();
    const { reply } = makeReply();

    await expect(controller.createApplication({ headers: {}, body: {} } as any, reply))
      .rejects.toMatchObject({ code: "UNAUTHORIZED", statusCode: 401 });
    await expect(controller.createApplication({
      headers: { "x-user-id": "user-1", "x-user-role": "admin" },
      body: {},
    } as any, reply)).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });
    expect(service.submitApplication).not.toHaveBeenCalled();
  });

  it("submits and fetches the authenticated applicant application", async () => {
    const { controller, service } = build();
    const { reply, state } = makeReply();
    const body = {
      store: { location: "Antananarivo", businessType: "individual", documents: [{ type: "identity", fileUrl: "p" }] },
    };

    await controller.createApplication({
      headers: { "x-user-id": "user-1", "x-user-role": "BUYER" },
      body,
    } as any, reply);
    expect(state.statusCode).toBe(201);
    expect(service.submitApplication).toHaveBeenCalledWith({ ...body, userId: "user-1" });

    const { reply: reply2, state: state2 } = makeReply();
    await controller.getMyApplication({
      headers: { "x-user-id": "user-1", "x-user-role": "seller" },
    } as any, reply2);
    expect(state2.statusCode).toBe(200);
    expect(service.getMyApplication).toHaveBeenCalledWith("user-1");

    const { reply: reply3, state: state3 } = makeReply();
    await controller.submitMyApplication({
      headers: { "x-user-id": "user-1", "x-user-role": "buyer" },
      body,
    } as any, reply3);
    expect(state3.statusCode).toBe(201);
    expect(service.submitApplication).toHaveBeenLastCalledWith({ ...body, userId: "user-1" });
  });

  it("normalizes admin application list pagination and passes optional status", async () => {
    const { controller, service } = build();

    await controller.getAllApplication({ query: {} } as any, makeReply().reply);
    expect(service.getApplication).toHaveBeenLastCalledWith({ page: 1, limit: 20 });

    await controller.getAllApplication({
      query: { page: 2, limit: 10, status: "pending" },
    } as any, makeReply().reply);
    expect(service.getApplication).toHaveBeenLastCalledWith({ page: 2, limit: 10, status: "pending" });
  });

  it("delegates detail, document review, approval, and rejection decisions", async () => {
    const { controller, service } = build();

    const detailReply = makeReply();
    await controller.getApplicationDetail({ params: { id: uuid } } as any, detailReply.reply);
    expect(detailReply.state.body).toEqual({ id: "app-1" });

    const reviewReply = makeReply();
    await controller.reviewDocument({
      params: { id: uuid, documentId: "doc-1" },
      body: { status: "rejected", reason: "Blurry" },
    } as any, reviewReply.reply);
    expect(service.reviewDocument).toHaveBeenCalledWith(uuid, "doc-1", "rejected", "Blurry");

    await expect(controller.approveApplication({
      headers: {},
      params: { id: uuid },
      body: {},
    } as any, makeReply().reply)).rejects.toMatchObject({ statusCode: 401 });
    await expect(controller.rejectApplication({
      headers: { "x-user-id": uuid },
      params: { id: uuid },
      body: {},
    } as any, makeReply().reply)).rejects.toMatchObject({ statusCode: 400 });

    const approveReply = makeReply();
    await controller.approveApplication({
      headers: { "x-user-id": uuid },
      params: { id: uuid },
      body: { reason: "Verified" },
    } as any, approveReply.reply);
    expect(service.approveApplication).toHaveBeenCalledWith(uuid, uuid, "Verified");

    const rejectReply = makeReply();
    await controller.rejectApplication({
      headers: { "x-user-id": uuid },
      params: { id: uuid },
      body: { reason: "Missing documents" },
    } as any, rejectReply.reply);
    expect(service.rejectApplication).toHaveBeenCalledWith(uuid, uuid, "Missing documents");

    const decideReply = makeReply();
    await controller.decideApplication({
      headers: { "x-user-id": uuid },
      params: { id: uuid },
      body: { status: "approved", reason: "OK" },
    } as any, decideReply.reply);
    expect(service.approveApplication).toHaveBeenLastCalledWith(uuid, uuid, "OK");

    await controller.decideApplication({
      headers: { "x-user-id": uuid },
      params: { id: uuid },
      body: { status: "rejected" },
    } as any, makeReply().reply);
    expect(service.rejectApplication).toHaveBeenLastCalledWith(uuid, uuid, "");
  });
});


describe("AuditLogsController", () => {
  const build = () => {
    const service = {
      list: vi.fn(async () => ({ data: [], meta: {} })),
      get: vi.fn(async () => ({ id: "log-1" })),
      record: vi.fn(async () => undefined),
    };
    return { controller: new AuditLogsController(service as any), service };
  };

  it("sanitizes pagination and passes filters to the service", async () => {
    const { controller, service } = build();

    await controller.list({ query: { page: "2", limit: "500", adminId: uuid, action: "x" } } as any);
    expect(service.list).toHaveBeenLastCalledWith({ adminId: uuid, action: "x" }, 2, 100);

    await controller.list({ query: { page: "0", limit: "bad" } } as any);
    expect(service.list).toHaveBeenLastCalledWith({}, 1, 20);
  });

  it("returns 404 for missing logs and 204 when recording", async () => {
    const { controller, service } = build();
    service.get.mockResolvedValueOnce(null);

    const missing = makeReply();
    await controller.get({ params: { id: uuid } } as any, missing.reply);
    expect(missing.state.statusCode).toBe(404);
    expect(missing.state.body).toEqual({ error: "Audit log not found" });

    const found = makeReply();
    await controller.get({ params: { id: uuid } } as any, found.reply);
    expect(found.reply.code).toBeDefined();
    expect(service.get).toHaveBeenCalledWith(uuid);

    const ingest = makeReply();
    const entry = { adminId: uuid } as any;
    await controller.ingest({ body: entry } as any, ingest.reply);
    expect(service.record).toHaveBeenCalledWith(entry);
    expect(ingest.state.statusCode).toBe(204);
  });
});

describe("PlatformEventsController and streaming", () => {
  const build = () => {
    const service = {
      list: vi.fn(async () => ({ data: [], meta: {} })),
      get: vi.fn(async () => null),
      ingest: vi.fn(async () => ({ id: "event-1" })),
    };
    return { controller: new PlatformEventsController(service as any), service };
  };

  beforeEach(() => {
    prismaMock.platformEvent.findMany.mockReset();
  });

  it("normalizes pagination, handles 404, and maps ingest errors to 400", async () => {
    const { controller, service } = build();
    const query = { page: "3", limit: "500", eventType: "x" };
    await controller.list({ query } as any);
    expect(service.list).toHaveBeenCalledWith(query, 3, 100);
    await controller.list({ query: { page: "-1", limit: "bad" } } as any);
    expect(service.list).toHaveBeenLastCalledWith({ page: "-1", limit: "bad" }, 1, 20);

    const missing = makeReply();
    await controller.get({ params: { id: uuid } } as any, missing.reply);
    expect(missing.state.statusCode).toBe(404);
    expect(missing.state.body).toEqual({ error: "Platform event not found" });

    const created = makeReply();
    await controller.ingest({ body: { actorType: "admin" } } as any, created.reply);
    expect(created.state.statusCode).toBe(201);
    expect(created.state.body).toEqual({ id: "event-1" });

    service.ingest.mockRejectedValueOnce(new Error("metadata is invalid"));
    const invalid = makeReply();
    await controller.ingest({ body: {} } as any, invalid.reply);
    expect(invalid.state.statusCode).toBe(400);
    expect(invalid.state.body).toEqual({ error: "metadata is invalid" });

    service.ingest.mockRejectedValueOnce("nope");
    const nonError = makeReply();
    await controller.ingest({ body: {} } as any, nonError.reply);
    expect(nonError.state.statusCode).toBe(400);
    expect(nonError.state.body).toEqual({ error: "Invalid platform event" });
  });

  it("streams keepalives, event batches, errors, and cleans up on close", async () => {
    vi.useFakeTimers();
    const { controller } = build();

    prismaMock.platformEvent.findMany.mockResolvedValue([]);
    const request: any = { raw: new EventEmitter(), log: { error: vi.fn() } };
    const { reply, state } = makeReply();
    controller.stream(request, reply);
    expect(state.hijacked).toBe(true);
    expect(reply.raw.writeHead).toHaveBeenCalledWith(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    expect(reply.raw.write.mock.calls[0]![0]).toMatch(/^: connected [0-9a-f-]{36}\n\n$/);

    await vi.advanceTimersByTimeAsync(1000);
    expect(prismaMock.platformEvent.findMany).toHaveBeenCalledTimes(1);
    expect(reply.raw.write).toHaveBeenCalledWith(": keepalive\n\n");

    prismaMock.platformEvent.findMany.mockResolvedValue([
      { id: "event-1", createdAt: new Date("2026-12-16T10:00:00.000Z") },
    ]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(reply.raw.write).toHaveBeenCalledWith("event: platform-event\n");
    expect(reply.raw.write).toHaveBeenCalledWith(
      'data: {"id":"event-1","createdAt":"2026-12-16T10:00:00.000Z"}\n\n',
    );

    request.raw.emit("close");
    const callCount = prismaMock.platformEvent.findMany.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2000);
    expect(prismaMock.platformEvent.findMany).toHaveBeenCalledTimes(callCount);

    prismaMock.platformEvent.findMany.mockRejectedValueOnce(new Error("db down"));
    const failingRequest: any = { raw: new EventEmitter(), log: { error: vi.fn() } };
    const failing = makeReply();
    controller.stream(failingRequest, failing.reply);
    await vi.advanceTimersByTimeAsync(1000);
    expect(failingRequest.log.error).toHaveBeenCalledWith(
      { err: expect.any(Error) },
      "Failed to poll platform events for SSE client",
    );
    expect(failing.reply.raw.write).toHaveBeenCalledWith(
      'event: error\ndata: {"error":"stream_unavailable"}\n\n',
    );
    expect(failing.reply.raw.end).toHaveBeenCalledTimes(1);
    failingRequest.raw.emit("close");
  });
});

describe("Platform settings and admin account controllers", () => {
  it("handles platform settings reads, updates, and commission configuration", async () => {
    const service = {
      get: vi.fn(async () => null),
      update: vi.fn(async (data) => ({ id: true, ...data })),
    };
    const controller = new PlatformSettingsController(service as any);
    const missing = makeReply();
    await controller.get({} as any, missing.reply);
    expect(missing.state.statusCode).toBe(404);
    expect(missing.state.body).toEqual({ error: "Platform settings have not been configured" });

    service.get.mockResolvedValueOnce({ commissionRate: 12.5 });
    const found = makeReply();
    await expect(controller.get({} as any, found.reply)).resolves.toEqual({ commissionRate: 12.5 });

    const updated = makeReply();
    await controller.update({ body: { maintenanceMode: true } } as any, updated.reply);
    expect(updated.state.statusCode).toBe(200);
    expect(updated.state.body).toEqual({ id: true, maintenanceMode: true });

    const internal = new InternalPlatformSettingsController(service as any);
    service.get.mockResolvedValueOnce(null);
    const unconfigured = makeReply();
    await internal.commission({} as any, unconfigured.reply);
    expect(unconfigured.state.statusCode).toBe(503);
    expect(unconfigured.state.body).toEqual({ error: "Marketplace commission rate is not configured" });

    service.get.mockResolvedValueOnce({ commissionRate: null });
    const nullRate = makeReply();
    await internal.commission({} as any, nullRate.reply);
    expect(nullRate.state.statusCode).toBe(503);

    service.get.mockResolvedValueOnce({ commissionRate: "12.5" });
    await expect(internal.commission({} as any, makeReply().reply)).resolves.toEqual({ commissionRate: 12.5 });
  });

  it("maps admin account queries, creates accounts, and enforces actor identity", async () => {
    const service = {
      list: vi.fn(async (query) => query),
      get: vi.fn(async (id) => ({ id })),
      create: vi.fn(async (data) => ({ id: "admin-new", ...data })),
      updateStatus: vi.fn(async (id, status) => ({ id, status })),
    };
    const controller = new AdminAccountsController(service as any);

    await controller.list({ query: { search: "alex", page: "2", limit: "10" } } as any);
    expect(service.list).toHaveBeenLastCalledWith({ search: "alex", page: 2, limit: 10 });
    await controller.list({ query: {} } as any);
    expect(service.list).toHaveBeenLastCalledWith({});
    await expect(controller.get({ params: { id: uuid } } as any)).resolves.toEqual({ id: uuid });

    const invalidActor = makeReply();
    expect(() => controller.create({
      headers: { "x-user-id": uuid, "x-user-role": "buyer" },
      body: { adminRole: "moderator" },
    } as any, invalidActor.reply)).toThrow("Administrator identity is required");
    expect(() => controller.create({
      headers: { "x-user-id": uuid },
      body: { adminRole: "moderator" },
    } as any, invalidActor.reply)).toThrow("Administrator identity is required");

    const created = makeReply();
    await controller.create({
      headers: { "x-user-id": uuid, "x-user-role": "super_admin" },
      body: { firstName: "Alex", lastName: "Doe", email: "alex@example.test", adminRole: "admin" },
    } as any, created.reply);
    expect(created.state.statusCode).toBe(201);
    expect(created.state.body).toMatchObject({ id: "admin-new", adminRole: "admin" });

    await expect(controller.updateStatus({
      headers: { "x-user-id": uuid, "x-user-role": "admin" },
      params: { id: "admin-2" },
      body: { status: "suspended" },
    } as any)).resolves.toEqual({ id: "admin-2", status: "suspended" });
    expect(service.updateStatus).toHaveBeenCalledWith("admin-2", "suspended", { id: uuid, role: "admin" });
  });
});

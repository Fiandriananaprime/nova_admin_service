import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify from "fastify";
import { AdminRoute } from "../src/routes/admin.route.js";
import { InternalRoute } from "../src/routes/internal.route.js";

const originalToken = process.env["INTERNAL_SERVICE_TOKEN"];
const sharedToken = "unit-test-internal-service-token-with-32-bytes";

beforeEach(() => {
  process.env["INTERNAL_SERVICE_TOKEN"] = sharedToken;
});

afterEach(() => {
  if (originalToken === undefined) delete process.env["INTERNAL_SERVICE_TOKEN"];
  else process.env["INTERNAL_SERVICE_TOKEN"] = originalToken;
  vi.restoreAllMocks();
});

describe("admin API gateway boundary", () => {
  it("rejects a direct request without the internal gateway token", async () => {
    const app = Fastify();
    AdminRoute(app, {} as any, {} as any, {} as any, {} as any, { prefix: "/api" });
    await app.ready();

    const response = await app.inject({
      method: "GET",
      url: "/api/admin/dashboard",
      headers: { "x-user-id": "admin-1", "x-user-role": "super_admin" },
    });

    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("checks the administrator role after the internal token", async () => {
    const app = Fastify();
    AdminRoute(app, {} as any, {} as any, {} as any, {} as any, { prefix: "/api" });
    await app.ready();

    const denied = await app.inject({
      method: "GET",
      url: "/api/admin/dashboard",
      headers: {
        "x-internal-service-token": sharedToken,
        "x-user-id": "buyer-1",
        "x-user-role": "buyer",
      },
    });
    expect(denied.statusCode).toBe(403);

    const allowedToHandler = await app.inject({
      method: "GET",
      url: "/api/admin/dashboard",
      headers: {
        "x-internal-service-token": sharedToken,
        "authorization": "Bearer end-user-access-token",
        "x-user-id": "admin-1",
        "x-user-role": "super_admin",
      },
    });
    expect(allowedToHandler.statusCode).toBe(501);
    await app.close();
  });
});

describe("internal seller application routes", () => {
  it("rejects seller application requests without the internal token", async () => {
    const sellerController = {
      getMyApplication: vi.fn(async (_request: unknown, reply: any) => reply.send({ ok: true })),
      createApplication: vi.fn(async (_request: unknown, reply: any) => reply.send({ ok: true })),
    };
    const app = Fastify();
    InternalRoute(app, sellerController as any, { prefix: "/internal" });
    await app.ready();

    const response = await app.inject({
      method: "GET",
      url: "/internal/seller-applications",
      headers: { "x-user-id": "buyer-1", "x-user-role": "buyer" },
    });

    expect(response.statusCode).toBe(401);
    expect(sellerController.getMyApplication).not.toHaveBeenCalled();
    await app.close();
  });
});

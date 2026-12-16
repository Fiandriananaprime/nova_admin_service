import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { notImplementedResponse } from "./admin.route.js";

describe("notImplementedResponse", () => {
  it("returns an explicit 501 response", async () => {
    const app = Fastify();
    app.get("/deferred", notImplementedResponse);

    const response = await app.inject({ method: "GET", url: "/deferred" });
    await app.close();

    expect(response.statusCode).toBe(501);
    expect(response.json()).toEqual({
      error: "Not Implemented",
      code: "NOT_IMPLEMENTED",
    }, 15000);
  });
});

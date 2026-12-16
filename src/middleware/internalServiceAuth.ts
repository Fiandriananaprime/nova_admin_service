import { timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";

export async function requireInternalServiceAuth(request: FastifyRequest, reply: FastifyReply) {
  const expected = process.env["INTERNAL_SERVICE_TOKEN"];
  if (!expected) return reply.code(503).send({ error: "Internal service authentication is not configured" });

  const authorization = request.headers["authorization"];
  const supplied = typeof authorization === "string" && authorization.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length)
    : request.headers["x-internal-service-token"];
  if (typeof supplied !== "string") {
    return reply.code(401).send({ error: "Unauthorized internal service request" });
  }

  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  if (expectedBytes.length !== suppliedBytes.length || !timingSafeEqual(expectedBytes, suppliedBytes)) {
    return reply.code(401).send({ error: "Unauthorized internal service request" });
  }
}

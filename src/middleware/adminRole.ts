import type { FastifyReply, FastifyRequest } from "fastify";

export async function requireAdminRole(request: FastifyRequest, reply: FastifyReply) {
    const userId = request.headers["x-user-id"];
    if (typeof userId !== "string" || !userId) {
        return reply.code(401).send({ error: "Authentication is required" });
    }

    const role = request.headers["x-user-role"];
    if (role !== "admin" && role !== "super_admin") {
        return reply.code(403).send({ error: "Administrator access is required" });
    }
}

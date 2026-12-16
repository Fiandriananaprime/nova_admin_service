import type { FastifyReply, FastifyRequest } from "fastify";

export function isAdministratorRole(role: unknown): boolean {
    return typeof role === "string" && ["admin", "super_admin"].includes(role.toLowerCase());
}

export async function requireAdminRole(request: FastifyRequest, reply: FastifyReply) {
    const userId = request.headers["x-user-id"];
    if (typeof userId !== "string" || !userId) {
        return reply.code(401).send({ error: "Authentication is required" });
    }

    if (!isAdministratorRole(request.headers["x-user-role"])) {
        return reply.code(403).send({ error: "Administrator access is required" });
    }
}

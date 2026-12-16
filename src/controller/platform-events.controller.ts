import type { FastifyReply, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { prisma } from "../database/prisma.js";
import { PlatformEventService } from "../service/platform-event.service.js";

export class PlatformEventsController {
  constructor(private readonly service: PlatformEventService) {}

  async list(
    request: FastifyRequest<{ Querystring: Record<string, string | undefined> }>,
  ) {
    const page = this.positive(request.query["page"], 1);
    const limit = Math.min(100, this.positive(request.query["limit"], 20));
    return this.service.list(request.query, page, limit);
  }

  async get(request: FastifyRequest<{ Params: { id: string } }>, reply: FastifyReply) {
    const event = await this.service.get(request.params.id);
    if (!event) return reply.code(404).send({ error: "Platform event not found" });
    return event;
  }

  async stream(request: FastifyRequest, reply: FastifyReply) {
    reply.hijack();
    reply.raw.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-cache",
      connection: "keep-alive",
    });
    reply.raw.write(`: connected ${randomUUID()}\n\n`);

    let lastSeen = new Date();
    const timer = setInterval(async () => {
      if (reply.raw.destroyed) return;
      try {
        const events = await prisma.platformEvent.findMany({
          where: { createdAt: { gt: lastSeen } },
          orderBy: { createdAt: "asc" },
          take: 100,
        });
        if (events.length > 0) {
          lastSeen = events[events.length - 1]!.createdAt;
          for (const event of events) {
            reply.raw.write(`event: platform-event\n`);
            reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
          }
        } else {
          reply.raw.write(": keepalive\n\n");
        }
      } catch (error) {
        request.log.error({ err: error }, "Failed to poll platform events for SSE client");
        clearInterval(timer);
        reply.raw.write("event: error\ndata: {\"error\":\"stream_unavailable\"}\n\n");
        reply.raw.end();
      }
    }, 1000);

    request.raw.on("close", () => clearInterval(timer));
  }

  async ingest(request: FastifyRequest<{ Body: Record<string, unknown> }>, reply: FastifyReply) {
    const expected = process.env["INTERNAL_SERVICE_TOKEN"];
    const authorization = request.headers["authorization"];
    if (!expected || authorization !== `Bearer ${expected}`) {
      return reply.code(401).send({ error: "Unauthorized internal service request" });
    }
    try {
      const event = await this.service.ingest(request.body);
      return reply.code(201).send(event);
    } catch (error) {
      return reply.code(400).send({
        error: error instanceof Error ? error.message : "Invalid platform event",
      });
    }
  }

  private positive(value: string | undefined, fallback: number): number {
    const parsed = value == null ? fallback : Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
  }
}

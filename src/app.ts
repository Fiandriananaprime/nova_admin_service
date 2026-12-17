import { internalServiceAuth } from "./middleware/internalServiceAuth.js";
import Fastify from "fastify"
import { 
  registerHealth,registerReady, 
  registerVersion,registerMetrics 
} from "@Fiandriananaprime/service-core";

import { routes } from "./route.js"

import { prisma } from "./database/prisma.js";


export const app = Fastify();

app.addHook("onRequest", internalServiceAuth);

registerHealth(app);

registerReady(app, {
  database: async () => {
    await prisma.$queryRaw`SELECT 1`;
  }
})

registerVersion(app, {
  service: "admin service",
  version: process.env["SERVICE_VERSION"] ?? "unknown",
  commit: process.env["GIT_COMMIT"] ?? "unknown"
});

registerMetrics(app);

routes(app)


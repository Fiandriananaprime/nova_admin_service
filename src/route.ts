import type { FastifyInstance } from "fastify";

import { SellerRepository } from "./repository/seller.repository.js";

import { SellerService } from "./service/seller.service.js";

import { SellerController } from "./controller/sellers.controller.js";

import { AdminRoute } from "./routes/admin.route.js";
import { InternalRoute } from "./routes/internal.route.js";
import { SellerDocumentStorageService } from "./service/seller-document-storage.service.js";
import { SellerLifecycleClient } from "./client/seller-lifecycle.client.js";
import { PlatformEventService } from "./service/platform-event.service.js";
import { PlatformEventsController } from "./controller/platform-events.controller.js";
import { requireAdminRole } from "./middleware/adminRole.js";
import { AuditLogRepository } from "./repository/audit-log.repository.js";
import { AuditLogService } from "./service/audit-log.service.js";
import { AuditLogsController } from "./controller/audit-logs.controller.js";
import { PlatformSettingsRepository } from "./repository/platform-settings.repository.js";
import { PlatformSettingsService } from "./service/platform-settings.service.js";
import { PlatformSettingsController } from "./controller/platform-settings.controller.js";

export const routes = (app: FastifyInstance) => {

    //Dependencies
    const sellerRepository = new SellerRepository();

    //Services
    const sellerService = new SellerService(
        sellerRepository,
        new SellerDocumentStorageService(),
        new SellerLifecycleClient(),
    );

    //Controller
    const sellerController = new SellerController(sellerService);
    const platformEventsController = new PlatformEventsController(new PlatformEventService());
    const auditLogsController = new AuditLogsController(new AuditLogService(new AuditLogRepository()));
    const platformSettingsController = new PlatformSettingsController(
        new PlatformSettingsService(new PlatformSettingsRepository()),
    );

    AdminRoute(app,sellerController,auditLogsController,platformSettingsController,{ prefix: "/api" })
    InternalRoute(app,sellerController,{prefix: "/internal"})
    app.get<{ Querystring: Record<string, string | undefined> }>("/api/admin/events", {
        preHandler: requireAdminRole,
    }, platformEventsController.list.bind(platformEventsController));
    app.get<{ Params: { id: string } }>("/api/admin/events/:id", {
        preHandler: requireAdminRole,
    }, platformEventsController.get.bind(platformEventsController));
    app.get("/api/admin/events/stream", {
        preHandler: requireAdminRole,
    }, platformEventsController.stream.bind(platformEventsController));
    app.post("/internal/platform-events", platformEventsController.ingest.bind(platformEventsController));
};
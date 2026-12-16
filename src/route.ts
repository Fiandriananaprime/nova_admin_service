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
import { InternalPlatformSettingsController } from "./controller/internal-platform-settings.controller.js";
import { requireInternalServiceAuth } from "./middleware/internalServiceAuth.js";
import { AdminAccountsController } from "./controller/admin-accounts.controller.js";
import { AdminAccountsService } from "./service/admin-accounts.service.js";
import { AdminAccountsClient } from "./client/admin-accounts.client.js";
import { auditLogIngestSchema } from "./schema/admin.schema.js";
import type { AuditLogEntry } from "./service/audit-log.service.js";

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
    const platformSettingsService = new PlatformSettingsService(new PlatformSettingsRepository());
    const platformSettingsController = new PlatformSettingsController(
        platformSettingsService,
    );
    const internalPlatformSettingsController = new InternalPlatformSettingsController(
        platformSettingsService,
    );
    const adminAccountsController = new AdminAccountsController(
        new AdminAccountsService(new AdminAccountsClient()),
    );

    AdminRoute(app,sellerController,auditLogsController,platformSettingsController,adminAccountsController,{ prefix: "/api" })
    InternalRoute(app,sellerController,{prefix: "/internal"})
    app.get<{ Querystring: Record<string, string | undefined> }>("/api/admin/events", {
        preHandler: [requireInternalServiceAuth, requireAdminRole],
    }, platformEventsController.list.bind(platformEventsController));
    app.get<{ Params: { id: string } }>("/api/admin/events/:id", {
        preHandler: requireAdminRole,
    }, platformEventsController.get.bind(platformEventsController));
    app.get("/api/admin/events/stream", {
        preHandler: requireAdminRole,
    }, platformEventsController.stream.bind(platformEventsController));
    app.post<{ Body: Record<string, unknown> }>("/internal/platform-events", { preHandler: requireInternalServiceAuth }, platformEventsController.ingest.bind(platformEventsController));
    app.post<{ Body: AuditLogEntry }>("/internal/audit-logs", {
        preHandler: requireInternalServiceAuth,
        schema: auditLogIngestSchema,
    }, auditLogsController.ingest.bind(auditLogsController));
    app.get("/internal/platform-settings/commission", {
        preHandler: requireInternalServiceAuth,
    }, internalPlatformSettingsController.commission.bind(internalPlatformSettingsController));
};
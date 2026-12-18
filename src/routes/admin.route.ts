import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { SellerController } from "../controller/sellers.controller.js";
import { requireAdminRole } from "../middleware/adminRole.js";
import { requireInternalServiceAuth } from "../middleware/internalServiceAuth.js";
import { applicationDecisionSchema, applicationRejectionSchema, applicationReviewSchema, documentDecisionSchema } from "../schema/seller.schema.js";
import type { AuditLogsController } from "../controller/audit-logs.controller.js";
import type { PlatformSettingsController } from "../controller/platform-settings.controller.js";
import type { AdminAccountsController } from "../controller/admin-accounts.controller.js";
import {
    adminAccountIdSchema,
    adminAccountListSchema,
    adminAccountStatusSchema,
    auditLogIdSchema,
    createAdminAccountSchema,
    platformSettingsSchema,
} from "../schema/admin.schema.js";
import type { PlatformSettingsPatch } from "../types/platform-settings.js";

export const notImplementedResponse = (_request: FastifyRequest, reply: FastifyReply) =>
    reply.code(501).send({
        error: {
            code: "NOT_IMPLEMENTED",
            message: "This feature is not implemented yet.",
        },
    });

export const AdminRoute = (
    app: FastifyInstance,
    sellersController : SellerController,
    auditLogsController: AuditLogsController,
    platformSettingsController: PlatformSettingsController,
    adminAccountsController: AdminAccountsController,
    option:{prefix:string}
) => {
    app.register((router) => {
        router.addHook("preHandler", requireInternalServiceAuth);
        router.addHook("preHandler", requireAdminRole);

        router.get("/admin/dashboard", notImplementedResponse);
        router.get("/admin/top-sellers", notImplementedResponse);
        router.get("/admin/reports", notImplementedResponse);
        router.get("/admin/reports/overview", notImplementedResponse);
        router.get("/admin/reports/orders", notImplementedResponse);

        router.get("/admin/audit-logs", auditLogsController.list.bind(auditLogsController));
        router.get<{ Params: { id: string } }>("/admin/audit-logs/:id", {
            schema: auditLogIdSchema,
        }, auditLogsController.get.bind(auditLogsController));
        router.get("/admin/platform-settings", platformSettingsController.get.bind(platformSettingsController));
        router.patch<{ Body: PlatformSettingsPatch }>(
            "/admin/platform-settings",
            { schema: platformSettingsSchema },
            platformSettingsController.update.bind(platformSettingsController),
        );
        router.get("/admin/admins", {
            schema: adminAccountListSchema,
        }, adminAccountsController.list.bind(adminAccountsController));
        router.get<{ Params: { id: string } }>("/admin/admins/:id", {
            schema: adminAccountIdSchema,
        }, adminAccountsController.get.bind(adminAccountsController));
        router.post("/admin/admins", {
            schema: createAdminAccountSchema,
        }, adminAccountsController.create.bind(adminAccountsController));
        router.patch<{ Params: { id: string }; Body: { status: "active" | "suspended" } }>(
            "/admin/admins/:id",
            { schema: adminAccountStatusSchema },
            adminAccountsController.updateStatus.bind(adminAccountsController),
        );
        router.get("/admin/sellers/applications",sellersController.getAllApplication.bind(sellersController));
        router.get<{ Params: { id: string } }>("/admin/sellers/applications/:id", sellersController.getApplicationDetail.bind(sellersController));
        router.patch<{ Params: { id: string }; Body: import("../types/seller.js").SellerApplicationDecisionBody }>(
            "/admin/sellers/applications/:id",
            { schema: applicationReviewSchema },
            sellersController.decideApplication.bind(sellersController),
        );
        router.patch<{
            Params: { id: string; documentId: string };
            Body: { status: "approved" | "rejected"; reason?: string };
        }>("/admin/sellers/applications/:id/documents/:documentId", { schema: documentDecisionSchema }, sellersController.reviewDocument.bind(sellersController));
        router.post<{ Params: { id: string }; Body: { reason?: string } }>(
            "/admin/sellers/applications/:id/approve",
            { schema: applicationDecisionSchema },
            sellersController.approveApplication.bind(sellersController),
        );
        router.post<{ Params: { id: string }; Body: { reason: string } }>(
            "/admin/sellers/applications/:id/reject",
            { schema: applicationRejectionSchema },
            sellersController.rejectApplication.bind(sellersController),
        );
    }, option);

}
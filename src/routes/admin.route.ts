import type { FastifyInstance } from "fastify";
import type { SellerController } from "../controller/sellers.controller.js";
import { requireAdminRole } from "../middleware/adminRole.js";
import { applicationDecisionSchema, applicationRejectionSchema, documentDecisionSchema } from "../schema/seller.schema.js";

export const AdminRoute = (
    app: FastifyInstance,
    sellersController : SellerController,
    option:{prefix:string}
) => {
    app.register((router) => {
        router.addHook("preHandler", requireAdminRole);
        router.get("/admin/sellers/applications",sellersController.getAllApplication.bind(sellersController));
        router.get<{ Params: { id: string } }>("/admin/sellers/applications/:id", sellersController.getApplicationDetail.bind(sellersController));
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
import type { FastifyInstance } from "fastify";
import { SellerController } from "../controller/sellers.controller.js";
import { createSellerApplicationSchema } from "../schema/seller.schema.js";
import { requireInternalServiceAuth } from "../middleware/internalServiceAuth.js";

export const InternalRoute = (
    app : FastifyInstance,
    sellerController: SellerController,
    option: {prefix:string}
) => {
    app.register((router) => {
        router.get("/seller-applications", { preHandler: requireInternalServiceAuth }, sellerController.getMyApplication.bind(sellerController));
        router.post("/seller-applications", { preHandler: requireInternalServiceAuth, schema: createSellerApplicationSchema }, sellerController.createApplication.bind(sellerController))
    },option)
}
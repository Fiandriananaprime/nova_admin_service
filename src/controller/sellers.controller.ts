import type { FastifyReply, FastifyRequest } from "fastify";
import type { SellerService } from "../service/seller.service.js";
import type {
    CreateSellerApplicationBody,
    GetApplicationQuery,
    SellerApplicationDecision,
    SellerApplicationDecisionBody,
    SellerDocumentDecision,
} from "../types/seller.js";
import { AppError } from "../errorHandler/AppError.js";
export class SellerController {
    constructor(
        private readonly sellerService:SellerService
    ){}

    async createApplication(
        request: FastifyRequest<{
            Body: CreateSellerApplicationBody;
            Headers: { "x-user-id": string };
        }>,
        reply: FastifyReply
    ){
        const userId = this.requireApplicant(request);
        const application = await this.sellerService.submitApplication({
            ...request.body,
            userId,
        });

        return reply.status(201).send(application);

    }

    async getMyApplication(request: FastifyRequest, reply: FastifyReply) {
        const userId = this.requireApplicant(request);
        return reply.status(200).send(await this.sellerService.getMyApplication(userId));
    }

    async submitMyApplication(
        request: FastifyRequest<{ Body: CreateSellerApplicationBody }>,
        reply: FastifyReply,
    ) {
        const userId = this.requireApplicant(request);
        const application = await this.sellerService.submitApplication({
            ...request.body,
            userId,
        });
        return reply.status(201).send(application);
    }

    private requireApplicant(request: FastifyRequest): string {
        const userId = request.headers["x-user-id"];
        if (typeof userId !== "string" || !userId) {
            throw new AppError("UNAUTHORIZED", 401, "Authentication is required");
        }
        const role = request.headers["x-user-role"];
        if (typeof role !== "string" || !["buyer", "seller"].includes(role.toLowerCase())) {
            throw new AppError("FORBIDDEN", 403, "Buyer or seller access is required");
        }
        return userId;
    }

    async getAllApplication (request:FastifyRequest<{Querystring:GetApplicationQuery}>, reply:FastifyReply){

        const {page = 1,limit = 20,status} = request.query;

        const applications = await this.sellerService.getApplication({page,limit,...(status !== undefined && { status }),})

        return reply.status(200).send(applications);
    }

    async getApplicationDetail(
        request: FastifyRequest<{ Params: { id: string } }>,
        reply: FastifyReply,
    ) {
        return reply.status(200).send(await this.sellerService.getApplicationDetail(request.params.id));
    }

    async reviewDocument(
        request: FastifyRequest<{
            Params: { id: string; documentId: string };
            Body: SellerDocumentDecision;
        }>,
        reply: FastifyReply,
    ) {
        return reply.status(200).send(await this.sellerService.reviewDocument(
            request.params.id,
            request.params.documentId,
            request.body.status,
            request.body.reason,
        ));
    }

    async approveApplication(
        request: FastifyRequest<{ Params: { id: string }; Body: SellerApplicationDecision }>,
        reply: FastifyReply,
    ) {
        const adminId = request.headers["x-user-id"];
        if (typeof adminId !== "string" || !adminId) {
            throw new AppError("UNAUTHORIZED", 401, "Authentication is required");
        }
        return reply.status(200).send(await this.sellerService.approveApplication(
            request.params.id,
            adminId,
            request.body?.reason,
        ));
    }

    async rejectApplication(
        request: FastifyRequest<{ Params: { id: string }; Body: SellerApplicationDecision }>,
        reply: FastifyReply,
    ) {
        const adminId = request.headers["x-user-id"];
        if (typeof adminId !== "string" || !adminId) {
            throw new AppError("UNAUTHORIZED", 401, "Authentication is required");
        }
        if (!request.body?.reason) {
            throw new AppError("VALIDATION_ERROR", 400, "A rejection reason is required");
        }
        return reply.status(200).send(await this.sellerService.rejectApplication(
            request.params.id,
            adminId,
            request.body.reason,
        ));
    }

    async decideApplication(
        request: FastifyRequest<{ Params: { id: string }; Body: SellerApplicationDecisionBody }>,
        reply: FastifyReply,
    ) {
        const adminId = request.headers["x-user-id"];
        if (typeof adminId !== "string" || !adminId) {
            throw new AppError("UNAUTHORIZED", 401, "Authentication is required");
        }

        const { status, reason } = request.body;
        const application = status === "approved"
            ? await this.sellerService.approveApplication(request.params.id, adminId, reason)
            : await this.sellerService.rejectApplication(request.params.id, adminId, reason ?? "");

        return reply.status(200).send(application);
    }
}
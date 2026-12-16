import {
    SellerApplicationConflict,
    SellerApplicationNotFound,
    UserAlreadyApplied,
} from "../errorHandler/ApplicationError.js";
import type { SellerRepository } from "../repository/seller.repository.js";
import type { createSellerApplication, GetApplicationQuery } from "../types/seller.js";
import type { SellerDocumentStorageService } from "./seller-document-storage.service.js";
import type { SellerLifecycleClient } from "../client/seller-lifecycle.client.js";

type SellerApplicationRecord = NonNullable<Awaited<ReturnType<SellerRepository["findByUserId"]>>>;

export class SellerService {
    constructor (
        private readonly sellerRepository: SellerRepository,
        private readonly documentStorage: SellerDocumentStorageService,
        private readonly lifecycleClient: SellerLifecycleClient,
    ){}

    async getApplication({ page, limit, status }: GetApplicationQuery) {
        const skip = (page - 1) * limit;
        const where = status ;

        const [data, total, counts] = await Promise.all([
          this.sellerRepository.findMany(
            where,
            skip,
            limit,
          ),

          this.sellerRepository.count(status),

          this.sellerRepository.countByStatus(),
        ]);

        return {
            data,
            meta: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
            },
            counts,
        };
    }

    async getMyApplication(userId: string) {
        const application = await this.sellerRepository.findByUserId(userId);
        if (!application) return { status: "not_submitted", documents: [] };
        return this.toApplicantResponse(application);
    }

    private toApplicantResponse(application: SellerApplicationRecord) {
        return {
            status: application.status,
            submittedAt: application.createdAt.toISOString(),
            verifiedAt: application.verifiedAt?.toISOString() ?? null,
            comments: application.comments,
            store: {
                name: application.storeName ?? undefined,
                location: application.location ?? undefined,
                businessType: application.businessType ?? undefined,
                taxId: application.taxId ?? undefined,
                registrationNumber: application.registrationNumber ?? undefined,
            },
            documents: application.documents.map((document) => ({
                id: document.id,
                type: document.type,
                status: document.status,
                fileUrl: null,
                uploadedAt: document.uploadedAt.toISOString(),
                rejectionReason: document.rejectionReason,
            })),
            approvedAt: application.approvedAt?.toISOString() ?? null,
            approvedByAdminId: application.approvedByAdminId,
            rejectionReason: application.rejectionReason,
        };
    }

    async submitApplication(application: createSellerApplication) {
        const documents = application.documents ?? application.store.documents ?? [];
        if (documents.length === 0) {
            throw new SellerApplicationConflict("At least one verification document is required");
        }
        await Promise.all(documents.map((document) =>
            this.documentStorage.verifyOwnedDocument(application.userId, document.fileUrl),
        ));

        const normalizedApplication = {
            ...application,
            documents,
        };
        const storeName = application.store.storeName ?? application.store.name;
        const preparedApplication = {
            ...normalizedApplication,
            store: {
                ...application.store,
                ...(storeName === undefined ? {} : { storeName }),
            },
        };
        const existing = await this.sellerRepository.findByUserId(application.userId);
        if (existing?.status === "approved") {
            throw new SellerApplicationConflict("An approved seller application cannot be changed");
        }
        if (!existing) {
            return this.toApplicantResponse(await this.sellerRepository.create(preparedApplication));
        }
        if (existing.status === "pending") {
            if (!existing.documents.some((document) => document.status === "rejected")) {
                throw new UserAlreadyApplied();
            }
        }
        return this.toApplicantResponse(await this.sellerRepository.replaceApplication(preparedApplication));
    }

    async getApplicationDetail(applicationId: string) {
        const application = await this.sellerRepository.findById(applicationId);
        if (!application) throw new SellerApplicationNotFound();

        const documents = await Promise.all(application.documents.map(async (document) => ({
            ...document,
            fileUrl: document.fileUrl
                ? await this.documentStorage.createAdminReadUrl(application.applicantUserId, document.fileUrl)
                : null,
        })));
        return { ...application, documents };
    }

    async reviewDocument(
        applicationId: string,
        documentId: string,
        status: "approved" | "rejected",
        reason?: string,
    ) {
        if (status === "rejected" && !reason?.trim()) {
            throw new SellerApplicationConflict("A rejection reason is required");
        }
        const document = await this.sellerRepository.updateDocumentReview(
            applicationId,
            documentId,
            status,
            reason?.trim(),
        );
        if (!document) throw new SellerApplicationNotFound();
        return document;
    }

    async approveApplication(applicationId: string, adminId: string, reason?: string) {
        const existing = await this.sellerRepository.findById(applicationId);
        if (!existing) throw new SellerApplicationNotFound();

        if (existing.status === "pending") {
            if (existing.documents.length === 0 || existing.documents.some((document) => document.status !== "approved")) {
                throw new SellerApplicationConflict("All verification documents must be approved first");
            }
        } else if (existing.status !== "approved") {
            throw new SellerApplicationConflict("Only pending applications can be approved");
        }

        const application = await this.sellerRepository.recordApplicationReview(
            applicationId,
            adminId,
            "approved",
            reason?.trim(),
        );
        if (!application) throw new SellerApplicationNotFound();

        const seller = await this.lifecycleClient.activateSeller(application.applicantUserId);
        let storeProvisioning: "provisioned" | "contact_details_required" | "store_details_required" = "contact_details_required";
        if (seller.email && seller.phone && application.location && application.businessType) {
            await this.lifecycleClient.provisionStore({
                userId: seller.userId,
                name: application.storeName || `${seller.firstName} ${seller.lastName}'s Store`,
                location: application.location,
                businessType: application.businessType,
                email: seller.email,
                phone: seller.phone,
            });
            storeProvisioning = "provisioned";
        } else if (seller.email && seller.phone) {
            storeProvisioning = "store_details_required";
        }

        return { ...application, activation: { role: "seller", storeProvisioning } };
    }

    async rejectApplication(applicationId: string, adminId: string, reason: string) {
        const trimmedReason = reason.trim();
        if (!trimmedReason) throw new SellerApplicationConflict("A rejection reason is required");
        const application = await this.sellerRepository.recordApplicationReview(
            applicationId,
            adminId,
            "rejected",
            trimmedReason,
        );
        if (!application) throw new SellerApplicationNotFound();
        return application;
    }
}
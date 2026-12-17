import { describe, expect, it, vi } from "vitest";
import { assertSellerDocumentPath } from "../src/service/seller-document-storage.service.js";
import { SellerService } from "../src/service/seller.service.js";
import type { SellerRepository } from "../src/repository/seller.repository.js";
import type { SellerDocumentStorageService } from "../src/service/seller-document-storage.service.js";
import type { SellerLifecycleClient } from "../src/client/seller-lifecycle.client.js";
import { requireAdminRole } from "../src/middleware/adminRole.js";

const userId = "8d61f39f-0c1a-4a2d-b627-4170953a00b0";
const applicationId = "4385bc7f-f0d0-41a1-9c70-9bcb14398810";

describe("seller KYC", () => {
    it("accepts only a Firebase object path in the authenticated seller's namespace", () => {
        expect(() => assertSellerDocumentPath(userId, `seller-kyc/${userId}/id-card.pdf`)).not.toThrow();
        expect(() => assertSellerDocumentPath(userId, "https://example.test/id-card.pdf")).toThrow();
        expect(() => assertSellerDocumentPath(userId, "seller-kyc/another-user/id-card.pdf")).toThrow();
        expect(() => assertSellerDocumentPath(userId, `seller-kyc/${userId}/../other.pdf`)).toThrow();
    });

    it("blocks non-admin roles from application review routes", async () => {
        const reply = {
            code: vi.fn().mockReturnThis(),
            send: vi.fn(),
        };
        await requireAdminRole(
            { headers: { "x-user-id": userId, "x-user-role": "seller" } } as any,
            reply as any,
        );

        expect(reply.code).toHaveBeenCalledWith(403);
    });

    it("verifies ownership before persisting a submitted application", async () => {
        const verifyOwnedDocument = vi.fn().mockResolvedValue(undefined);
        const create = vi.fn().mockResolvedValue({
            id: applicationId,
            status: "pending",
            createdAt: new Date(),
            verifiedAt: null,
            comments: null,
            storeName: "Example",
            location: "Antananarivo",
            businessType: "individual",
            taxId: null,
            registrationNumber: null,
            documents: [],
            approvedAt: null,
            approvedByAdminId: null,
            rejectionReason: null,
        });
        const repository = {
            findByUserId: vi.fn().mockResolvedValue(null),
            create,
        } as unknown as SellerRepository;
        const storage = { verifyOwnedDocument } as unknown as SellerDocumentStorageService;
        const service = new SellerService(
            repository,
            storage,
            {} as SellerLifecycleClient,
        );

        await service.submitApplication({
            userId,
            comments: "",
            store: {
                location: "Antananarivo",
                businessType: "individual",
                storeName: "Example",
                documents: [{ type: "identity", fileUrl: `seller-kyc/${userId}/id.pdf` }],
            },
        });

        expect(verifyOwnedDocument).toHaveBeenCalledWith(userId, `seller-kyc/${userId}/id.pdf`);
        expect(create).toHaveBeenCalledOnce();
    });

    it("does not approve until every required document is approved", async () => {
        const application = {
            id: applicationId,
            applicantUserId: userId,
            status: "pending",
            documents: [{ id: "document-id", status: "pending" }],
        };
        const repository = {
            findById: vi.fn().mockResolvedValue(application),
            recordApplicationReview: vi.fn(),
        } as unknown as SellerRepository;
        const lifecycle = {
            activateSeller: vi.fn(),
            provisionStore: vi.fn(),
        } as unknown as SellerLifecycleClient;
        const service = new SellerService(
            repository,
            {} as SellerDocumentStorageService,
            lifecycle,
        );

        await expect(service.approveApplication(applicationId, userId)).rejects.toThrow(
            "All verification documents must be approved first",
        );
        expect(repository.recordApplicationReview).not.toHaveBeenCalled();
        expect(lifecycle.activateSeller).not.toHaveBeenCalled();
    });

    it("records the decision and activates/provisions an approved seller", async () => {
        const application = {
            id: applicationId,
            applicantUserId: userId,
            status: "pending",
            storeName: "Example",
            location: "Antananarivo",
            businessType: "individual",
            documents: [{ id: "document-id", status: "approved" }],
        };
        const recordApplicationReview = vi.fn().mockResolvedValue({ ...application, status: "approved" });
        const repository = {
            findById: vi.fn().mockResolvedValue(application),
            recordApplicationReview,
        } as unknown as SellerRepository;
        const lifecycle = {
            activateSeller: vi.fn().mockResolvedValue({
                userId,
                firstName: "A",
                lastName: "Seller",
                email: "seller@example.test",
                phone: "+261340000000",
            }),
            provisionStore: vi.fn().mockResolvedValue({ id: "store-id", name: "Example", slug: "example" }),
        } as unknown as SellerLifecycleClient;
        const service = new SellerService(
            repository,
            {} as SellerDocumentStorageService,
            lifecycle,
        );

        const result = await service.approveApplication(applicationId, userId);

        expect(recordApplicationReview).toHaveBeenCalledWith(applicationId, userId, "approved", undefined);
        expect(lifecycle.activateSeller).toHaveBeenCalledWith(userId);
        expect(lifecycle.provisionStore).toHaveBeenCalledWith(expect.objectContaining({
            userId,
            businessType: "individual",
            email: "seller@example.test",
        }));
        expect(result.activation).toEqual({ role: "seller", storeProvisioning: "provisioned" });
    });
});

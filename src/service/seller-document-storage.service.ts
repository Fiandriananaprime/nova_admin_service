import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getStorage } from "firebase-admin/storage";
import { AppError } from "../errorHandler/AppError.js";

const bucketName = process.env["FIREBASE_STORAGE_BUCKET"];

export function assertSellerDocumentPath(userId: string, storagePath: string): void {
    if (
        !userId ||
        typeof storagePath !== "string" ||
        storagePath.length > 1024 ||
        storagePath.includes(":") ||
        storagePath.includes("?") ||
        storagePath.includes("#") ||
        storagePath.includes("\\") ||
        storagePath.startsWith("/") ||
        storagePath.split("/").some((part) => !part || part === "." || part === "..") ||
        !storagePath.startsWith(`seller-kyc/${userId}/`)
    ) {
        throw new AppError("INVALID_SELLER_DOCUMENT_PATH", 400, "Document must be a seller-owned Firebase Storage object path");
    }
}

function getBucket() {
    if (!bucketName) {
        throw new AppError("STORAGE_NOT_CONFIGURED", 503, "Seller document storage is not configured");
    }
    const app = getApps()[0] ?? initializeApp({
        credential: applicationDefault(),
        storageBucket: bucketName,
    });
    return getStorage(app).bucket(bucketName);
}

export class SellerDocumentStorageService {
    async verifyOwnedDocument(userId: string, storagePath: string): Promise<void> {
        assertSellerDocumentPath(userId, storagePath);

        try {
            const file = getBucket().file(storagePath);
            const [exists] = await file.exists();
            if (!exists) {
                throw new AppError("SELLER_DOCUMENT_NOT_FOUND", 400, "Seller document does not exist in Firebase Storage");
            }

            const [metadata] = await file.getMetadata();
            const ownerId = metadata.metadata?.["ownerId"];
            const contentType = metadata.contentType?.toLowerCase() ?? "";
            const size = Number(metadata.size);
            const allowedTypes = new Set([
                "image/jpeg",
                "image/png",
                "image/webp",
                "image/heic",
                "image/heif",
                "application/pdf",
            ]);

            if (ownerId !== userId) {
                throw new AppError("SELLER_DOCUMENT_OWNERSHIP_MISMATCH", 403, "Seller document ownership could not be verified");
            }
            if (
                !allowedTypes.has(contentType) ||
                !Number.isFinite(size) ||
                size <= 0 ||
                size > 10 * 1024 * 1024
            ) {
                throw new AppError("INVALID_SELLER_DOCUMENT", 400, "Seller document must be an image or PDF no larger than 10 MB");
            }
        } catch (error) {
            if (error instanceof AppError) throw error;
            throw new AppError("SELLER_DOCUMENT_STORAGE_ERROR", 503, "Could not verify the seller document in Firebase Storage");
        }
    }

    async createAdminReadUrl(userId: string, storagePath: string): Promise<string> {
        assertSellerDocumentPath(userId, storagePath);
        try {
            const [url] = await getBucket().file(storagePath).getSignedUrl({
                action: "read",
                expires: Date.now() + 5 * 60 * 1000,
                responseDisposition: "attachment",
            });
            return url;
        } catch {
            throw new AppError("SELLER_DOCUMENT_STORAGE_ERROR", 503, "Could not create a temporary seller document link");
        }
    }
}

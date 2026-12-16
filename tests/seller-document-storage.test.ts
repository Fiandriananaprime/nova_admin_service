import { beforeEach, describe, expect, it, vi } from "vitest";

const { bucketMock, fileMock, getAppsMock, initializeAppMock, getStorageMock, applicationDefaultMock } = vi.hoisted(() => {
  const file = {
    exists: vi.fn(),
    getMetadata: vi.fn(),
    getSignedUrl: vi.fn(),
  };
  const bucket = { file: vi.fn(() => file) };
  return {
    bucketMock: bucket,
    fileMock: file,
    getAppsMock: vi.fn(() => []),
    initializeAppMock: vi.fn(() => ({ name: "test-app" })),
    getStorageMock: vi.fn(() => ({ bucket: vi.fn(() => bucket) })),
    applicationDefaultMock: vi.fn(() => ({ credential: "default" })),
  };
});

vi.mock("firebase-admin/app", () => ({
  applicationDefault: applicationDefaultMock,
  getApps: getAppsMock,
  initializeApp: initializeAppMock,
}));
vi.mock("firebase-admin/storage", () => ({
  getStorage: getStorageMock,
}));

import {
  assertSellerDocumentPath,
  SellerDocumentStorageService,
} from "../src/service/seller-document-storage.service.js";

const userId = "8d61f39f-0c1a-4a2d-b627-4170953a00b0";
const documentPath = `seller-kyc/${userId}/id.pdf`;

beforeEach(() => {
  fileMock.exists.mockReset().mockResolvedValue([true]);
  fileMock.getMetadata.mockReset().mockResolvedValue([{
    metadata: { ownerId: userId },
    contentType: "application/pdf",
    size: "2048",
  }]);
  fileMock.getSignedUrl.mockReset().mockResolvedValue(["https://signed.example.test/id.pdf"]);
  bucketMock.file.mockClear();
  getAppsMock.mockClear();
  initializeAppMock.mockClear();
  getStorageMock.mockClear();
});

describe("assertSellerDocumentPath", () => {
  it("rejects traversal, empty segments, URL characters, and missing ownership", () => {
    const invalid = [
      [userId, ""],
      [userId, "/seller-kyc/" + userId + "/id.pdf"],
      [userId, `seller-kyc/${userId}/id.pdf?alt=media`],
      [userId, `seller-kyc/${userId}/id.pdf#fragment`],
      [userId, `seller-kyc/${userId}/id.pdf:1`],
      [userId, `seller-kyc/${userId}\\id.pdf`],
      [userId, `seller-kyc/${userId}//id.pdf`],
      [userId, `seller-kyc/${userId}/./id.pdf`],
      [userId, `seller-kyc/${userId}/../id.pdf`],
      [userId, `seller-kyc/${userId}/`],
      [userId, "seller-kyc/other/id.pdf"],
      ["", documentPath],
      [userId, `${documentPath}${"a".repeat(1025)}`],
    ];
    for (const [owner, path] of invalid) {
      expect(() => assertSellerDocumentPath(owner!, path), `${owner} ${path}`).toThrow();
    }
  });
});

describe("SellerDocumentStorageService", () => {
  it("verifies an owned PDF document with valid type and size", async () => {
    const service = new SellerDocumentStorageService();

    await expect(service.verifyOwnedDocument(userId, documentPath)).resolves.toBeUndefined();
    expect(bucketMock.file).toHaveBeenCalledWith(documentPath);
    expect(fileMock.exists).toHaveBeenCalledTimes(1);
    expect(fileMock.getMetadata).toHaveBeenCalledTimes(1);
  });

  it("rejects a path outside the seller namespace before calling storage", async () => {
    const service = new SellerDocumentStorageService();
    await expect(service.verifyOwnedDocument(userId, "https://evil.test/id.pdf")).rejects.toMatchObject({
      code: "INVALID_SELLER_DOCUMENT_PATH",
      statusCode: 400,
    });
    expect(bucketMock.file).not.toHaveBeenCalled();
  });

  it("rejects documents that do not exist", async () => {
    fileMock.exists.mockResolvedValue([false]);
    const service = new SellerDocumentStorageService();

    await expect(service.verifyOwnedDocument(userId, documentPath)).rejects.toMatchObject({
      code: "SELLER_DOCUMENT_NOT_FOUND",
      statusCode: 400,
    });
    expect(fileMock.getMetadata).not.toHaveBeenCalled();
  });

  it("rejects documents whose storage metadata owner does not match", async () => {
    fileMock.getMetadata.mockResolvedValue([{
      metadata: { ownerId: "another-user" },
      contentType: "application/pdf",
      size: "2048",
    }]);
    const service = new SellerDocumentStorageService();

    await expect(service.verifyOwnedDocument(userId, documentPath)).rejects.toMatchObject({
      code: "SELLER_DOCUMENT_OWNERSHIP_MISMATCH",
      statusCode: 403,
    });
  });

  it.each([
    ["text/html", "2048"],
    ["application/pdf", "0"],
    ["application/pdf", "10485761"],
    ["application/pdf", "unknown"],
  ])("rejects a document with content type %s and size %s", async (contentType, size) => {
    fileMock.getMetadata.mockResolvedValue([{
      metadata: { ownerId: userId },
      contentType,
      size,
    }]);
    const service = new SellerDocumentStorageService();

    await expect(service.verifyOwnedDocument(userId, documentPath)).rejects.toMatchObject({
      code: "INVALID_SELLER_DOCUMENT",
      statusCode: 400,
    });
  });

  it("maps unexpected storage failures to a 503 storage error", async () => {
    fileMock.exists.mockRejectedValue(new Error("network down"));
    const service = new SellerDocumentStorageService();

    await expect(service.verifyOwnedDocument(userId, documentPath)).rejects.toMatchObject({
      code: "SELLER_DOCUMENT_STORAGE_ERROR",
      statusCode: 503,
    });
  });

  it("creates short-lived admin read URLs and maps failures", async () => {
    const service = new SellerDocumentStorageService();
    const now = Date.now();

    await expect(service.createAdminReadUrl(userId, documentPath)).resolves.toBe(
      "https://signed.example.test/id.pdf",
    );
    const options = fileMock.getSignedUrl.mock.calls[0]![0];
    expect(options).toMatchObject({
      action: "read",
      responseDisposition: "attachment",
    });
    expect(options.expires).toBeGreaterThanOrEqual(now + 5 * 60 * 1000 - 1000);
    expect(options.expires).toBeLessThanOrEqual(Date.now() + 5 * 60 * 1000 + 1000);

    fileMock.getSignedUrl.mockRejectedValueOnce(new Error("signing failed"));
    await expect(service.createAdminReadUrl(userId, documentPath)).rejects.toMatchObject({
      code: "SELLER_DOCUMENT_STORAGE_ERROR",
      statusCode: 503,
    });

    await expect(service.createAdminReadUrl(userId, "seller-kyc/other/id.pdf")).rejects.toMatchObject({
      code: "INVALID_SELLER_DOCUMENT_PATH",
      statusCode: 400,
    });
  });
});

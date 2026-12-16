import { afterEach, describe, expect, it, vi } from "vitest";
import grpc from "@grpc/grpc-js";
import { createSellerGrpcService } from "../src/grpc/seller.service.js";

const previousToken = process.env["INTERNAL_SERVICE_TOKEN"];
const token = "grpc-test-internal-service-token-with-32-bytes";

afterEach(() => {
  if (previousToken === undefined) delete process.env["INTERNAL_SERVICE_TOKEN"];
  else process.env["INTERNAL_SERVICE_TOKEN"] = previousToken;
});

describe("Admin seller gRPC authentication", () => {
  it("rejects calls without the internal service token", async () => {
    delete process.env["INTERNAL_SERVICE_TOKEN"];
    const getApprovedBusinessDetails = vi.fn();
    const service = createSellerGrpcService({ getApprovedBusinessDetails } as any);
    const callback = vi.fn();

    await service.GetSellerBusinessDetails({
      metadata: new grpc.Metadata(),
      request: { sellerId: "seller-1" },
    }, callback);

    expect(callback).toHaveBeenCalledWith(expect.objectContaining({
      code: grpc.status.UNAUTHENTICATED,
    }));
    expect(getApprovedBusinessDetails).not.toHaveBeenCalled();
  });

  it("accepts valid internal metadata and returns only approved business details", async () => {
    process.env["INTERNAL_SERVICE_TOKEN"] = token;
    const getApprovedBusinessDetails = vi.fn().mockResolvedValue({
      businessType: "company",
      taxId: "TAX-123",
      registrationNumber: "REG-123",
    });
    const service = createSellerGrpcService({ getApprovedBusinessDetails } as any);
    const metadata = new grpc.Metadata();
    metadata.set("x-internal-service-token", token);
    const callback = vi.fn();

    await service.GetSellerBusinessDetails({
      metadata,
      request: { sellerId: "seller-1" },
    }, callback);

    expect(getApprovedBusinessDetails).toHaveBeenCalledWith("seller-1");
    expect(callback).toHaveBeenCalledWith(null, {
      businessType: "company",
      taxId: "TAX-123",
      registrationNumber: "REG-123",
    });
  });

  it("rejects a wrong token", async () => {
    process.env["INTERNAL_SERVICE_TOKEN"] = token;
    const getApprovedBusinessDetails = vi.fn();
    const service = createSellerGrpcService({ getApprovedBusinessDetails } as any);
    const metadata = new grpc.Metadata();
    metadata.set("x-internal-service-token", "wrong-token");
    const callback = vi.fn();

    await service.GetSellerBusinessDetails({
      metadata,
      request: { sellerId: "seller-1" },
    }, callback);

    expect(callback).toHaveBeenCalledWith(expect.objectContaining({
      code: grpc.status.UNAUTHENTICATED,
    }));
    expect(getApprovedBusinessDetails).not.toHaveBeenCalled();
  });
});

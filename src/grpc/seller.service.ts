import grpc from "@grpc/grpc-js";
import { timingSafeEqual } from "node:crypto";
import type { SellerRepository } from "../repository/seller.repository.js";

function hasValidInternalToken(call: any): boolean {
  const expectedToken = process.env["INTERNAL_SERVICE_TOKEN"];
  const suppliedValue = call.metadata?.get("x-internal-service-token")?.[0];

  if (!expectedToken || typeof suppliedValue !== "string") return false;

  const expected = Buffer.from(expectedToken, "utf8");
  const supplied = Buffer.from(suppliedValue, "utf8");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export const createSellerGrpcService = (sellerRepository: SellerRepository) => ({
  GetSellerBusinessDetails: async (call: any, callback: any) => {
    if (!hasValidInternalToken(call)) {
      return callback({
        code: grpc.status.UNAUTHENTICATED,
        details: "A valid internal service token is required",
      });
    }

    try {
      const sellerId = String(call.request.sellerId ?? "");
      if (!sellerId) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          details: "seller_id is required",
        });
      }

      const details = await sellerRepository.getApprovedBusinessDetails(sellerId);
      if (!details) {
        return callback({
          code: grpc.status.NOT_FOUND,
          details: "Approved seller application not found",
        });
      }

      return callback(null, {
        businessType: details.businessType ?? "",
        taxId: details.taxId ?? "",
        registrationNumber: details.registrationNumber ?? "",
      });
    } catch (error) {
      return callback({
        code: grpc.status.INTERNAL,
        details: error instanceof Error ? error.message : "Internal server error",
      });
    }
  },
});

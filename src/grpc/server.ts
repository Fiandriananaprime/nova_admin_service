import grpc from "@grpc/grpc-js";
import protoLoader from "@grpc/proto-loader";
import { createRequire } from "node:module";
import { SellerRepository } from "../repository/seller.repository.js";
import { createSellerGrpcService } from "./seller.service.js";

function createGrpcCredentials(): grpc.ServerCredentials {
  if (process.env["NODE_ENV"] !== "production") {
    return grpc.ServerCredentials.createInsecure();
  }

  const token = process.env["INTERNAL_SERVICE_TOKEN"] ?? "";
  if (Buffer.byteLength(token, "utf8") < 32) {
    throw new Error("INTERNAL_SERVICE_TOKEN must contain at least 32 bytes in production");
  }

  const certBase64 = process.env["GRPC_TLS_CERT_BASE64"] ?? "";
  const keyBase64 = process.env["GRPC_TLS_KEY_BASE64"] ?? "";
  if (!certBase64 || !keyBase64) {
    throw new Error("GRPC_TLS_CERT_BASE64 and GRPC_TLS_KEY_BASE64 are required in production");
  }

  const cert = Buffer.from(certBase64, "base64");
  const key = Buffer.from(keyBase64, "base64");
  if (!cert.length || !key.length) {
    throw new Error("The configured gRPC TLS certificate or private key is invalid");
  }

  return grpc.ServerCredentials.createSsl(null, [{
    cert_chain: cert,
    private_key: key,
  }]);
}

const require = createRequire(import.meta.url);

export const startGrpcServer = async () => {
  const protoPath = require.resolve("@Fiandriananaprime/nova_grpc/proto/seller.proto");
  const packageDefinition = await protoLoader.load(protoPath);
  const grpcObject = grpc.loadPackageDefinition(packageDefinition);
  const sellerPackage = grpcObject["seller"] as any;
  const server = new grpc.Server();

  server.addService(
    sellerPackage.SellerBusinessService.service,
    createSellerGrpcService(new SellerRepository()),
  );

  const port = Number(process.env["GRPC_PORT"]) || 50052;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("GRPC_PORT must be an integer between 1 and 65535");
  }

  const host = process.env["GRPC_BIND_ADDRESS"] || "0.0.0.0";
  const credentials = createGrpcCredentials();

  await new Promise<void>((resolve, reject) => {
    server.bindAsync(
      `${host}:${port}`,
      credentials,
      (error: Error | null) => {
        if (error) return reject(error);
        console.log(`Admin gRPC server running on ${host}:${port}`);
        resolve();
      },
    );
  });

  return server;
};

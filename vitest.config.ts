import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
    exclude: ["node_modules", "dist"],
    environment: "node",
    testTimeout: 15000,
    env: {
      FIREBASE_STORAGE_BUCKET: "novamarket-test.appspot.com",
      AUTH_SERVICE_URL: "http://auth.test",
      STORE_SERVICE_URL: "http://store.test",
      INTERNAL_SERVICE_TOKEN: "admin-test-internal-service-token-with-more-than-32-bytes",
    },
  },
});

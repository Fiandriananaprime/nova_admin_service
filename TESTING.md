# TESTING — nova_admin_service

## Stack and scope
- TypeScript / Fastify 5 / Prisma / gRPC / Firebase Storage, Vitest 5.
- Tests cover seller KYC workflow, document storage path/ownership/type checks, admin accounts, seller gRPC auth, internal boundaries, audit logs, platform events (filters, metadata sanitization, SSE controller), platform settings/commission endpoint, admin HTTP clients, controllers, and full Fastify route composition.
- Verified on 2026-12-16: `npx vitest run` -> **11 files, 85 tests passed**; `npm run build` passes.

## Commands
```bash
npm ci
npx vitest run
npm run build
```

## Test inventory
| File | Coverage |
| --- | --- |
| `tests/admin-services.test.ts` (new) | SellerService full KYC lifecycle (list/my/submit/detail/document review/approve/reject/activation outcomes), AdminAccountsService, AuditLogService, PlatformSettingsService, PlatformEventService filtering/sanitization/limits. |
| `tests/admin-clients-controllers.test.ts` (new) | `AdminAccountsClient`, `SellerLifecycleClient` HTTP contracts/errors; Seller/AuditLogs/PlatformEvents/PlatformSettings/AdminAccounts controllers including SSE controller timers/cleanup. |
| `tests/admin-routes-full.test.ts` (new) | Full `routes(app)` composition through mocked Prisma/fetch: all route registrations, token/role boundaries, audit/platform-event/settings/seller/accounts endpoints, approval activation/provisioning cross-service flow. |
| `tests/seller-document-storage.test.ts` (new) | Firebase path validation, exists/owner/content-type/size checks, signed URL creation, storage failure mapping. |
| `tests/admin-accounts.test.ts` (existing) | Role checks for administrator invitations. |
| `tests/grpc-auth.test.ts` (existing) | Seller gRPC internal token and approved business details exposure. |
| `tests/internal-boundary.test.ts` (existing) | Gateway internal token/admin role boundary and internal seller application route. |
| `tests/internal-service-auth.test.ts` (existing) | Internal auth middleware token/probe behavior. |
| `tests/seller-kyc.test.ts` (existing) | KYC path ownership, role guard, submit/approve rules. |
| `src/middleware/adminRole.test.ts` (existing) | Admin role predicate. |
| `src/routes/admin.route.test.ts` (existing) | 501 not-implemented response contract. |

## Endpoint map covered
- Admin: `/api/admin/dashboard`, `/top-sellers`, `/reports/overview`, `/reports/orders` (501); `/api/admin/audit-logs`, `/audit-logs/:id`; `/api/admin/platform-settings` GET/PATCH; `/api/admin/admins` GET/POST, `/admins/:id` GET/PATCH; `/api/admin/sellers/applications` GET, `/:id` GET/PATCH, `/:id/documents/:documentId` PATCH, `/:id/approve` POST, `/:id/reject` POST; `/api/admin/events`, `/events/:id`, `/events/stream`.
- Internal: `/internal/seller-applications` GET/POST; `/internal/platform-events` POST; `/internal/audit-logs` POST; `/internal/platform-settings/commission` GET; seller gRPC `GetSellerBusinessDetails`.
- Gateway auth applies globally via `internalServiceAuth`; admin role applies to admin routes; all verified.

## Environment and test configuration
- `vitest.config.ts` sets test-only `FIREBASE_STORAGE_BUCKET`, `AUTH_SERVICE_URL`, `STORE_SERVICE_URL`, and `INTERNAL_SERVICE_TOKEN` (>=32 bytes), excludes `dist`.
- Prisma, Firebase Admin SDK, and `fetch` are mocked; no real database, storage bucket, gRPC server, or auth/store service is called.

## Source fix made while adding tests (real `dev` bug)
- `src/controller/sellers.controller.ts`: `getAllApplication` now parses `page`/`limit` query strings into positive integers (positive fallback, limit capped at 100) before computing pagination. Previously Fastify query strings leaked into `meta.page`/`meta.limit` and pagination math as strings.

## Known gaps and limitations
- No live Prisma/PostgreSQL, Firebase Storage, gRPC, or downstream HTTP integration; mocks assert request contracts.
- The full route composition test does not boot `src/app.ts` side effects (metrics/ready DB checks) but registers the same `routes(app)` with a mocked Prisma module and global internal auth hook.
- `GET /api/admin/events/:id` and `/events/stream` rely on the global `onRequest` internal auth plus route admin-role guard rather than route-local internal auth; tests verify the composed behavior.
- SSE route is tested at controller level with fake timers rather than through an open HTTP connection.
- UI is out of scope.

## Coverage method
- No enforced threshold; `npx vitest run --coverage` after adding the coverage provider package.

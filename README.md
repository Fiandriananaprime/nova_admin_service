# NovaMarket Admin Service

Platform administration service for NovaMarket, built with Node.js, TypeScript, Fastify, Prisma, PostgreSQL, and gRPC.

## Core responsibilities

- Seller onboarding and KYC application management.
- Review identity and business documents; approve or reject seller applications with audit information.
- Provide approved seller/business details to trusted internal services through gRPC.
- Manage platform-wide configuration and administrative settings.
- Record administrative actions and platform event/audit history.

## Additional backend features

- Seller lifecycle, seller-account, and KYC document workflows.
- Administrative account and role-protected management routes.
- Internal platform settings read/update operations.
- Platform event ingestion and audit-log ingestion.
- Seller/business gRPC lookup secured with the shared internal service token.
- Production gRPC TLS configuration and regression tests for HTTP and gRPC authentication boundaries.

Auth credentials and user identities are owned by the Auth/User services. Cross-service identifiers are UUID scalars; this service owns the administration domain.

## API areas

Seller applications and documents, internal seller/business lookup, platform settings, administrative accounts, and audit/event ingestion. Exact paths, methods, role checks, and schemas are defined in `src/route.ts`, `src/routes/`, and `src/controller/`.

## Requirements

- Node.js 22+, npm, and PostgreSQL.

## Local development

```bash
npm ci
cp .env.example .env
npx prisma generate
npm run dev
```

## Build and tests

```bash
npm run build
npm run test:run
npx prisma migrate deploy
npm start
```

## Configuration and security

Set `DATABASE_URL`, `PORT`, `SERVICE_VERSION`, `GIT_COMMIT`, and a high-entropy `INTERNAL_SERVICE_TOKEN`. Provision `GRPC_TLS_CERT_BASE64` and `GRPC_TLS_KEY_BASE64` as production secrets. Clients must trust the server certificate and send the shared token as gRPC metadata.

All `/api/admin/*` requests require the internal service token before administrator-role authorization. Internal HTTP and gRPC endpoints also require service authentication. Keep this service and its gRPC listener private; network isolation is required in addition to application authentication. Never commit credentials or keys.

## CI

GitHub Actions installs private npm dependencies, generates Prisma Client, compiles TypeScript, and runs Vitest. CI needs read access to the private NovaMarket npm packages.

## Shared contracts

- `@Fiandriananaprime/nova_api_type` is pinned to exact version `2.0.1`.
- `@Fiandriananaprime/nova_grpc` is pinned to exact version `0.6.1`; canonical protobuf contracts live in `nova_grpc/proto`.
- Unimplemented routes return `501` with code `NOT_IMPLEMENTED`.
- Verify with `npm test -- --run` and `npm run build`.

# NovaMarket Admin Service

![Node.js 22](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![Fastify 5](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white) ![Prisma 7](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white) ![gRPC](https://img.shields.io/badge/gRPC-244C5A?logo=grpc&logoColor=white)

Platform administration service for NovaMarket, built with Node.js, TypeScript, Fastify, Prisma, and PostgreSQL.

## Responsibilities

- Seller onboarding and KYC application management.
- Review identity and business documents; approve or reject seller applications with audit information.
- Provide approved seller/business details to trusted internal services through gRPC.
- Manage platform-wide configuration and administrative settings.
- Record administrative actions and platform event/audit history.

Auth credentials and user identities are owned by the Auth/User services. Cross-service identifiers are UUID scalars; this service owns the administration domain.

## API areas

Seller applications and documents, internal seller/business lookup, platform settings, and administrative audit/event ingestion. Exact paths, methods, role checks, and schemas are defined in `src/route.ts`, `src/routes/`, and `src/controller/`.

## Requirements

- Node.js 22+
- npm
- PostgreSQL

## Local development

```bash
npm ci
cp .env.example .env
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

Build, test, and production migrations:

```bash
npm run build
npm run test:run
npm run prisma:deploy
npm start
```

Set the HTTP port with `PORT`.

## Configuration

Set `DATABASE_URL`, `PORT`, `SERVICE_VERSION`, `GIT_COMMIT`, and a high-entropy `INTERNAL_SERVICE_TOKEN`. Provision production gRPC TLS certificates and private keys as secrets. Never commit credentials or keys.

## Project layout

- `src/routes/` and `src/controller/`: administration HTTP API.
- `src/grpc/`: internal seller/business lookup.
- `src/middleware/`: service authentication and request guards.
- `src/repository/`: persistence.
- `prisma/`: schema and migrations.

## Security

Keep this service private behind the Gateway and trusted internal network. Protect internal endpoints with service authentication, enforce role-based authorization for administrative mutations, and retain audit records for sensitive actions.

## CI

GitHub Actions installs private npm dependencies, generates Prisma Client, compiles TypeScript, and runs Vitest. CI needs read access to the NovaMarket private npm packages.

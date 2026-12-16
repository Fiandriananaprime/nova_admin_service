# nova_admin_service
Admin microservice for NovaMarket, responsible for platform administration, user and service management, moderation, monitoring, and administrative operations within the NovaMarket ecosystem. Built as part of the NovaMarket microservices architecture.


## Internal service security

- All `/api/admin/*` requests require the shared `INTERNAL_SERVICE_TOKEN` header before administrator-role authorization. The API Gateway must strip any client-supplied value and inject its own token when proxying to this service.
- Internal HTTP endpoints use the same token. The dedicated `x-internal-service-token` header takes precedence over an end-user `Authorization: Bearer` header.
- Seller business gRPC calls require `x-internal-service-token` metadata. In production, configure `GRPC_TLS_CERT_BASE64` and `GRPC_TLS_KEY_BASE64`; the server refuses to start with insecure gRPC credentials. Clients must connect using TLS and send the shared token as metadata.
- Restrict the gRPC listener and the service's private API ingress to the private service network in the hosting platform. The application-level token is not a substitute for a private network boundary.

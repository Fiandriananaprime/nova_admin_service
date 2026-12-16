import { AppError } from "../errorHandler/AppError.js";

export type ActivatedSeller = {
    userId: string;
    firstName: string;
    lastName: string;
    email: string | null;
    phone: string | null;
};

type StoreProvisioningInput = {
    userId: string;
    name: string;
    location: string;
    businessType: "individual" | "company";
    email: string;
    phone: string;
};

async function postInternal<T>(
    baseUrl: string | undefined,
    path: string,
    token: string | undefined,
    body: unknown,
    operation: string,
): Promise<T> {
    if (!baseUrl || !token) {
        throw new AppError("SELLER_ACTIVATION_NOT_CONFIGURED", 503, "Seller activation service configuration is incomplete");
    }

    let response: Response;
    try {
        response = await fetch(`${baseUrl.replace(/\/$/, "")}${path}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "x-internal-service-token": token,
            },
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(5000),
        });
    } catch {
        throw new AppError("SELLER_ACTIVATION_UNAVAILABLE", 503, `Could not reach the service while ${operation}`);
    }

    if (!response.ok) {
        throw new AppError("SELLER_ACTIVATION_FAILED", 503, `The service rejected the request while ${operation}`);
    }
    return response.json() as Promise<T>;
}

export class SellerLifecycleClient {
    constructor(
        private readonly authServiceUrl = process.env["AUTH_SERVICE_URL"],
        private readonly storeServiceUrl = process.env["STORE_SERVICE_URL"],
        private readonly internalToken = process.env["INTERNAL_SERVICE_TOKEN"],
    ) {}

    activateSeller(userId: string): Promise<ActivatedSeller> {
        return postInternal<ActivatedSeller>(
            this.authServiceUrl,
            `/internal/users/${encodeURIComponent(userId)}/seller-role`,
            this.internalToken,
            {},
            "activating the seller account",
        );
    }

    provisionStore(input: StoreProvisioningInput): Promise<{ id: string; name: string; slug: string }> {
        return postInternal(
            this.storeServiceUrl,
            "/internal/seller-provisioning/stores",
            this.internalToken,
            input,
            "provisioning the seller's store",
        );
    }
}

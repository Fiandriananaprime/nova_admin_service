export type { SellerApplication,PaginationMeta } from "@Fiandriananaprime/nova_api_type"


export type GetApplicationQuery = {
    page: number,
    limit: number,
    status?: "pending" | "approved" | "rejected"
}

export type createVerificationDocument = {
    type : "identity" | "business_registration" | "tax_document" | "bank_account",
    // Despite the legacy field name, this must be an owned Firebase Storage object path.
    fileUrl: string,
}

export type store = {
    location: string,
    storeName?: string,
    name?: string,
    businessType: "individual" | "company",
    taxId?: string,
    registrationNumber?: string,
    documents?: createVerificationDocument[]
}

export type createSellerApplication = {
    userId:string,
    comments?:string,
    store: store,
    documents?: createVerificationDocument[],
}

export type CreateSellerApplicationBody = Omit<createSellerApplication, "userId">;

export type SellerDocumentDecision = {
    status: "approved" | "rejected";
    reason?: string;
};

export type SellerApplicationDecision = {
    reason?: string;
};

export type SellerApplicationDecisionBody = {
    status: "approved" | "rejected";
    reason?: string;
};
import { AppError } from "./AppError.js";

export class UserAlreadyApplied extends AppError {
    constructor(){
        super(
            "USER_ALREADY_APPLIED",
            409,
            "User has already Applied"
        )
    }
}

export class SellerApplicationNotFound extends AppError {
    constructor() {
        super("SELLER_APPLICATION_NOT_FOUND", 404, "Seller application not found");
    }
}

export class SellerApplicationConflict extends AppError {
    constructor(message: string) {
        super("SELLER_APPLICATION_CONFLICT", 409, message);
    }
}
export type GetAllUsersQuery = {
    search?: string;
    status?: UserStatus;
    role?: UserRole;
    page: number;
    limit: number;
}
export type UserStatus = "active" |  "suspended" ;
export type UserRole = "admin" | "seller" | "buyer" ;
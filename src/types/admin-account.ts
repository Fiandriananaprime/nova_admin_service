export type AdminAccountRole = "super_admin" | "admin" | "moderator" | "delivery";
export type InvitableAdminRole = Exclude<AdminAccountRole, "super_admin">;
export type AdminAccountStatus = "active" | "suspended";

export type AdminAccountQuery = {
  search?: string;
  adminRole?: AdminAccountRole;
  status?: AdminAccountStatus;
  page?: number;
  limit?: number;
};

export type CreateAdminAccountRequest = {
  firstName: string;
  lastName: string;
  email: string;
  adminRole: InvitableAdminRole;
};

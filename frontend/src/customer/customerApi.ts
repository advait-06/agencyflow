import { apiRequest } from "@/lib/api";
import type { OrderConfirmation } from "@/lib/types";
import type { CustomerOrderPage, CustomerSession } from "./types";

export interface RegisterBody {
  shop_name: string;
  owner_name: string;
  mobile: string;
  email: string | null;
  password: string;
  confirm_password: string;
}

/** Customer sign-in, profile and own-order calls. Cookies are sent automatically. */
export const customerApi = {
  session: (signal?: AbortSignal) => apiRequest<CustomerSession>("GET", "/api/customer/session", { signal }),
  register: (body: RegisterBody) => apiRequest<CustomerSession>("POST", "/api/customer/register", { body }),
  login: (mobile: string, password: string) =>
    apiRequest<CustomerSession>("POST", "/api/customer/login", { body: { mobile, password } }),
  logout: (csrf: string) => apiRequest<{ logged_out: boolean }>("POST", "/api/customer/logout", { csrf }),
  updateProfile: (csrf: string, body: { owner_name?: string; shop_name?: string; email?: string }) =>
    apiRequest<CustomerSession["profile"]>("PATCH", "/api/customer/profile", { csrf, body }),
  changePassword: (csrf: string, body: { current_password: string; new_password: string; confirm_password: string }) =>
    apiRequest<{ ok: boolean; other_sessions_revoked: number }>("POST", "/api/customer/password", { csrf, body }),
  orders: (params: { limit?: number; offset?: number } = {}, signal?: AbortSignal) =>
    apiRequest<CustomerOrderPage>("GET", "/api/customer/orders", { params, signal }),
  order: (id: string, signal?: AbortSignal) =>
    apiRequest<OrderConfirmation>("GET", `/api/customer/orders/${encodeURIComponent(id)}`, { signal }),
};

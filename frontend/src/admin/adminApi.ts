import { apiRequest } from "@/lib/api";
import type {
  AgencyRow,
  BrandRow,
  CategoryRow,
  DatabaseStatus,
  PriceHistoryRow,
  ProductInput,
  ProductRow,
  VariantInput,
  VariantListRow,
  VariantRow,
  AdminCustomerDetail,
  AdminCustomerPage,
  AdminNotification,
  AdminOrderDetail,
  AdminOrderPage,
  AdminUser,
  NotificationPage,
  Overview,
  OrderStatus,
} from "./types";

type Params = Record<string, string | number | boolean | undefined>;

/**
 * Every admin call. Authentication is the HTTP-only session cookie; `csrf` is the per-session
 * token from the server, sent in a header on changes. Nothing here reads or stores a credential.
 */
export const adminApi = {
  setTotalVisibility: (csrf: string, enabled: boolean) =>
    apiRequest<{ show_order_total: boolean }>("PATCH", "/api/admin/settings/order-total", { csrf, body: { show_order_total: enabled } }),
  login: (email: string, password: string, signal?: AbortSignal,seller?:string) =>
    apiRequest<{ user: AdminUser; csrf_token: string; expires_at: string }>("POST", "/api/admin/login", { body: { email, password,seller }, signal }),
  session: (signal?: AbortSignal) =>
    apiRequest<{ authenticated: boolean; role: string; user: AdminUser; csrf_token: string }>("GET", "/api/admin/session", { signal }),
  logout: (csrf: string) => apiRequest<{ logged_out: boolean }>("POST", "/api/admin/logout", { csrf }),
  overview: (csrf: string | null, signal?: AbortSignal) => apiRequest<Overview>("GET", "/api/admin/overview", { csrf, signal }),
  orders: (csrf: string | null, params: Params, signal?: AbortSignal) =>
    apiRequest<AdminOrderPage>("GET", "/api/admin/orders", { csrf, params, signal }),
  order: (csrf: string | null, id: string, signal?: AbortSignal) =>
    apiRequest<AdminOrderDetail>("GET", `/api/admin/orders/${encodeURIComponent(id)}`, { csrf, signal }),
  changeStatus: (csrf: string, id: string, status: OrderStatus, note?: string) =>
    apiRequest<AdminOrderDetail>("PATCH", `/api/admin/orders/${encodeURIComponent(id)}/status`, {
      csrf,
      body: { status, note: note?.trim() ? note.trim() : null },
    }),
  customers: (csrf: string | null, params: Params, signal?: AbortSignal) =>
    apiRequest<AdminCustomerPage>("GET", "/api/admin/customers", { csrf, params, signal }),
  customer: (csrf: string | null, id: string, signal?: AbortSignal) =>
    apiRequest<AdminCustomerDetail>("GET", `/api/admin/customers/${encodeURIComponent(id)}`, { csrf, signal }),
  notifications: (csrf: string | null, signal?: AbortSignal) =>
    apiRequest<NotificationPage>("GET", "/api/admin/notifications", { csrf, params: { limit: 20 }, signal }),
  markRead: (csrf: string, id: string) =>
    apiRequest<AdminNotification>("POST", `/api/admin/notifications/${encodeURIComponent(id)}/read`, { csrf }),
  markAllRead: (csrf: string) => apiRequest<{ marked: number }>("POST", "/api/admin/notifications/read-all", { csrf }),
  report: <T,>(csrf: string | null, name: string, params: Params, signal?: AbortSignal) =>
    apiRequest<T>("GET", `/api/admin/reports/${name}`, { csrf, params, signal }),

  // ---- catalogue management ----
  agencies: (csrf: string | null, params: Params = {}, signal?: AbortSignal) =>
    apiRequest<AgencyRow[]>("GET", "/api/admin/agencies", { csrf, params, signal }),
  createAgency: (csrf: string, body: Partial<AgencyRow> & { name: string }) =>
    apiRequest<AgencyRow>("POST", "/api/admin/agencies", { csrf, body }),
  updateAgency: (csrf: string, id: string, body: Partial<AgencyRow>) =>
    apiRequest<AgencyRow>("PATCH", `/api/admin/agencies/${id}`, { csrf, body }),
  deleteAgency: (csrf: string, id: string) => apiRequest<void>("DELETE", `/api/admin/agencies/${id}`, { csrf }),
  brands: (csrf: string | null, params: Params = {}, signal?: AbortSignal) =>
    apiRequest<BrandRow[]>("GET", "/api/admin/brands", { csrf, params, signal }),
  createBrand: (csrf: string, body: { agency_id: string; name: string; description?: string | null; is_active?: boolean }) =>
    apiRequest<BrandRow>("POST", "/api/admin/brands", { csrf, body }),
  updateBrand: (csrf: string, id: string, body: Partial<BrandRow>) =>
    apiRequest<BrandRow>("PATCH", `/api/admin/brands/${id}`, { csrf, body }),
  deleteBrand: (csrf: string, id: string) => apiRequest<void>("DELETE", `/api/admin/brands/${id}`, { csrf }),
  categories: (csrf: string | null, params: Params = {}, signal?: AbortSignal) =>
    apiRequest<CategoryRow[]>("GET", "/api/admin/categories", { csrf, params, signal }),
  createCategory: (csrf: string, body: { name: string; description?: string | null; parent_id?: string | null; sort_order?: number; is_active?: boolean }) =>
    apiRequest<CategoryRow>("POST", "/api/admin/categories", { csrf, body }),
  updateCategory: (csrf: string, id: string, body: Partial<CategoryRow> & { parent_id?: string | null }) =>
    apiRequest<CategoryRow>("PATCH", `/api/admin/categories/${id}`, { csrf, body }),
  deleteCategory: (csrf: string, id: string) => apiRequest<void>("DELETE", `/api/admin/categories/${id}`, { csrf }),
  products: (csrf: string | null, params: Params, signal?: AbortSignal) =>
    apiRequest<{ items: ProductRow[]; total: number; limit: number; offset: number }>("GET", "/api/admin/products", { csrf, params, signal }),
  product: (csrf: string | null, id: string, signal?: AbortSignal) =>
    apiRequest<ProductRow & { variants: VariantRow[] }>("GET", `/api/admin/products/${id}`, { csrf, signal }),
  createProduct: (csrf: string, body: ProductInput) =>
    apiRequest<ProductRow & { variants: VariantRow[] }>("POST", "/api/admin/products", { csrf, body }),
  updateProduct: (csrf: string, id: string, body: Partial<ProductInput>) =>
    apiRequest<ProductRow & { variants: VariantRow[] }>("PATCH", `/api/admin/products/${id}`, { csrf, body }),
  deleteProduct: (csrf: string, id: string) => apiRequest<void>("DELETE", `/api/admin/products/${id}`, { csrf }),
  createVariant: (csrf: string, productId: string, body: VariantInput) =>
    apiRequest<VariantRow>("POST", `/api/admin/products/${productId}/variants`, { csrf, body }),
  updateVariant: (csrf: string, id: string, body: Partial<VariantInput>) =>
    apiRequest<VariantRow>("PATCH", `/api/admin/variants/${id}`, { csrf, body }),
  deleteVariant: (csrf: string, id: string) => apiRequest<void>("DELETE", `/api/admin/variants/${id}`, { csrf }),
  allVariants: (csrf: string | null, params: Params, signal?: AbortSignal) =>
    apiRequest<{ items: VariantListRow[]; total: number; limit: number; offset: number }>("GET", "/api/admin/variants", { csrf, params, signal }),
  priceHistory: (csrf: string | null, variantId: string, signal?: AbortSignal) =>
    apiRequest<PriceHistoryRow[]>("GET", `/api/admin/variants/${variantId}/price-history`, { csrf, signal }),
  setCustomerAccount: (csrf: string, customerId: string, isActive: boolean) =>
    apiRequest<{ is_active: boolean }>("PATCH", `/api/admin/customers/${customerId}/account`, { csrf, body: { is_active: isActive } }),
  checkImage: (csrf: string, url: string) =>
    apiRequest<{ url: string; valid: boolean; reason: string | null }>("POST", "/api/admin/images/check", { csrf, body: { url } }),

  // ---- administrator accounts (super admin) ----
  users: (csrf: string | null, params: Params = {}, signal?: AbortSignal) =>
    apiRequest<AdminUser[]>("GET", "/api/admin/users", { csrf, params, signal }),
  createUser: (csrf: string, body: { email: string; display_name: string; password: string; role: "super_admin" | "admin" }) =>
    apiRequest<AdminUser>("POST", "/api/admin/users", { csrf, body }),
  updateUser: (csrf: string, id: string, body: { display_name?: string; role?: "super_admin" | "admin"; is_active?: boolean }) =>
    apiRequest<AdminUser>("PATCH", `/api/admin/users/${id}`, { csrf, body }),
  setUserPassword: (csrf: string, id: string, password: string) =>
    apiRequest<AdminUser>("POST", `/api/admin/users/${id}/set-password`, { csrf, body: { password, confirm_password: password } }),
  revokeUserSessions: (csrf: string, id: string) => apiRequest<{ revoked: number }>("POST", `/api/admin/users/${id}/revoke-sessions`, { csrf }),

  // ---- own account and database (settings / database pages) ----
  changeOwnPassword: (csrf: string, body: { current_password: string; new_password: string; confirm_password: string }) =>
    apiRequest<{ ok: boolean; other_sessions_revoked: number }>("POST", "/api/admin/me/password", { csrf, body }),
  databaseStatus: (csrf: string | null, signal?: AbortSignal) =>
    apiRequest<DatabaseStatus>("GET", "/api/admin/database/status", { csrf, signal }),
  revokeOwnSessions: (csrf: string) => apiRequest<{ revoked: number }>("POST", "/api/admin/me/sessions/revoke-all", { csrf }),
  purgeExpiredSessions: (csrf: string) => apiRequest<{ removed: number }>("POST", "/api/admin/database/purge-expired-sessions", { csrf }),
};

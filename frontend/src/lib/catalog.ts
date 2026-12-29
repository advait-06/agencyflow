import { apiGet, apiRequest } from "./api";
import type {
  CatalogAgency,
  CatalogAgencyDetail,
  CatalogBrand,
  CatalogCategory,
  CatalogProductDetail,
  OrderConfirmation,
  OrderSubmitRequest,
  ProductPage,
  ProductQuery,
  StoreConfig,
} from "./types";

/** Every public catalogue and ordering call the storefront makes. */
export const catalog = {
  config: (signal?: AbortSignal) => apiGet<StoreConfig>("/api/catalog/config", undefined, signal),
  agencies: (signal?: AbortSignal) => apiGet<CatalogAgency[]>("/api/catalog/agencies", undefined, signal),
  agency: (slug: string, signal?: AbortSignal) =>
    apiGet<CatalogAgencyDetail>(`/api/catalog/agencies/${encodeURIComponent(slug)}`, undefined, signal),
  categories: (signal?: AbortSignal) => apiGet<CatalogCategory[]>("/api/catalog/categories", undefined, signal),
  brands: (agencySlug?: string, signal?: AbortSignal) =>
    apiGet<CatalogBrand[]>("/api/catalog/brands", { agency_slug: agencySlug }, signal),
  products: (query: ProductQuery, signal?: AbortSignal) =>
    apiGet<ProductPage>("/api/catalog/products", { ...query }, signal),
  product: (id: string, signal?: AbortSignal) =>
    apiGet<CatalogProductDetail>(`/api/catalog/products/${encodeURIComponent(id)}`, undefined, signal),
  /** `csrf` is sent only by a signed-in customer, and the server then checks it. Guests send none. */
  submitOrder: (body: OrderSubmitRequest, signal?: AbortSignal, csrf?: string) =>
    apiRequest<OrderConfirmation>("POST", "/api/orders", { body, signal, csrf: csrf ?? null }),
  lookupOrder: (orderNumber: string, mobile: string, signal?: AbortSignal) =>
    apiGet<OrderConfirmation>("/api/orders/lookup", { order_number: orderNumber, mobile }, signal),
};

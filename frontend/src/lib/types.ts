// Shapes returned by the FastAPI public endpoints (backend/app/public_schemas.py).
// Money is always a decimal string such as "1200.00". Order totals are optional.

export interface Seller {slug:string;name:string;address:string;show_order_total:boolean}
export interface StoreConfig {
 sellers?:Seller[];
  show_order_total?: boolean;
  store_name: string;
  platform_name: string;
  currency: string;
  whatsapp_number: string | null;
  /** False until an SMS, WhatsApp or e-mail provider is configured. The UI hides the reset link. */
  password_reset_available: boolean;
}

export interface AgencyRef {
  id: string;
  slug: string;
  name: string;
  logo_url: string | null;
}

export interface CatalogAgency {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  product_count: number;
}

export interface CatalogBrand {
  id: string;
  agency_id: string;
  agency_slug: string;
  agency_name: string;
  name: string;
  logo_url: string | null;
  product_count: number;
}

export interface CatalogSubcategory {
  id: string;
  slug: string;
  name: string;
  product_count: number;
}

export interface CatalogCategory {
  id: string;
  slug: string;
  name: string;
  product_count: number;
  subcategories: CatalogSubcategory[];
}

export interface CatalogAgencyDetail extends CatalogAgency {
  brands: CatalogBrand[];
  categories: CatalogCategory[];
}

export interface CatalogVariant {
  stock?:number; offer?:import('./offers').Offer|null;
  id: string;
  name: string;
  sell_as: string;
  pack_contents: string;
  unit_price: string;
  image_url: string | null;
  is_available: boolean;
}

export interface CatalogProduct {
 seller?:Seller;
  id: string;
  name: string;
  image_url: string | null;
  is_available: boolean;
  is_featured: boolean;
  created_at: string;
  agency: AgencyRef;
  brand: { id: string; name: string } | null;
  category: { id: string; slug: string; name: string };
  subcategory: { id: string; slug: string; name: string } | null;
  variants: CatalogVariant[];
}

export interface CatalogProductDetail extends CatalogProduct {
  description: string | null;
}

export interface ProductPage {
  items: CatalogProduct[];
  total: number;
  limit: number;
  offset: number;
}

export interface ProductQuery {
 seller?:string;
  q?: string;
  agency_slug?: string;
  category_slug?: string;
  subcategory_slug?: string;
  brand_id?: string;
  featured?: boolean;
  in_stock?: boolean;
  sort?: "newest" | "name";
  limit?: number;
  offset?: number;
}

export interface OrderItemRequest {
  scheme?:string;
  variant_id: string;
  quantity: number;
}

export interface OrderSubmitRequest {
 seller?:string;
  shop_name: string;
  mobile: string;
  client_request_id: string;
  items: OrderItemRequest[];
}

export interface OrderLine {
  product_name: string;
  brand_name: string | null;
  agency_name: string;
  variant_name: string;
  sell_as: string;
  pack_contents: string;
  quantity: number;
}

export interface OrderConfirmation {
  order_total?: string;
  order_number: string;
  status: string;
  created_at: string;
  shop_name: string;
  item_count: number;
  total_units: number;
  items: OrderLine[];
}

/** One line in the customer's cart. Quantity counts complete selling units. */
export interface CartLine {
 seller?:Seller;
  stock?:number; offer?:import('./offers').Offer|null;
  variantId: string;
  productId: string;
  productName: string;
  brandName: string | null;
  agencyId: string;
  agencyName: string;
  agencySlug: string;
  variantName: string;
  sellAs: string;
  packContents: string;
  unitPrice: string;
  imageUrl: string | null;
  quantity: number;
}

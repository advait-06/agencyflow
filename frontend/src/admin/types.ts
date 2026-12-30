// Admin-only shapes. These carry internal money values and must never reach the storefront.

export type OrderStatus = "pending" | "confirmed" | "dispatched" | "completed" | "cancelled";

export interface AdminOrderSummary {
  id: string;
  order_number: string;
  shop_name: string;
  mobile: string;
  status: OrderStatus;
  item_count: number;
  total_units: number;
  internal_value: string;
  created_at: string;
}

export interface AdminOrderPage {
  items: AdminOrderSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminOrderLine {
  id: string;
  agency_id: string;
  agency_name: string;
  product_id: string;
  product_name: string;
  brand_name: string | null;
  variant_id: string;
  variant_name: string;
  sell_as: string;
  pack_contents: string;
  gst_rate?: string;
  unit_price: string;
  quantity: number;
  line_amount: string;
}

export interface AdminStatusEvent {
  id: number;
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  note: string | null;
  changed_by: string;
  changed_at: string;
}

export interface AdminOrderDetail extends AdminOrderSummary {
  customer_id: string;
  items: AdminOrderLine[];
  events: AdminStatusEvent[];
  next_statuses: OrderStatus[];
}

export interface Overview {
  timezone: string;
  total_orders: number;
  orders_today: number;
  pending: number;
  confirmed: number;
  dispatched: number;
  completed: number;
  cancelled: number;
  active_sales_value: string;
  active_sales_note: string;
}

export interface AdminCustomerSummary {
  id: string;
  shop_name: string;
  mobile: string;
  active_order_count: number;
  cancelled_count: number;
  active_units: number;
  active_value: string;
  first_order_at: string | null;
  last_order_at: string | null;
}

export interface AdminCustomerPage {
  items: AdminCustomerSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface CumulativePurchase {
  agency_id: string;
  agency_name: string;
  product_id: string;
  product_name: string;
  brand_name: string | null;
  variant_id: string;
  variant_name: string;
  sell_as: string;
  pack_contents: string;
  total_quantity: number;
  order_count: number;
  last_ordered_at: string;
}

export interface AdminCustomerDetail extends AdminCustomerSummary {
  orders: AdminOrderSummary[];
  purchases: CumulativePurchase[];
  account: {
    has_account: boolean;
    owner_name: string | null;
    email: string | null;
    is_active: boolean | null;
    last_login_at: string | null;
  };
}

export interface AdminNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  order_id: string | null;
  created_at: string;
  read_at: string | null;
}

export interface NotificationPage {
  items: AdminNotification[];
  unread_count: number;
}

export interface AdminUser {
 shop?:string;
  id: string;
  email: string;
  display_name: string;
  role: "super_admin" | "admin";
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}


export interface AgencyRow {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface BrandRow {
  id: string;
  agency_id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  is_active: boolean;
}

export interface CategoryRow {
  id: string;
  parent_id: string | null;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface ProductRow {
  units_available?:number;
  gst_rate?: string;
  id: string;
  agency_id: string;
  agency_name: string;
  category_id: string;
  category_name: string;
  subcategory_id: string | null;
  subcategory_name: string | null;
  brand_id: string | null;
  brand_name: string | null;
  name: string;
  description: string | null;
  image_url: string | null;
  is_active: boolean;
  is_available: boolean;
  is_featured: boolean;
  variant_count: number;
  created_at: string;
  updated_at: string;
}

export interface ProductInput {
  gst_rate?: string;
  agency_id: string;
  category_id: string;
  subcategory_id?: string | null;
  brand_id?: string | null;
  name: string;
  description?: string | null;
  image_url?: string | null;
  is_active?: boolean;
  is_available?: boolean;
  is_featured?: boolean;
}

export interface VariantRow {
  stock?: number; offer?: import("@/lib/offers").Offer|null;
  id: string;
  product_id: string;
  name: string;
  sell_as: string;
  pack_contents: string;
  gst_rate?: string;
  unit_price: string;
  image_url: string | null;
  is_active: boolean;
  is_available: boolean;
  sort_order: number;
  allow_individual_units: boolean;
  individual_unit_name: string | null;
  individual_unit_price: string | null;
  updated_at: string;
}

export interface VariantInput {
  stock?: number;previous_stock?:number;offer?:import("@/lib/offers").Offer|null;
  name: string;
  sell_as: string;
  pack_contents: string;
  gst_rate?: string;
  unit_price: string;
  image_url?: string | null;
  is_active?: boolean;
  is_available?: boolean;
  sort_order?: number;
}

export interface VariantListRow {
  id: string;
  product_id: string;
  product_name: string;
  agency_name: string;
  name: string;
  sell_as: string;
  pack_contents: string;
  gst_rate?: string;
  unit_price: string;
  is_active: boolean;
  is_available: boolean;
  updated_at: string;
}

export interface PriceHistoryRow {
  id: number;
  variant_id: string;
  old_price: string;
  new_price: string;
  changed_by: string;
  changed_at: string;
}

export interface DatabaseStatus {
  database: string;
  server_version: string;
  migration_revision: string | null;
  checked_at: string;
  tables: { name: string; rows: number }[];
}

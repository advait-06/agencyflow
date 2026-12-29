export interface CustomerProfile {
  customer_id: string;
  shop_name: string;
  owner_name: string;
  mobile: string;
  email: string | null;
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
  first_order_at: string | null;
  last_order_at: string | null;
}

export interface CustomerSession {
  profile: CustomerProfile;
  /** Per-session CSRF token, kept in memory only. Never a credential. */
  csrf_token: string;
}

export interface CustomerOrderSummary {
  id: string;
  order_number: string;
  status: string;
  created_at: string;
  item_count: number;
  total_units: number;
}

export interface CustomerOrderPage {
  items: CustomerOrderSummary[];
  total: number;
  limit: number;
  offset: number;
}

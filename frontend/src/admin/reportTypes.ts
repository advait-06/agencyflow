// Shapes returned by /api/admin/reports/*. Money is a decimal string. Internal, admin only.

export interface ReportSummary {
  date_from: string;
  date_to: string;
  timezone: string;
  internal_order_value: string;
  active_orders: number;
  wholesale_units: number;
  average_order_value: string;
  pending: number;
  confirmed: number;
  dispatched: number;
  completed: number;
  cancelled: number;
  ordering_customers: number;
  repeat_customers: number;
  repeat_rate_percent: number;
}

export interface SalesDay {
  date: string;
  order_count: number;
  units: number;
  value: string;
}

export interface SalesByDay {
  date_from: string;
  date_to: string;
  days: SalesDay[];
}

export interface TopItem {
  agency_name: string;
  product_name: string;
  brand_name: string | null;
  variant_name: string | null;
  sell_as: string | null;
  pack_contents: string | null;
  units: number;
  order_count: number;
  value: string;
}

export interface AgencyReportRow {
  agency_id: string;
  agency_name: string;
  order_count: number;
  units: number;
  value: string;
  share_percent: number;
}

export interface AgencyReport {
  total_value: string;
  agencies: AgencyReportRow[];
}

export interface CustomerFrequencyRow {
  customer_id: string;
  shop_name: string;
  mobile: string;
  order_count: number;
  units: number;
  value: string;
  average_days_between_orders: number | null;
  first_order_at: string;
  last_order_at: string;
}

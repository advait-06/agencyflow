import type { OrderStatus } from "./types";

export const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  dispatched: "Dispatched",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "dispatched", label: "Dispatched" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

/** Verb-form buttons for moving an order forward. */
export const ACTION_LABEL: Record<OrderStatus, string> = {
  pending: "Mark pending",
  confirmed: "Confirm order",
  dispatched: "Mark dispatched",
  completed: "Mark completed",
  cancelled: "Cancel order",
};

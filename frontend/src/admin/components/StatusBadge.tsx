import { Badge } from "@/components/ui/badge";
import { STATUS_LABEL } from "../status";
import type { OrderStatus } from "../types";

const VARIANT: Record<OrderStatus, "warning" | "secondary" | "outline" | "success" | "default"> = {
  pending: "warning",
  confirmed: "secondary",
  dispatched: "outline",
  completed: "success",
  cancelled: "default",
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <Badge variant={VARIANT[status]}>{STATUS_LABEL[status]}</Badge>;
}

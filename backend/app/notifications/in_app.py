"""Writes an admin alert for each new order. Opens its own session because it runs after commit."""

from app.db import SessionLocal
from app.models import AdminNotification
from app.notifications.base import OrderNotice


class InAppNotifier:
    def order_created(self, notice: OrderNotice) -> None:
        db = SessionLocal()
        try:
            db.add(
                AdminNotification(
                    kind="new_order",
                    title=f"New order {notice.order_number}",
                    body=f"{notice.shop_name} · {notice.item_count} items · {notice.total_units} units",
                    order_id=notice.order_id,
                )
            )
            db.commit()
        finally:
            db.close()

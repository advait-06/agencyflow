"""
Notification interface for order events.

The ordering core only talks to OrderNotifier. Concrete channels (email,
WhatsApp Cloud API, SMS) implement it and are chosen in get_notifier().
Notices deliberately carry no money values, so any channel can be used
safely even if it reaches customers.
"""

from dataclasses import dataclass
from typing import Protocol
from uuid import UUID


@dataclass(frozen=True)
class OrderNotice:
    order_id: UUID
    order_number: str
    shop_name: str
    mobile: str
    item_count: int
    total_units: int


class OrderNotifier(Protocol):
    def order_created(self, notice: OrderNotice) -> None: ...


class NullNotifier:
    """Default. Does nothing, so the website works with no channel configured."""

    def order_created(self, notice: OrderNotice) -> None:
        return None


class CompositeNotifier:
    """Runs every channel. One channel failing is logged and never stops the others."""

    def __init__(self, channels: list[OrderNotifier]) -> None:
        self.channels = channels

    def order_created(self, notice: OrderNotice) -> None:
        import logging

        log = logging.getLogger(__name__)
        for channel in self.channels:
            try:
                channel.order_created(notice)
            except Exception:
                log.exception("Notification channel %s failed", type(channel).__name__)


def get_notifier() -> OrderNotifier:
    """Channels in use: the in-app alert list for the admin dashboard.
    A WhatsApp Cloud API channel is added here later, with no change to ordering."""
    from app.notifications.in_app import InAppNotifier

    return CompositeNotifier([InAppNotifier()])

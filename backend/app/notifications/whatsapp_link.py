"""
WhatsApp click-to-chat links. No API, tokens or Meta setup required.

Opens WhatsApp with a pre-filled message. The user still presses Send.
"""

import re
from urllib.parse import quote


def build_click_to_chat_url(number: str, message: str) -> str | None:
    digits = re.sub(r"\D", "", number or "")
    if not digits:
        return None
    return f"https://wa.me/{digits}?text={quote(message)}"


def build_order_share_message(
    order_number: str,
    shop_name: str,
    lines: list[str],
    total_units: int,
) -> str:
    """Quantities only. No prices or totals appear in shared messages."""
    body = "\n".join(f"- {line}" for line in lines)
    return (
        f"New order {order_number} from {shop_name}\n"
        f"{body}\n"
        f"Total units: {total_units}"
    )

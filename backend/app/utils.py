import re

_INDIAN_MOBILE = re.compile(r"[6-9]\d{9}")


def normalize_mobile(raw: str) -> str:
    """Return a 10-digit Indian mobile number without country code.

    Accepts forms such as '+91 98765 43210', '098765-43210' or '9876543210'.
    Raises ValueError when the input is not a valid mobile number.
    """
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if not _INDIAN_MOBILE.fullmatch(digits):
        raise ValueError("Enter a valid 10-digit mobile number")
    return digits


def normalize_email_address(raw: str) -> str:
    from app.passwords import normalize_email

    return normalize_email(raw)

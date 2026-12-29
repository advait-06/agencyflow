from urllib.parse import urlsplit

MAX_URL_LENGTH = 500


def check_image_url_syntax(value: str) -> str:
    """Return the cleaned URL or raise ValueError. Performs no network access."""
    url = (value or "").strip()
    if not url:
        raise ValueError("Image URL is empty")
    if len(url) > MAX_URL_LENGTH:
        raise ValueError(f"Image URL must be {MAX_URL_LENGTH} characters or fewer")
    if any(ch.isspace() for ch in url):
        raise ValueError("Image URL must not contain spaces")
    parts = urlsplit(url)
    if parts.scheme not in ("https", "http"):
        raise ValueError("Image URL must start with https:// (or http://)")
    if not parts.hostname:
        raise ValueError("Image URL has no host name")
    if parts.username or parts.password:
        raise ValueError("Image URL must not contain login details")
    try:
        parts.port
    except ValueError as exc:
        raise ValueError("Image URL has an invalid port") from exc
    return url

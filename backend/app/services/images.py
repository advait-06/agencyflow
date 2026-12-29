"""
Admin-only image URL check.

Runs only when an admin asks for it (POST /api/admin/images/check). Product
saves validate URL syntax only, so saving never depends on the image host.

Safety measures against server-side request forgery:
- Only http and https URLs are accepted, with no login details.
- Every resolved address must be a public (globally routable) address.
- Redirects are not followed, so a public URL cannot bounce to a private one.
- The response must be HTTP 200, an image content type, and at most 5 MB.

Limitation: DNS is resolved once for the check and again by the HTTP client,
so a hostile DNS server with very short TTLs could still change the answer
between the two lookups. Egress filtering at the network level closes that gap
in production.
"""

import ipaddress
import socket
from dataclasses import dataclass
from urllib.parse import urlsplit

import httpx

from app.urlcheck import check_image_url_syntax

ALLOWED_CONTENT_TYPES = frozenset({"image/jpeg", "image/png", "image/webp", "image/gif"})
MAX_IMAGE_BYTES = 5 * 1024 * 1024
REQUEST_TIMEOUT_SECONDS = 5.0


@dataclass(frozen=True)
class ImageCheck:
    url: str
    valid: bool
    reason: str | None = None
    content_type: str | None = None
    size_bytes: int | None = None


def _fail(url: str, reason: str) -> ImageCheck:
    return ImageCheck(url=url, valid=False, reason=reason)


def _is_public(address: str) -> bool:
    try:
        return ipaddress.ip_address(address.split("%", 1)[0]).is_global
    except ValueError:
        return False


def check_image_url(raw_url: str) -> ImageCheck:
    try:
        url = check_image_url_syntax(raw_url)
    except ValueError as exc:
        return _fail((raw_url or "").strip(), str(exc))

    host = urlsplit(url).hostname or ""
    try:
        addresses = {info[4][0] for info in socket.getaddrinfo(host, None)}
    except socket.gaierror:
        return _fail(url, "Host name cannot be resolved")

    if not addresses or not all(_is_public(a) for a in addresses):
        return _fail(url, "Image host resolves to a private or local address")

    try:
        with httpx.Client(timeout=REQUEST_TIMEOUT_SECONDS, follow_redirects=False) as client:
            with client.stream("GET", url, headers={"Accept": "image/*"}) as response:
                if response.status_code != 200:
                    return _fail(
                        url,
                        f"Server responded with HTTP {response.status_code}. "
                        "Redirects are not followed.",
                    )
                content_type = (
                    response.headers.get("content-type", "").split(";")[0].strip().lower()
                )
                if content_type not in ALLOWED_CONTENT_TYPES:
                    return _fail(
                        url, "URL does not point to a supported image (JPEG, PNG, WebP or GIF)"
                    )
                size = 0
                for chunk in response.iter_bytes():
                    size += len(chunk)
                    if size > MAX_IMAGE_BYTES:
                        return _fail(url, "Image is larger than 5 MB")
    except httpx.HTTPError:
        return _fail(url, "Image could not be downloaded")

    return ImageCheck(url=url, valid=True, content_type=content_type, size_bytes=size)

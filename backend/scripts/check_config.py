"""
Check the configuration the API will use. Secrets are never printed.

Inside Docker:   docker compose exec api python -m scripts.check_config
Exit code 0: configuration loads and nothing is missing. 1: invalid or incomplete.
"""

import sys
from urllib.parse import urlsplit

from pydantic import ValidationError

from app.config import Settings


def main() -> int:
    try:
        settings = Settings()
    except ValidationError as exc:
        print("Configuration is invalid:")
        for error in exc.errors():
            field = ".".join(str(part) for part in error["loc"]).upper() or "SETTINGS"
            print(f"  - {field}: {error['msg']}")
        return 1

    warnings = []
    if not settings.admin_password_hash:
        warnings.append("ADMIN_PASSWORD_HASH is empty, so admin login is disabled")
    if len(settings.session_secret) < 32:
        warnings.append("SESSION_SECRET should be at least 32 characters")

    print(f"platform name:    {settings.platform_name}")
    print(f"currency:         {settings.currency}")
    print(f"database host:    {urlsplit(settings.database_url).hostname}")
    print(f"admin password:   {'set' if settings.admin_password_hash else 'NOT SET'}")
    print(f"session secret:   {'set' if len(settings.session_secret) >= 32 else 'TOO SHORT'}")
    print(f"session lifetime: {settings.session_ttl_hours} hours")
    print(f"CORS origins:     {', '.join(settings.cors_origin_list) or '(none)'}")
    print(f"WhatsApp share:   {'configured' if settings.whatsapp_share_number else 'not configured (optional)'}")
    if not settings.cookie_secure:
        warnings.append("COOKIE_SECURE is false. Session cookies can be sent over plain HTTP. Set it to true in production (HTTPS only).")
    if any(origin.startswith("http://") for origin in settings.cors_origin_list) and settings.cookie_secure:
        warnings.append("CORS_ORIGINS contains an http:// origin while COOKIE_SECURE is true. Use https:// origins in production.")

    for warning in warnings:
        print(f"WARNING: {warning}")
    return 1 if warnings else 0


if __name__ == "__main__":
    sys.exit(main())

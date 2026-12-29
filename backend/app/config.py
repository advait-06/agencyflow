"""
Application settings.

Sources, highest priority first:
1. Real environment variables (for example set by docker-compose.yml).
2. The file named by env_file, which is backend/.env. Inside the API container
   that file is bind-mounted at /app/.env. Docker Compose never parses it, so
   bcrypt hashes containing '$' reach the app unchanged.

CORS_ORIGINS is plain text: a comma-separated list such as
"http://localhost:5173,https://shop.example.com". It is parsed by
cors_origin_list, so pydantic-settings never tries to read it as JSON.
"""

import re
from functools import lru_cache
from urllib.parse import urlsplit

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# A bcrypt hash is exactly 60 characters: "$2b$12$" followed by 53 characters.
BCRYPT_HASH = re.compile(r"\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}")
PLACEHOLDER_PREFIXES = ("replace", "change-me")


def parse_cors_origins(raw: str) -> list[str]:
    origins: list[str] = []
    for item in raw.split(","):
        origin = item.strip().rstrip("/")
        if not origin:
            continue
        parts = urlsplit(origin)
        if (
            parts.scheme not in ("http", "https")
            or not parts.hostname
            or parts.path
            or parts.query
            or parts.fragment
        ):
            raise ValueError(
                f"invalid origin {origin!r}. Use the form https://app.example.com "
                "(scheme and host only, no path)"
            )
        origins.append(origin)
    return origins


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    database_url: str = "postgresql+psycopg://agencyflow:agencyflow@localhost:5432/agencyflow"

    platform_name: str = "AgencyFlow"
    store_name: str = "Amrut Traders"
    business_timezone: str = "Asia/Kolkata"
    currency: str = "INR"

    admin_password_hash: str = ""
    session_secret: str = ""
    session_ttl_hours: int = 12

    whatsapp_share_number: str = ""

    # Browser sessions. Secure cookies must be on in production (served over HTTPS).
    cookie_secure: bool = False
    admin_session_hours: int = 12
    customer_session_days: int = 30

    cors_origins: str = ""

    @field_validator("admin_password_hash")
    @classmethod
    def check_password_hash(cls, value: str) -> str:
        if value and not BCRYPT_HASH.fullmatch(value):
            raise ValueError(
                "is not a valid bcrypt hash (60 characters starting with $2b$). "
                "If a '$' is missing or changed, a shell or Docker Compose altered the value. "
                "Put the whole line in backend/.env inside single quotes, as printed by "
                "python -m scripts.hash_admin_password"
            )
        return value

    @field_validator("session_secret")
    @classmethod
    def check_session_secret(cls, value: str) -> str:
        if value and value.lower().startswith(PLACEHOLDER_PREFIXES):
            raise ValueError("is still a placeholder. Replace it with at least 32 random characters")
        return value

    @field_validator("cors_origins")
    @classmethod
    def check_cors_origins(cls, value: str) -> str:
        try:
            parse_cors_origins(value)
        except ValueError as exc:
            raise ValueError(str(exc)) from exc
        return value

    @field_validator("business_timezone")
    @classmethod
    def check_timezone(cls, value: str) -> str:
        from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

        try:
            ZoneInfo(value)
        except ZoneInfoNotFoundError as exc:
            raise ValueError(f"unknown timezone {value!r}, e.g. Asia/Kolkata") from exc
        return value

    @field_validator("whatsapp_share_number")
    @classmethod
    def check_whatsapp_number(cls, value: str) -> str:
        if value and not value.isdigit():
            raise ValueError("must contain digits only, with country code, e.g. 919812345678")
        return value

    @property
    def cors_origin_list(self) -> list[str]:
        return parse_cors_origins(self.cors_origins)


@lru_cache
def get_settings() -> Settings:
    return Settings()

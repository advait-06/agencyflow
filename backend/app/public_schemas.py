"""
Schemas for the public customer API.

Order totals are omitted unless the owner enables them. Variant unit prices are shown because customers may see them.
Individual-piece settings are never exposed.
"""

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.utils import normalize_mobile


# ---------- store ----------

class StoreConfigOut(BaseModel):
    show_order_total: bool = False
    store_name: str
    platform_name: str
    currency: str
    whatsapp_number: str | None
    password_reset_available: bool


# ---------- catalogue ----------

class PublicAgencyRef(BaseModel):
    id: UUID
    slug: str
    name: str
    logo_url: str | None


class PublicBrandRef(BaseModel):
    id: UUID
    name: str


class PublicCategoryRef(BaseModel):
    id: UUID
    slug: str
    name: str


class PublicVariant(BaseModel):
    id: UUID
    name: str
    sell_as: str
    pack_contents: str
    unit_price: Decimal
    image_url: str | None
    is_available: bool


class PublicProductSummary(BaseModel):
    id: UUID
    name: str
    image_url: str | None
    is_available: bool
    is_featured: bool
    created_at: datetime
    agency: PublicAgencyRef
    brand: PublicBrandRef | None
    category: PublicCategoryRef
    subcategory: PublicCategoryRef | None
    variants: list[PublicVariant]


class PublicProductDetail(PublicProductSummary):
    description: str | None


class PublicProductPage(BaseModel):
    items: list[PublicProductSummary]
    total: int
    limit: int
    offset: int


class PublicSubcategory(BaseModel):
    id: UUID
    slug: str
    name: str
    product_count: int


class PublicCategory(BaseModel):
    id: UUID
    slug: str
    name: str
    product_count: int
    subcategories: list[PublicSubcategory]


class PublicAgency(BaseModel):
    id: UUID
    slug: str
    name: str
    description: str | None
    logo_url: str | None
    product_count: int


class PublicBrand(BaseModel):
    id: UUID
    agency_id: UUID
    agency_slug: str
    agency_name: str
    name: str
    logo_url: str | None
    product_count: int


class PublicAgencyDetail(PublicAgency):
    brands: list[PublicBrand]
    categories: list[PublicCategory]


# ---------- orders ----------

class OrderItemIn(BaseModel):
    """Quantity is always a count of complete selling units (boxes, tins).
    Prices are never accepted from the client: extra fields are rejected."""

    model_config = ConfigDict(extra="forbid")

    variant_id: UUID
    quantity: int = Field(ge=1, le=999)


class OrderSubmitIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    shop_name: str = Field(min_length=2, max_length=200)
    mobile: str = Field(min_length=10, max_length=20)
    client_request_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$")
    items: list[OrderItemIn] = Field(min_length=1, max_length=100)

    @field_validator("shop_name")
    @classmethod
    def check_shop(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("Enter your shop name")
        return value

    @field_validator("mobile")
    @classmethod
    def check_mobile(cls, value: str) -> str:
        return normalize_mobile(value)


class OrderLineOut(BaseModel):
    product_name: str
    brand_name: str | None
    agency_name: str
    variant_name: str
    sell_as: str
    pack_contents: str
    quantity: int


class OrderConfirmationOut(BaseModel):
    order_total: Decimal | None = Field(default=None, exclude_if=lambda value: value is None)
    order_number: str
    status: str
    created_at: datetime
    shop_name: str
    item_count: int
    total_units: int
    items: list[OrderLineOut]

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.urlcheck import check_image_url_syntax


def _non_blank(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("Must not be blank")
    return value


def _optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


def _optional_image(value: str | None) -> str | None:
    value = _optional_text(value)
    if value is None:
        return None
    return check_image_url_syntax(value)


def _not_null(value):
    if value is None:
        raise ValueError("Cannot be empty")
    return value


def _optional_url(value: str | None) -> str | None:
    value = _optional_text(value)
    if value is not None and not value.startswith(("https://", "http://")):
        raise ValueError("URL must start with http:// or https://")
    return value


# ---------- auth ----------

class LoginIn(BaseModel):
    password: str = Field(min_length=1, max_length=200)


class TokenOut(BaseModel):
    token: str
    expires_at: datetime


class SessionOut(BaseModel):
    authenticated: bool
    role: str


# ---------- agencies ----------

class AgencyIn(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=4000)
    logo_url: str | None = Field(default=None, max_length=500)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def check_name(cls, value: str) -> str:
        return _non_blank(value)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _optional_text(value)

    @field_validator("logo_url")
    @classmethod
    def check_logo(cls, value: str | None) -> str | None:
        return _optional_url(value)


class AgencyUpdate(BaseModel):
    """Only fields present in the request are changed.
    The slug is fixed at creation so public links never break."""

    name: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=4000)
    logo_url: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def check_name(cls, value: str | None) -> str:
        if value is None:
            raise ValueError("Cannot be empty")
        return _non_blank(value)

    @field_validator("is_active")
    @classmethod
    def check_active(cls, value: bool | None) -> bool:
        if value is None:
            raise ValueError("Cannot be empty")
        return value

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _optional_text(value)

    @field_validator("logo_url")
    @classmethod
    def check_logo(cls, value: str | None) -> str | None:
        return _optional_url(value)


class AgencyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    slug: str
    name: str
    description: str | None
    logo_url: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime


# ---------- categories ----------

class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    parent_id: UUID | None = None
    sort_order: int = Field(default=0, ge=0, le=10000)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def check_name(cls, value: str) -> str:
        return _non_blank(value)


class CategoryUpdate(BaseModel):
    """Send parent_id: null to move a subcategory back to the top level."""

    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    parent_id: UUID | None = None
    sort_order: int | None = Field(default=None, ge=0, le=10000)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def check_name(cls, value: str | None) -> str:
        if value is None:
            raise ValueError("Cannot be empty")
        return _non_blank(value)

    @field_validator("sort_order", "is_active")
    @classmethod
    def check_not_null(cls, value):
        if value is None:
            raise ValueError("Cannot be empty")
        return value


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    parent_id: UUID | None
    name: str
    slug: str
    description: str | None = None
    sort_order: int
    is_active: bool


# ---------- brands ----------

class BrandIn(BaseModel):
    agency_id: UUID
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=4000)
    logo_url: str | None = Field(default=None, max_length=500)
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def check_name(cls, value: str) -> str:
        return _non_blank(value)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _optional_text(value)

    @field_validator("logo_url")
    @classmethod
    def check_logo(cls, value: str | None) -> str | None:
        return _optional_image(value)


class BrandUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=4000)
    logo_url: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def check_name(cls, value: str | None) -> str:
        return _non_blank(_not_null(value))

    @field_validator("is_active")
    @classmethod
    def check_active(cls, value: bool | None) -> bool:
        return _not_null(value)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _optional_text(value)

    @field_validator("logo_url")
    @classmethod
    def check_logo(cls, value: str | None) -> str | None:
        return _optional_image(value)


class BrandOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    agency_id: UUID
    name: str
    slug: str
    description: str | None
    logo_url: str | None
    is_active: bool
    created_at: datetime
    updated_at: datetime


# ---------- variants ----------

class VariantIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    sell_as: str = Field(min_length=1, max_length=40)
    pack_contents: str = Field(min_length=1, max_length=200)
    unit_price: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    image_url: str | None = Field(default=None, max_length=500)
    is_active: bool = True
    is_available: bool = True
    sort_order: int = Field(default=0, ge=0, le=10000)
    allow_individual_units: bool = False
    individual_unit_name: str | None = Field(default=None, max_length=40)
    individual_unit_price: Decimal | None = Field(
        default=None, ge=0, max_digits=12, decimal_places=2
    )

    @field_validator("name", "sell_as", "pack_contents")
    @classmethod
    def check_text(cls, value: str) -> str:
        return _non_blank(value)

    @field_validator("individual_unit_name")
    @classmethod
    def clean_unit_name(cls, value: str | None) -> str | None:
        return _optional_text(value)

    @field_validator("image_url")
    @classmethod
    def check_image(cls, value: str | None) -> str | None:
        return _optional_image(value)


class VariantUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    sell_as: str | None = Field(default=None, min_length=1, max_length=40)
    pack_contents: str | None = Field(default=None, min_length=1, max_length=200)
    unit_price: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    image_url: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None
    is_available: bool | None = None
    sort_order: int | None = Field(default=None, ge=0, le=10000)
    allow_individual_units: bool | None = None
    individual_unit_name: str | None = Field(default=None, max_length=40)
    individual_unit_price: Decimal | None = Field(
        default=None, ge=0, max_digits=12, decimal_places=2
    )

    @field_validator("name", "sell_as", "pack_contents")
    @classmethod
    def check_text(cls, value: str | None) -> str:
        return _non_blank(_not_null(value))

    @field_validator("unit_price", "is_active", "is_available", "sort_order", "allow_individual_units")
    @classmethod
    def check_not_null(cls, value):
        return _not_null(value)

    @field_validator("individual_unit_name")
    @classmethod
    def clean_unit_name(cls, value: str | None) -> str | None:
        return _optional_text(value)

    @field_validator("image_url")
    @classmethod
    def check_image(cls, value: str | None) -> str | None:
        return _optional_image(value)


class VariantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    product_id: UUID
    name: str
    sell_as: str
    pack_contents: str
    unit_price: Decimal
    image_url: str | None
    is_active: bool
    is_available: bool
    sort_order: int
    allow_individual_units: bool
    individual_unit_name: str | None
    individual_unit_price: Decimal | None
    created_at: datetime
    updated_at: datetime


class PriceHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    variant_id: UUID
    old_price: Decimal
    new_price: Decimal
    changed_by: str
    changed_at: datetime


# ---------- products ----------

class ProductIn(BaseModel):
    agency_id: UUID
    category_id: UUID
    subcategory_id: UUID | None = None
    brand_id: UUID | None = None
    name: str = Field(min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    image_url: str | None = Field(default=None, max_length=500)
    is_active: bool = True
    is_available: bool = True
    is_featured: bool = False

    @field_validator("name")
    @classmethod
    def check_name(cls, value: str) -> str:
        return _non_blank(value)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _optional_text(value)

    @field_validator("image_url")
    @classmethod
    def check_image(cls, value: str | None) -> str | None:
        return _optional_image(value)


class ProductUpdate(BaseModel):
    """Only fields present in the request change. Sending subcategory_id or
    brand_id as null clears them. Changing a category clears its subcategory
    unless a new one is given. Changing an agency clears the brand unless a
    new one is given."""

    agency_id: UUID | None = None
    category_id: UUID | None = None
    subcategory_id: UUID | None = None
    brand_id: UUID | None = None
    name: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=4000)
    image_url: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None
    is_available: bool | None = None
    is_featured: bool | None = None

    @field_validator("agency_id", "category_id", "is_active", "is_available", "is_featured")
    @classmethod
    def check_not_null(cls, value):
        return _not_null(value)

    @field_validator("name")
    @classmethod
    def check_name(cls, value: str | None) -> str:
        return _non_blank(_not_null(value))

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _optional_text(value)

    @field_validator("image_url")
    @classmethod
    def check_image(cls, value: str | None) -> str | None:
        return _optional_image(value)


class ProductOut(BaseModel):
    id: UUID
    agency_id: UUID
    agency_name: str
    category_id: UUID
    category_name: str
    subcategory_id: UUID | None
    subcategory_name: str | None
    brand_id: UUID | None
    brand_name: str | None
    name: str
    description: str | None = None
    image_url: str | None
    is_active: bool
    is_available: bool
    is_featured: bool
    variant_count: int
    created_at: datetime
    updated_at: datetime


class ProductDetailOut(ProductOut):
    variants: list[VariantOut]


class ProductPage(BaseModel):
    items: list[ProductOut]
    total: int
    limit: int
    offset: int


# ---------- image checks ----------

class ImageCheckIn(BaseModel):
    url: str = Field(min_length=1, max_length=500)


class ImageCheckOut(BaseModel):
    url: str
    valid: bool
    reason: str | None = None
    content_type: str | None = None
    size_bytes: int | None = None

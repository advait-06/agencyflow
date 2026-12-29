from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app import models  # noqa: F401  (registers tables with Base.metadata)
from app.config import get_settings
from app.db import engine
from app.errors import DomainError
from app.security_headers import SecurityHeadersMiddleware
from app.routers import (
    admin_database,
    customer_auth,
    admin_customers,
    admin_users,
    admin_notifications,
    admin_orders,
    admin_reports,
    agencies,
    auth,
    brands,
    catalog,
    categories,
    images,
    orders,
    products,
    variants,
)

settings = get_settings()

app = FastAPI(title=settings.platform_name, version="0.9.0")

app.add_middleware(SecurityHeadersMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(agencies.router)
app.include_router(categories.router)
app.include_router(brands.router)
app.include_router(products.router)
app.include_router(variants.router)
app.include_router(images.router)
app.include_router(catalog.router)
app.include_router(orders.router)
app.include_router(admin_orders.router)
app.include_router(admin_customers.router)
app.include_router(admin_notifications.router)
app.include_router(admin_reports.router)
app.include_router(admin_users.router)
app.include_router(customer_auth.router)
app.include_router(admin_database.router)


@app.exception_handler(DomainError)
async def domain_error_handler(_: Request, exc: DomainError) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})


@app.get("/api/health")
def health() -> dict[str, str]:
    with engine.connect() as conn:
        conn.execute(text("SELECT 1"))
    return {
        "status": "ok",
        "platform": settings.platform_name,
        "currency": settings.currency,
    }

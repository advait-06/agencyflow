from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_admin
from app.schemas import PriceHistoryOut, VariantOut, VariantUpdate
from app.services import variants as service

# Admin only. Price history never appears on a public route.
router = APIRouter(
    prefix="/api/admin/variants",
    tags=["variants"],
    dependencies=[Depends(require_admin)],
)


@router.patch("/{variant_id}", response_model=VariantOut)
def update_variant(variant_id: UUID, body: VariantUpdate, db: Session = Depends(get_db)) -> VariantOut:
    return VariantOut.model_validate(service.update_variant(db, variant_id, body))


@router.delete("/{variant_id}", status_code=204)
def delete_variant(variant_id: UUID, db: Session = Depends(get_db)):
    from fastapi import Response

    service.delete_variant(db, variant_id)
    return Response(status_code=204)


@router.get("/{variant_id}/price-history", response_model=list[PriceHistoryOut])
def price_history(variant_id: UUID, db: Session = Depends(get_db)) -> list[PriceHistoryOut]:
    return [PriceHistoryOut.model_validate(r) for r in service.list_price_history(db, variant_id)]


@router.get("")
def list_variants(
    q: str | None = Query(default=None, max_length=100),
    product_id: UUID | None = None,
    is_active: bool | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    rows, total = service.list_all_variants(db, q=q, product_id=product_id, is_active=is_active, limit=limit, offset=offset)
    items = [
        {
            "id": str(v.id),
            "product_id": str(p.id),
            "product_name": p.name,
            "agency_name": a.name,
            "name": v.name,
            "sell_as": v.sell_as,
            "pack_contents": v.pack_contents,
            "unit_price": str(v.unit_price),
            "is_active": v.is_active,
            "is_available": v.is_available,
            "updated_at": v.updated_at.isoformat(),
        }
        for v, p, a in rows
    ]
    return {"items": items, "total": total, "limit": limit, "offset": offset}

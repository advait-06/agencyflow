from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_admin
from app.schemas import CategoryIn, CategoryOut, CategoryUpdate
from app.services import categories as service

router = APIRouter(
    prefix="/api/admin/categories",
    tags=["categories"],
    dependencies=[Depends(require_admin)],
)


@router.get("", response_model=list[CategoryOut])
def list_categories(
    q: str | None = Query(default=None, max_length=100),
    is_active: bool | None = None,
    db: Session = Depends(get_db),
) -> list[CategoryOut]:
    return [CategoryOut.model_validate(c) for c in service.list_categories(db, q, is_active)]


@router.post("", response_model=CategoryOut, status_code=201)
def create_category(body: CategoryIn, db: Session = Depends(get_db)) -> CategoryOut:
    return CategoryOut.model_validate(service.create_category(db, body))


@router.get("/{category_id}", response_model=CategoryOut)
def get_category(category_id: UUID, db: Session = Depends(get_db)) -> CategoryOut:
    return CategoryOut.model_validate(service.get_category(db, category_id))


@router.patch("/{category_id}", response_model=CategoryOut)
def update_category(category_id: UUID, body: CategoryUpdate, db: Session = Depends(get_db)) -> CategoryOut:
    return CategoryOut.model_validate(service.update_category(db, category_id, body))


@router.delete("/{category_id}", status_code=204)
def delete_category(category_id: UUID, db: Session = Depends(get_db)) -> Response:
    service.delete_category(db, category_id)
    return Response(status_code=204)

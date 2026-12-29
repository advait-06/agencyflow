from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.db import get_db
from app.deps import require_admin
from app.schemas import AgencyIn, AgencyOut, AgencyUpdate
from app.services import agencies as service

router = APIRouter(
    prefix="/api/admin/agencies",
    tags=["agencies"],
    dependencies=[Depends(require_admin)],
)


@router.get("", response_model=list[AgencyOut])
def list_agencies(
    q: str | None = Query(default=None, max_length=100),
    is_active: bool | None = None,
    db: Session = Depends(get_db),
) -> list[AgencyOut]:
    return [AgencyOut.model_validate(a) for a in service.list_agencies(db, q, is_active)]


@router.post("", response_model=AgencyOut, status_code=201)
def create_agency(body: AgencyIn, db: Session = Depends(get_db)) -> AgencyOut:
    return AgencyOut.model_validate(service.create_agency(db, body))


@router.get("/{agency_id}", response_model=AgencyOut)
def get_agency(agency_id: UUID, db: Session = Depends(get_db)) -> AgencyOut:
    return AgencyOut.model_validate(service.get_agency(db, agency_id))


@router.patch("/{agency_id}", response_model=AgencyOut)
def update_agency(agency_id: UUID, body: AgencyUpdate, db: Session = Depends(get_db)) -> AgencyOut:
    return AgencyOut.model_validate(service.update_agency(db, agency_id, body))


@router.delete("/{agency_id}", status_code=204)
def delete_agency(agency_id: UUID, db: Session = Depends(get_db)) -> Response:
    service.delete_agency(db, agency_id)
    return Response(status_code=204)

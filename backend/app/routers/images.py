from fastapi import APIRouter, Depends

from app.deps import require_admin
from app.schemas import ImageCheckIn, ImageCheckOut
from app.services.images import check_image_url

router = APIRouter(
    prefix="/api/admin/images",
    tags=["images"],
    dependencies=[Depends(require_admin)],
)


@router.post("/check", response_model=ImageCheckOut)
def check_image(body: ImageCheckIn) -> ImageCheckOut:
    result = check_image_url(body.url)
    return ImageCheckOut(
        url=result.url,
        valid=result.valid,
        reason=result.reason,
        content_type=result.content_type,
        size_bytes=result.size_bytes,
    )

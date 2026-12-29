from sqlalchemy.orm import Session
from app.models import AppSetting

KEY = "show_order_total"


def show_total(db: Session) -> bool:
    flag = db.get(AppSetting, KEY)
    return flag is not None and flag.value == "true"

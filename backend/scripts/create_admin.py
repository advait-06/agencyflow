"""
Create the first super admin, or an additional administrator from the command line.

    python -m scripts.create_admin --email owner@example.com --name "Owner"
        Prompts for a password (twice). The password is never accepted as an argument,
        so it does not end up in shell history.

    python -m scripts.create_admin --email owner@example.com --name "Owner" --from-legacy-hash
        Imports the bcrypt hash from ADMIN_PASSWORD_HASH (the phase 2 setup). The hash is
        upgraded to Argon2id on the first successful login.

By default this refuses to run when an active super admin already exists. Use the
Administrator Accounts page in the dashboard to manage existing accounts.
"""

import argparse
import getpass
import sys

from sqlalchemy import select

from app.config import get_settings
from app.db import SessionLocal
from app.models import AdminUser
from app.passwords import normalize_email, validate_new_password
from app.services.admin_accounts import create_admin_user


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Create an administrator account.")
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True)
    parser.add_argument("--role", default="super_admin", choices=["super_admin", "admin"])
    parser.add_argument("--from-legacy-hash", action="store_true")
    parser.add_argument("--allow-additional-super-admin", action="store_true",
                        help="Permit creating a super admin when one already exists.")
    args = parser.parse_args(argv)

    try:
        email = normalize_email(args.email)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    db = SessionLocal()
    try:
        has_super = db.scalar(select(AdminUser.id).where(AdminUser.role == "super_admin", AdminUser.is_active.is_(True)))
        if has_super and args.role == "super_admin" and not args.allow_additional_super_admin:
            print("An active super admin already exists. Manage accounts in the dashboard, "
                  "or pass --allow-additional-super-admin.", file=sys.stderr)
            return 1

        if args.from_legacy_hash:
            legacy = get_settings().admin_password_hash
            if not legacy:
                print("ADMIN_PASSWORD_HASH is not set, so there is nothing to import.", file=sys.stderr)
                return 1
            user = AdminUser(
                email=email, display_name=args.name.strip(), role=args.role,
                password_hash=legacy, is_active=True,
            )
            db.add(user)
            db.commit()
            print(f"Imported administrator {email}. The password is upgraded on first sign-in.")
            return 0

        first = getpass.getpass("Password (at least 12 characters): ")
        second = getpass.getpass("Repeat the password: ")
        if first != second:
            print("The passwords do not match.", file=sys.stderr)
            return 1
        try:
            validate_new_password(first)
        except ValueError as exc:
            print(str(exc), file=sys.stderr)
            return 1
        create_admin_user(db, email=email, display_name=args.name, password=first, role=args.role)
        print(f"Created {args.role} account {email}.")
        return 0
    except Exception as exc:  # report, do not print secrets
        db.rollback()
        print(f"Could not create the account: {exc}", file=sys.stderr)
        return 1
    finally:
        db.close()


if __name__ == "__main__":
    sys.exit(main())

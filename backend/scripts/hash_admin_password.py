"""
Create the ADMIN_PASSWORD_HASH line for backend/.env.

Prints one line such as:
    ADMIN_PASSWORD_HASH='$2b$12$...'
The single quotes are part of the line. They stop '$' being read as variables.

Run inside Docker (no database needed):
    docker compose run --rm --no-deps -it api python -m scripts.hash_admin_password
"""

import getpass
import sys

import bcrypt

MIN_LENGTH = 12
MAX_BYTES = 72  # bcrypt only uses the first 72 bytes, so longer passwords are refused


def make_line(password: str) -> str:
    digest = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("ascii")
    return f"ADMIN_PASSWORD_HASH='{digest}'"


def main() -> int:
    first = getpass.getpass("New admin password: ")
    second = getpass.getpass("Repeat the password: ")
    if first != second:
        print("The two passwords do not match.", file=sys.stderr)
        return 1
    if len(first) < MIN_LENGTH:
        print(f"Use at least {MIN_LENGTH} characters.", file=sys.stderr)
        return 1
    if len(first.encode("utf-8")) > MAX_BYTES:
        print("Use at most 72 bytes (about 72 ASCII characters).", file=sys.stderr)
        return 1
    print(make_line(first))
    return 0


if __name__ == "__main__":
    sys.exit(main())

"""
Password hashing and policy.

New passwords are hashed with Argon2id. Existing bcrypt hashes (from the phase 2 setup) are
still accepted, and are rehashed to Argon2id on the next successful login.
"""

import re

import bcrypt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

MIN_PASSWORD_LENGTH = 12
MAX_PASSWORD_LENGTH = 128
_BCRYPT_MAX_BYTES = 72
_hasher = PasswordHasher()  # Argon2id with the library's recommended parameters
_COMMON = {"password", "password1234", "letmein12345", "welcome12345", "qwertyuiop12"}
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
_timing_dummy: str | None = None


def validate_new_password(password: str) -> str:
    if len(password) < MIN_PASSWORD_LENGTH:
        raise ValueError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters")
    if len(password) > MAX_PASSWORD_LENGTH:
        raise ValueError(f"Password must be at most {MAX_PASSWORD_LENGTH} characters")
    if len(set(password)) < 4 or password.lower() in _COMMON:
        raise ValueError("Choose a less predictable password")
    return password


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(stored_hash: str, candidate: str) -> tuple[bool, bool]:
    """Returns (is_valid, needs_rehash)."""
    if stored_hash.startswith("$argon2"):
        try:
            _hasher.verify(stored_hash, candidate)
        except (VerifyMismatchError, VerificationError, InvalidHashError):
            return False, False
        return True, _hasher.check_needs_rehash(stored_hash)
    if stored_hash.startswith(("$2a$", "$2b$", "$2y$")):
        data = candidate.encode("utf-8")
        if len(data) > _BCRYPT_MAX_BYTES:
            return False, False
        try:
            ok = bcrypt.checkpw(data, stored_hash.encode("ascii"))
        except ValueError:
            return False, False
        return ok, ok
    return False, False


def spend_equal_time(candidate: str) -> None:
    """Runs a hash check for unknown accounts, so response time does not reveal which emails exist."""
    global _timing_dummy
    if _timing_dummy is None:
        _timing_dummy = hash_password("timing-equalisation-password")
    try:
        _hasher.verify(_timing_dummy, candidate)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        pass


def normalize_email(raw: str) -> str:
    value = (raw or "").strip().lower()
    if len(value) > 254 or not _EMAIL.match(value):
        raise ValueError("Enter a valid email address")
    return value

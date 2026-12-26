"""Short code that lets the host join as admin without a username and password."""
import hmac
import secrets

from config import settings

# Random per server start, so an old code stops working after a restart.
_generated_code = f"{secrets.randbelow(1_000_000):06d}"


def current_admin_code() -> str:
    """Return the fixed ADMIN_CODE when set, otherwise this run's random code."""
    return (settings.admin_code or "").strip() or _generated_code


def is_valid_admin_code(value: str | None) -> bool:
    """Compare a typed code in constant time, ignoring spaces around or inside it."""
    typed = "".join((value or "").split())
    expected = "".join(current_admin_code().split())
    return hmac.compare_digest(typed.encode("utf-8"), expected.encode("utf-8"))

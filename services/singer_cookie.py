"""Guest display name cookie: browsers store it percent-encoded so emoji survive."""
from urllib.parse import quote, unquote

SINGER_COOKIE = "karaoke_singer"


def decode_singer_cookie(value: str | None) -> str | None:
    """Return the readable singer name from the raw cookie value."""
    if not isinstance(value, str):
        return None
    return unquote(value, errors="replace")


def encode_singer_cookie(name: str) -> str:
    """Percent-encode a singer name so the queue page can decodeURIComponent it.

    Unlike encodeURIComponent, parentheses are escaped too: Starlette quotes cookie
    values containing them, and the page would then read the quotes as part of the name.
    """
    return quote(name, safe="-_.!~*'")

"""Guest display name cookie: browsers store it percent-encoded so emoji survive."""
from urllib.parse import quote, unquote

SINGER_COOKIE = "karaoke_singer"


def decode_singer_cookie(value: str | None) -> str | None:
    """Return the readable singer name from the raw cookie value."""
    if not isinstance(value, str):
        return None
    return unquote(value, errors="replace")


def encode_singer_cookie(name: str) -> str:
    """Encode a singer name the same way the queue page does (encodeURIComponent)."""
    return quote(name, safe="-_.!~*'()")

"""Guest looks: the icon and colour that stand for a person on phones and the stage.

A look is stored as "<icon>.<hex colour>", for example "pets.ff5c7a". Icons are Material
Symbols names, which the bundled icon font already draws on every device.
"""
import random
from collections.abc import Iterable

from fastapi import Request, Response

LOOK_COOKIE = "karaoke_look"

LOOK_ICONS = (
    "pets",
    "rocket_launch",
    "bolt",
    "headphones",
    "piano",
    "diamond",
    "icecream",
    "local_pizza",
    "crown",
    "sunny",
    "two_wheeler",
    "local_cafe",
)
LOOK_COLORS = {
    "ff5c7a": "Red",
    "ff9f43": "Orange",
    "ffd84f": "Yellow",
    "4cd97b": "Green",
    "2ed3c6": "Teal",
    "5aa9ff": "Blue",
    "b18cff": "Purple",
    "ff8ad8": "Pink",
}


def parse_look(value: object) -> str | None:
    """Return the look when it is one of the offered combinations."""
    if not isinstance(value, str):
        return None
    icon, _, color = value.partition(".")
    return value if icon in LOOK_ICONS and color in LOOK_COLORS else None


def pick_look(taken: Iterable[str | None]) -> str:
    """Pick a random look, avoiding icons and colours other people already have."""
    parts = [look.split(".") for look in taken if parse_look(look)]
    used_icons = {icon for icon, _ in parts}
    used_colors = {color for _, color in parts}
    icons = [icon for icon in LOOK_ICONS if icon not in used_icons] or list(LOOK_ICONS)
    colors = [color for color in LOOK_COLORS if color not in used_colors] or list(LOOK_COLORS)
    return f"{random.choice(icons)}.{random.choice(colors)}"


def set_look_cookie(response: Response, request: Request, look: str) -> None:
    """Remember the look in a cookie that the page scripts can read."""
    response.set_cookie(
        key=LOOK_COOKIE,
        value=look,
        secure=request.url.scheme == "https",
        samesite="lax",
        max_age=365 * 24 * 60 * 60,
        path="/",
    )

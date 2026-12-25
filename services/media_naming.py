"""Helpers for human-readable media filenames."""
from __future__ import annotations

import re
import unicodedata
from pathlib import Path
from typing import Optional

_INVALID_FILENAME_CHARS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')
_WHITESPACE_RE = re.compile(r"\s+")
_MAX_MEDIA_STEM_LENGTH = 180


def _clean_segment(value: str) -> str:
    cleaned = _WHITESPACE_RE.sub(" ", unicodedata.normalize("NFC", value)).strip()
    cleaned = _INVALID_FILENAME_CHARS.sub("-", cleaned)
    cleaned = cleaned.strip(" .-_")
    return cleaned


def build_media_stem(title: str, artist: Optional[str] = None, fallback: Optional[str] = None) -> str:
    """Build a human-readable, filesystem-safe media stem."""
    title_part = _clean_segment(title)
    artist_part = _clean_segment(artist or "")

    if artist_part and title_part:
        stem = f"{artist_part} - {title_part}"
    elif title_part:
        stem = title_part
    elif artist_part:
        stem = artist_part
    else:
        stem = _clean_segment(fallback or "media")

    resolved = stem or _clean_segment(fallback or "media") or "media"
    return resolved[:_MAX_MEDIA_STEM_LENGTH].rstrip(" .-_") or "media"


def existing_unicode_variant(path: Path) -> Path:
    """Return ``path`` or its NFC/NFD-normalized twin, whichever exists on disk.

    exFAT drives on macOS may hand back accented names (e.g. "Señorita") in a different
    Unicode form than the one stored in the database.
    """
    if path.exists():
        return path
    raw = str(path)
    for form in ("NFD", "NFC"):
        candidate = Path(unicodedata.normalize(form, raw))
        if str(candidate) != raw and candidate.exists():
            return candidate
    return path


def unlink_media_file(path: Path) -> None:
    """Delete ``path``, retrying its NFC/NFD twin.

    macOS exFAT lists and opens accented names in either form, but only deletes the
    exact form stored on disk; the other form fails with "No such file".
    """
    raw = str(path)
    names = dict.fromkeys([raw, unicodedata.normalize("NFC", raw), unicodedata.normalize("NFD", raw)])
    for name in names:
        try:
            Path(name).unlink()
            return
        except FileNotFoundError:
            continue
    raise FileNotFoundError(raw)

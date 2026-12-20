"""Home page shelves: short, ready-to-sing song rows for one-tap queueing."""
from __future__ import annotations

import random
from datetime import timedelta
from typing import Any, Callable

from sqlalchemy.orm import Session

from models import MediaItem, PlayHistory, QueueItem, utc_now
from services.media_library_service import MediaLibraryService
from services.media_metadata_service import language_group, popularity_score
from services.queue_service import QueueService

SHELF_SIZE = 15
SUNG_RECENT_HOURS = QueueService.SURPRISE_RECENT_HOURS

# key, i18n title key, Songs page "See all" query, item filter, order ("popular", "newest" or "shuffle")
_SHELVES: list[tuple[str, str, str, Callable[[MediaItem, set[int]], bool], str]] = [
    ("christmas", "home.shelf_christmas", "filter=christmas", lambda item, _sung: bool(item.is_christmas), "popular"),
    ("not_sung", "home.shelf_not_sung", "filter=not-sung", lambda item, sung: item.id not in sung, "shuffle"),
    ("hindi", "home.shelf_hindi", "filter=lang:hindi", lambda item, _sung: item.language == "hindi", "popular"),
    ("english", "home.shelf_english", "filter=lang:english", lambda item, _sung: item.language == "english", "popular"),
    ("south", "home.shelf_south", "filter=lang:south", lambda item, _sung: language_group(item.language) == "south", "popular"),
    ("punjabi", "home.shelf_punjabi", "filter=lang:punjabi", lambda item, _sung: item.language == "punjabi", "popular"),
    ("recent", "home.shelf_recent", "sort=newest", lambda _item, _sung: True, "newest"),
]


def _ready_media(db: Session) -> list[MediaItem]:
    return (
        db.query(MediaItem)
        .filter(
            MediaItem.missing.is_(False),
            MediaItem.media_path.isnot(None),
            MediaItem.vocals_path.isnot(None),
            MediaItem.vocals_path != "",
        )
        .all()
    )


def _sung_recently(db: Session) -> set[int]:
    since = utc_now() - timedelta(hours=SUNG_RECENT_HOURS)
    return {
        media_id
        for (media_id,) in db.query(PlayHistory.media_id).filter(
            PlayHistory.media_id.isnot(None),
            PlayHistory.played_at >= since,
        )
    }


def _queued(db: Session) -> set[int]:
    return {
        media_id
        for (media_id,) in db.query(QueueItem.media_id).filter(
            QueueItem.status.in_(QueueService.ACTIVE_QUEUE_STATUSES),
            QueueItem.media_id.isnot(None),
        )
    }


def _popularity(item: MediaItem) -> int:
    return popularity_score(item.view_count, item.language)


def build_home_shelves(db: Session, rng: random.Random | None = None) -> list[dict[str, Any]]:
    """Non-empty shelves in display order, each with up to SHELF_SIZE songs."""
    rng = rng or random.Random()
    items = _ready_media(db)
    sung = _sung_recently(db)
    queued = _queued(db)
    by_title = sorted(items, key=lambda item: ((item.title or "").casefold(), item.id))
    orders = {
        "popular": sorted(by_title, key=_popularity, reverse=True),
        "newest": sorted(by_title, key=lambda item: (item.created_at is not None, item.created_at), reverse=True),
    }
    thumbnails: dict[int, str | None] = {}

    def card(item: MediaItem) -> dict[str, Any]:
        if item.id not in thumbnails:
            thumbnails[item.id] = MediaLibraryService._thumbnail_for(item)
        return {
            "media_item_id": item.id,
            "title": item.title,
            "artist": item.artist,
            "thumbnail": thumbnails[item.id],
            "duration_seconds": item.duration_seconds,
            "sung_recently": item.id in sung,
        }

    shelves = []
    for key, title_key, see_all, matches, order in _SHELVES:
        if order == "shuffle":
            pool = [item for item in items if matches(item, sung) and item.id not in queued]
            weights = [(_popularity(item) + 1) ** 0.5 for item in pool]
            picked = _weighted_sample(pool, weights, SHELF_SIZE, rng)
        else:
            picked = [item for item in orders[order] if matches(item, sung)][:SHELF_SIZE]
        if picked:
            shelves.append({
                "key": key,
                "title_key": title_key,
                "see_all": f"/media?{see_all}",
                "items": [card(item) for item in picked],
            })
    return shelves


def _weighted_sample(pool: list[MediaItem], weights: list[float], count: int, rng: random.Random) -> list[MediaItem]:
    """Popular songs come up more often, but every load mixes the shelf up."""
    keyed = sorted(zip(pool, weights), key=lambda pair: rng.random() ** (1.0 / pair[1]), reverse=True)
    return [item for item, _weight in keyed[:count]]

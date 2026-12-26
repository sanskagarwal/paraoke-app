"""Guest icon and colour."""

import pytest
from sqlalchemy import create_engine, inspect, text

from database import _ensure_play_history_columns, _ensure_queue_items_columns
from models import QueueItemCreate
from services.guest_look import LOOK_COLORS, LOOK_ICONS, parse_look, pick_look
from services.queue_service import QueueService


@pytest.mark.parametrize("value", [None, "", "pets", "pets.000000", "skull.ff5c7a", 'pets.ff5c7a"'])
def test_parse_look_rejects_anything_not_offered(value):
    assert parse_look(value) is None


def test_pick_look_avoids_icons_and_colors_in_use():
    colors = list(LOOK_COLORS)
    taken = [f"{icon}.{colors[i % 7]}" for i, icon in enumerate(LOOK_ICONS[:-1])]

    assert pick_look([*taken, None, "broken"]) == f"{LOOK_ICONS[-1]}.{colors[7]}"


def test_pick_look_still_works_when_everything_is_taken():
    colors = list(LOOK_COLORS)
    taken = [f"{icon}.{colors[i % 8]}" for i, icon in enumerate(LOOK_ICONS)]

    assert parse_look(pick_look(taken))


def _add(service, db, youtube_id, guest_id, look):
    return service.add_to_queue(
        db,
        QueueItemCreate(youtube_id=youtube_id, title=youtube_id, is_karaoke=False),
        requester_id=guest_id,
        requester_name="Alex",
        requester_look=look,
    )


def test_changing_look_updates_only_that_guests_own_songs(db_session):
    service = QueueService()
    mine = _add(service, db_session, "mine", "guest-1", "pets.ff5c7a")
    _add(service, db_session, "queued-for-someone", "guest-1", None)
    _add(service, db_session, "theirs", "guest-2", "pets.ff5c7a")

    changed = service.change_guest_look(db_session, "guest-1", "bolt.5aa9ff")

    assert [item.id for item in changed] == [mine.id]
    looks = {item.title: item.requested_by_look for item in service.get_queue(db_session)}
    assert looks == {
        "mine": "bolt.5aa9ff",
        "queued-for-someone": None,
        "theirs": "pets.ff5c7a",
    }


def test_old_databases_get_the_look_columns():
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE queue_items (id INTEGER PRIMARY KEY)"))
        conn.execute(text("CREATE TABLE play_history (id INTEGER PRIMARY KEY)"))

    _ensure_queue_items_columns(engine)
    _ensure_play_history_columns(engine)
    _ensure_play_history_columns(engine)

    for table in ("queue_items", "play_history"):
        assert "requester_look" in {c["name"] for c in inspect(engine).get_columns(table)}

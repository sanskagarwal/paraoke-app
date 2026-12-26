"""Guest icon and colour across the page, queue, history, presence and stage."""

from services.guest_look import LOOK_COOKIE, parse_look

from .common import *
from .websocket import receive_non_ping, register_stage_websocket


def test_first_visit_gets_a_look_that_later_visits_keep(client):
    client.get("/queue")
    look = client.cookies.get(LOOK_COOKIE)
    assert parse_look(look)

    again = client.get("/queue")

    assert LOOK_COOKIE not in again.cookies
    assert client.cookies.get(LOOK_COOKIE) == look


def test_changing_look_reaches_queued_songs_and_history(client):
    client.cookies.set("karaoke_guest_id", "guest-1")
    client.cookies.set("karaoke_singer", "Asha")
    client.cookies.set(LOOK_COOKIE, "pets.ff5c7a")
    song = client.post(
        "/api/queue/", json={"youtube_id": "look-song", "title": "Look Song", "is_karaoke": False}
    ).json()
    assert song["requested_by_look"] == "pets.ff5c7a"

    with client.websocket_connect("/api/queue/ws") as stage:
        stage.receive_json()
        register_stage_websocket(stage, "stage-tv", "TV")
        assert client.post("/api/queue/look", json={"look": "bolt.5aa9ff"}).status_code == 200
        message = receive_non_ping(stage)
        while message["type"] != "queue_item_updated":
            message = receive_non_ping(stage)
    assert "bolt.5aa9ff" in str(message["data"])
    assert "can_remove" not in str(message["data"])

    db = TestingSessionLocal()
    try:
        db.query(QueueItem).filter(QueueItem.id == song["id"]).one().status = QueueStatus.PLAYING
        db.commit()
    finally:
        db.close()
    authenticate_admin_client(client)
    client.post("/api/queue/complete-current")
    assert client.get("/api/queue/history").json()[0]["requested_by_look"] == "bolt.5aa9ff"


def test_unknown_look_is_rejected(client):
    response = client.post("/api/queue/look", json={"look": "skull.000000"})

    assert response.status_code == 422
    assert LOOK_COOKIE not in response.cookies


def test_presence_and_reactions_carry_a_valid_look(client):
    with client.websocket_connect("/api/queue/ws") as stage:
        stage.receive_json()
        register_stage_websocket(stage, "stage-tv", "TV")
        with client.websocket_connect("/api/queue/ws") as phone:
            phone.receive_json()
            who = {"guest_id": "g-look", "display_name": "Asha", "tab_id": "t", "page": "queue"}
            phone.send_json({"type": "presence_hello", "data": {**who, "look": "pets.ff5c7a"}})
            snapshot = receive_non_ping(phone)
            assert snapshot["data"]["users"][0]["look"] == "pets.ff5c7a"

            for look, shown in (("bolt.5aa9ff", "bolt.5aa9ff"), ("<b>.ff5c7a", None)):
                phone.send_json(
                    {"type": "reaction", "data": {"reaction": "heart", "name": "Asha", "look": look}}
                )
                message = receive_non_ping(stage)
                while message["type"] != "reaction":
                    message = receive_non_ping(stage)
                assert message["data"]["look"] == shown

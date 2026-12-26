"""Tests for the main server entrypoint."""

from pathlib import Path

import main


def test_build_uvicorn_run_kwargs_sets_reload_and_shutdown_timeout():
    """The dev server should reload and exit within a bounded shutdown window."""
    original_log_dir = main.settings.log_dir
    original_host = main.settings.host
    original_port = main.settings.port

    try:
        main.settings.log_dir = Path("server-logs")
        main.settings.host = "127.0.0.1"
        main.settings.port = 8123

        kwargs = main.build_uvicorn_run_kwargs()

        assert kwargs["host"] == "127.0.0.1"
        assert kwargs["port"] == 8123
        assert kwargs["reload"] is True
        assert kwargs["timeout_graceful_shutdown"] == 3
        assert ".venv" in kwargs["reload_excludes"]
        assert "server-logs" in kwargs["reload_excludes"]
        assert "*.log" in kwargs["reload_excludes"]
    finally:
        main.settings.log_dir = original_log_dir
        main.settings.host = original_host
        main.settings.port = original_port


def test_unplugged_media_drive_is_reported_instead_of_scanned(monkeypatch):
    """A MEDIA_PATH on an unplugged /Volumes drive should degrade health and 503 media writes."""
    from fastapi.testclient import TestClient

    from config import MediaStorageUnavailableError
    from routes.auth import require_admin_user

    monkeypatch.setattr(main.settings, "media_path", Path("/Volumes/paraoke-test-unplugged/media"))
    reason = "Media drive /Volumes/paraoke-test-unplugged is not connected"
    assert main.settings.media_unavailable_reason() == reason
    main.settings.ensure_paths()
    try:
        main.settings.ensure_media_path()
    except MediaStorageUnavailableError as exc:
        assert str(exc) == reason
    else:
        raise AssertionError("ensure_media_path should refuse an unplugged drive")

    app = main.create_app()
    app.dependency_overrides[require_admin_user] = lambda: object()
    scan_calls = []
    monkeypatch.setattr(main.media_library_sync_service, "scan_library", lambda db: scan_calls.append(db))
    client = TestClient(app)

    assert client.get("/health").json() == {"status": "degraded", "media": reason}
    response = client.post("/api/media/scan")
    assert response.status_code == 503
    assert response.json() == {"detail": reason}
    assert scan_calls == []

    response = client.post("/api/queue/", json={"youtube_id": "abcdefghijk", "title": "Song"})
    assert response.status_code == 503
    assert response.json() == {"detail": reason}

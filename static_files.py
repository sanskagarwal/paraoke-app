"""Static file serving that never pairs a new page with an old script.

App scripts and templates change together on every update. URLs built with
``static_asset_url`` carry the file's mtime as ``?v=``, so a matching request
can be cached for good: an update changes the URL. Everything else gets
``no-cache``, which keeps the cached copy but forces a conditional request (a
cheap 304), because browsers may otherwise reuse a stale script for days.
"""
from __future__ import annotations

from urllib.parse import parse_qs

from fastapi.staticfiles import StaticFiles
from starlette.types import Scope

IMMUTABLE = "public, max-age=31536000, immutable"


class RevalidatingStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope: Scope):
        response = await super().get_response(path, scope)
        cache_control = IMMUTABLE if self._is_current_version(path, scope) else "no-cache"
        response.headers.setdefault("Cache-Control", cache_control)
        return response

    def _is_current_version(self, path: str, scope: Scope) -> bool:
        # Bundled fonts carry their version in the file name; ui.css links them without ``?v=``.
        if path.startswith("fonts/") and path.endswith(".woff2"):
            return True
        version = parse_qs(scope.get("query_string", b"").decode("latin-1")).get("v")
        if not version:
            return False
        _, stat_result = self.lookup_path(path)
        return stat_result is not None and version[0] == str(stat_result.st_mtime_ns)

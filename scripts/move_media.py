"""Copy the song library to another folder (e.g. an external exFAT drive) and switch to it.

Stop the server first, then:
    uv run python scripts/move_media.py /Volumes/WD/paraoke/media                # copy + verify
    uv run python scripts/move_media.py /Volumes/WD/paraoke/media --update-env   # ...and point MEDIA_PATH at it
    uv run python scripts/move_media.py /Volumes/WD/paraoke/media --delete-source  # free the old copies

Re-running is safe: files already copied with the same size are skipped.
"""
import argparse
import os
import re
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from config import settings, unmounted_volume_root
from services.media_naming import existing_unicode_variant

ENV_FILE = ROOT / ".env"
FREE_SPACE_MARGIN = 1024**3


def human(num_bytes: float) -> str:
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if abs(num_bytes) < 1024 or unit == "TB":
            return f"{num_bytes:.1f} {unit}"
        num_bytes /= 1024
    return f"{num_bytes:.1f} TB"


def list_media_files(root: Path) -> list[Path]:
    """All files under root, skipping hidden ones (temp copies, macOS ._ files)."""
    files = []
    for path in root.rglob("*"):
        if any(part.startswith(".") for part in path.relative_to(root).parts):
            continue
        if path.is_file():
            files.append(path)
    return sorted(files)


def server_running(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.5)
        return sock.connect_ex(("127.0.0.1", port)) == 0


def filesystem_name(path: Path) -> str | None:
    """Best-effort filesystem name (macOS diskutil), e.g. 'ExFAT' or 'APFS'."""
    probe = path.resolve()
    while not os.path.ismount(probe) and probe != probe.parent:
        probe = probe.parent
    try:
        output = subprocess.run(
            ["diskutil", "info", str(probe)], capture_output=True, text=True, timeout=10, check=False
        ).stdout
    except (OSError, subprocess.SubprocessError):
        return None
    match = re.search(r"File System Personality:\s*(.+)", output)
    return match.group(1).strip() if match else None


def free_bytes(path: Path) -> int:
    probe = path
    while not probe.exists() and probe != probe.parent:
        probe = probe.parent
    return shutil.disk_usage(probe).free


def copy_file(source: Path, target: Path) -> None:
    """Data-only copy (no xattrs, so macOS doesn't litter exFAT with ._ files) via a temp name."""
    target.parent.mkdir(parents=True, exist_ok=True)
    partial = target.with_name(f".{target.name}.partial")
    try:
        shutil.copyfile(source, partial)
        os.replace(partial, target)
    finally:
        partial.unlink(missing_ok=True)


def same_size_copy(source: Path, target: Path) -> bool:
    target = existing_unicode_variant(target)
    return target.is_file() and target.stat().st_size == source.stat().st_size


def update_env_media_path(destination: Path) -> None:
    line = f"MEDIA_PATH={destination}"
    text = ENV_FILE.read_text(encoding="utf-8") if ENV_FILE.exists() else ""
    pattern = re.compile(r"^MEDIA_PATH=.*$", re.MULTILINE)
    if pattern.search(text):
        text = pattern.sub(line, text)
    else:
        text = text.rstrip("\n") + f"\n{line}\n"
    ENV_FILE.write_text(text, encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser(description="Copy the song library to another folder and switch to it")
    parser.add_argument("destination", type=Path, help="New media folder, e.g. /Volumes/WD/paraoke/media")
    parser.add_argument("--source", type=Path, default=None, help="Current media folder (default: MEDIA_PATH)")
    parser.add_argument("--update-env", action="store_true", help="Set MEDIA_PATH in .env after a verified copy")
    parser.add_argument("--delete-source", action="store_true", help="Delete the verified originals after copying")
    args = parser.parse_args()

    source = (args.source or settings.media_path).expanduser().resolve()
    destination = args.destination.expanduser().absolute()

    if server_running(settings.port):
        print(f"The server is running on port {settings.port}. Stop it first: ./party.sh stop")
        return 1
    if not source.is_dir():
        print(f"Source folder not found: {source}")
        return 1
    drive = unmounted_volume_root(destination)
    if drive is not None:
        print(f"Drive {drive} is not connected.")
        return 1
    if destination.exists() and destination.resolve() == source:
        print("Source and destination are the same folder.")
        return 1
    if destination.resolve().is_relative_to(source):
        print("Destination can't be inside the source folder.")
        return 1
    if args.delete_source and not args.update_env and settings.media_path.resolve() != destination.resolve():
        print("Refusing --delete-source while MEDIA_PATH still points at the source. Add --update-env.")
        return 1

    files = list_media_files(source)
    total = sum(path.stat().st_size for path in files)
    pending = [path for path in files if not same_size_copy(path, destination / path.relative_to(source))]
    pending_bytes = sum(path.stat().st_size for path in pending)
    fs_name = filesystem_name(destination) or "unknown"
    print(f"Source:      {source} ({len(files)} files, {human(total)})")
    print(f"Destination: {destination} [{fs_name}]")
    print(f"To copy:     {len(pending)} files, {human(pending_bytes)}")

    available = free_bytes(destination)
    if pending_bytes + FREE_SPACE_MARGIN > available:
        print(f"Not enough space on the destination: {human(available)} free.")
        return 1

    started = time.monotonic()
    copied_bytes = 0
    for index, path in enumerate(pending, start=1):
        copy_file(path, destination / path.relative_to(source))
        copied_bytes += path.stat().st_size
        elapsed = max(time.monotonic() - started, 0.001)
        print(
            f"\r  {index}/{len(pending)}  {human(copied_bytes)} / {human(pending_bytes)}"
            f"  {human(copied_bytes / elapsed)}/s   ",
            end="",
            flush=True,
        )
    if pending:
        print()

    mismatched = [path for path in files if not same_size_copy(path, destination / path.relative_to(source))]
    if mismatched:
        print(f"Verification failed for {len(mismatched)} files, e.g. {mismatched[0].name}. Nothing was deleted.")
        return 1
    print(f"Verified: all {len(files)} files are on the destination.")

    if args.update_env:
        update_env_media_path(destination)
        print(f"Updated {ENV_FILE.name}: MEDIA_PATH={destination}")

    if args.delete_source:
        for path in files:
            path.unlink()
        print(f"Deleted {len(files)} originals from {source} ({human(total)} freed).")

    if not args.update_env:
        print(f"Next: set MEDIA_PATH={destination} in .env (or re-run with --update-env), then ./party.sh start")
    else:
        print("Next: ./party.sh start")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

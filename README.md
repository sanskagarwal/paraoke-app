# Paraoke

Self-hosted karaoke for house parties. Guests add songs from their phones, a Mac pulls the vocals out of the original track, and the TV shows word-by-word lyrics.

Built mainly for **Hindi songs with Hinglish (romanized) lyrics**, plus English. It runs entirely on your own machine and is tuned for a single Apple Silicon Mac with 8 GB of RAM.

> Paraoke is a fork of [**DMKaraoke**](https://github.com/vttc08/demucs-karaoke-app) by vttc08, which provides the core app. For Docker, Linux, Windows or Nvidia setups, start with the original project.

## Features

**From the original project**
- Phone queue with live updates and YouTube search
- Vocal removal with Demucs, with adjustable vocal volume
- Word-by-word lyric timing with WhisperX
- Uploads, a video trimmer, a subtitle editor and custom lyric styles

**Added in this fork**
- **Apple Silicon GPU:** vocal separation runs on the Mac's GPU (MPS).
- **Hinglish lyrics:** Hindi and several other Indian scripts are shown in Roman letters.
- **Auto-lyrics:** if no lyrics are found, they are transcribed from the vocals with MLX Whisper.
- **Music-app style phone page:** one-tap add, a mini-player, song shelves, swipe to remove and drag to reorder.
- **Phone remote:** play, skip, seek, vocals, key, tempo, lyrics size and lyrics timing.
- **Better song picks:** searches prefer the version that matches the known song length and synced lyrics.
- **Party prep:** paste a playlist or song list and get everything ready ahead of time.
- **Host page:** see what's processing, retry failed songs and reset the party.
- **Party extras:** reactions on the TV, an icon and colour for each guest, Surprise me, and a Christmas theme with its own reactions (on from 1 to 25 December, or switch it from the phone).
- **External drive:** keep the song library on a USB drive, exFAT included.

## How it fits together

| Part | Where | Port |
| --- | --- | --- |
| Main app (FastAPI, SQLite) | your Mac | 8000 |
| Demucs service (vocal separation, lyric timing, auto-lyrics) | the same Mac | 8001 |
| Stage | a desktop browser connected to the TV | `/stage` |
| Guests | any phone browser on the same Wi-Fi | `/queue` |

## Setup (Apple Silicon Mac)

You need [uv](https://docs.astral.sh/uv/), FFmpeg and Deno (`brew install uv ffmpeg deno`).

1. Get the code and install the main app:

   ```bash
   git clone https://github.com/sanskagarwal/paraoke-app.git
   cd paraoke-app
   uv sync --python 3.12
   mkdir -p data
   cp .env.example .env
   ```

2. Add these lines to the end of `.env`:

   ```bash
   DATABASE_URL=sqlite:///./data/karaoke.db
   MEDIA_PATH=./data/media
   CACHE_PATH=./data/cache
   YTDLP_DENO_PATH=/opt/homebrew/bin/deno
   LYRICS_PROVIDER_PRIMARY=lrclib
   DEMUCS_API_URL=http://localhost:8001
   DEMUCS_DEVICE=mps
   ```

3. Create the admin user and the default lyric styles:

   ```bash
   uv run python scripts/admin_user.py create --username admin
   uv run python scripts/default_presets.py
   ```

4. Install the Demucs service. The AI models download the first time they're used.

   ```bash
   cd demucs_svc
   uv venv --python 3.12 .venv
   uv pip install --python .venv/bin/python torch==2.8.0 torchaudio==2.8.0 -r requirements.txt
   ```

## Run a party

```bash
./party.sh start     # prints the stage and phone URLs, and the admin code
./party.sh status
./party.sh logs
./party.sh stop
```

This runs both services in the background and keeps the Mac awake.

1. On the computer connected to the TV, open `http://<mac-ip>:8000/stage` and enter the admin code.
2. Guests scan the QR code on the stage, enter a name and add songs.
3. To control the party from your phone, tap your name, then **Join as admin**, and enter the same code.

The code changes at every restart. Set `ADMIN_CODE` in `.env` to keep the same one.

If phones can't connect, check that they're on the same Wi-Fi as the Mac and that the address starts with `http://`.

Paraoke is meant for a home network. Don't expose it directly to the internet.

## Keep songs on an external drive

```bash
./party.sh stop
uv run python scripts/move_media.py /Volumes/<drive>/paraoke/media --update-env
./party.sh start
```

The script copies and checks the library, then points the app at the drive. Your originals stay where they are unless you add `--delete-source`. Connect the drive before starting the server.

## Development

```bash
DEMUCS_ENV_FILE=/dev/null uv run pytest -q
```

- [README.dev.md](README.dev.md): development setup
- [ARCHITECTURE.md](ARCHITECTURE.md): how the app is structured
- [DEMUCS.md](DEMUCS.md): the Demucs service
- [Original user guide](https://vttc08.github.io/demucs-karaoke-app/): settings and tools shared with DMKaraoke

## Personal use

Paraoke downloads videos from YouTube with yt-dlp, which may go against YouTube's terms. Use it privately, with music you have the right to use.

## Credits and license

Based on [DMKaraoke](https://github.com/vttc08/demucs-karaoke-app) by vttc08, whose README states the MIT license. Also uses [Demucs](https://github.com/facebookresearch/demucs), [WhisperX](https://github.com/m-bain/whisperX), [MLX Whisper](https://github.com/ml-explore/mlx-examples), [LRCLIB](https://lrclib.net) and [yt-dlp](https://github.com/yt-dlp/yt-dlp).

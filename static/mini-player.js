// Mini-player above the bottom tabs. The queue page drives it live (see static/queue/now-playing.js);
// other pages poll the queue and link to the Now Playing sheet.
(function () {
    const root = document.getElementById('mini-player');
    if (!root) {
        return;
    }
    const POLL_INTERVAL_MS = 10000;
    const t = (key, params) => window.KaraokeI18n?.t(key, params) ?? key;
    const appUrl = (path) => (window.KaraokeURLs?.appUrl ? window.KaraokeURLs.appUrl(path) : path);
    const art = document.getElementById('mini-player-art');
    const title = document.getElementById('mini-player-title');
    const subtitle = document.getElementById('mini-player-subtitle');
    const playButton = document.getElementById('mini-player-play');
    const skipButton = document.getElementById('mini-player-skip');
    const progress = document.getElementById('mini-player-progress');
    let live = false;
    let pollTimer = null;

    function update(state) {
        const visible = Boolean(state && state.title);
        root.hidden = !visible;
        document.body.classList.toggle('has-mini-player', visible);
        if (!visible) {
            return;
        }
        title.textContent = state.title;
        subtitle.textContent = state.subtitle || '';
        const thumbnail = state.thumbnail ? appUrl(state.thumbnail) : '';
        if (art.getAttribute('src') !== thumbnail) {
            if (thumbnail) {
                art.src = thumbnail;
            } else {
                art.removeAttribute('src');
            }
        }
        art.hidden = !thumbnail;
        playButton.hidden = !live;
        skipButton.hidden = !live;
        if (live) {
            const paused = Boolean(state.paused);
            playButton.querySelector('.material-symbols-outlined').textContent = paused ? 'play_arrow' : 'pause';
            playButton.setAttribute('aria-label', paused ? t('common.play') : t('stage.pause'));
            playButton.disabled = !state.canPlayPause;
            skipButton.disabled = !state.canSkip;
        }
        const fraction = Number.isFinite(state.progress) ? Math.min(1, Math.max(0, state.progress)) : 0;
        progress.style.width = `${fraction * 100}%`;
    }

    art.addEventListener('error', () => {
        art.hidden = true;
    });

    function subtitleFor(item) {
        if (item.requested_by_name) {
            return t('queue.requested_by', { name: item.requested_by_name });
        }
        return item.artist || '';
    }

    async function poll() {
        if (live || document.hidden) {
            return;
        }
        try {
            const response = await fetch(appUrl('/api/queue/'), { credentials: 'same-origin' });
            if (!response.ok) {
                return;
            }
            const queue = await response.json();
            const playing = Array.isArray(queue) ? queue.find((item) => item.status === 'playing') : null;
            if (!live) {
                update(playing ? { title: playing.title, subtitle: subtitleFor(playing), thumbnail: playing.thumbnail } : null);
            }
        } catch (error) {
            // Keep the last known state; the next poll retries.
        }
    }

    window.ParaokeMiniPlayer = {
        /** Hand the mini-player to a page that knows the live stage state. */
        setLive({ onPlayPause, onSkip }) {
            live = true;
            if (pollTimer) {
                clearInterval(pollTimer);
                pollTimer = null;
            }
            playButton.addEventListener('click', onPlayPause);
            skipButton.addEventListener('click', onSkip);
        },
        update,
    };

    document.addEventListener('DOMContentLoaded', () => {
        if (live) {
            return;
        }
        poll();
        pollTimer = setInterval(poll, POLL_INTERVAL_MS);
        document.addEventListener('visibilitychange', poll);
    });
})();

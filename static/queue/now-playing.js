// Queue page: Now Playing sheet (opened from the mini-player) and the live mini-player state.
function getPlayingQueueItem() {
    return Array.isArray(currentQueueState) ? currentQueueState.find((item) => item.status === 'playing') : null;
}

function updateNowPlayingArt(playing) {
    const art = document.getElementById('remote-now-art');
    if (!art) return;
    const thumbnail = playing?.thumbnail ? appUrl(playing.thumbnail) : '';
    if (art.getAttribute('src') !== thumbnail) {
        if (thumbnail) {
            art.src = thumbnail;
        } else {
            art.removeAttribute('src');
        }
    }
    art.hidden = !thumbnail;
}

function updateMiniPlayer() {
    const playing = getPlayingQueueItem();
    updateNowPlayingArt(playing);
    const player = window.ParaokeMiniPlayer;
    if (!player) return;
    if (!playing) {
        player.update(null);
        return;
    }
    const { duration } = nowProgressClock;
    player.update({
        title: playing.title,
        subtitle: document.getElementById('remote-now-singer')?.textContent || '',
        thumbnail: playing.thumbnail || '',
        paused: stageRemotePaused,
        canPlayPause: Boolean(stageRemotePlayPauseBtn && !stageRemotePlayPauseBtn.disabled),
        canSkip: Boolean(stageRemoteSkipBtn && !stageRemoteSkipBtn.disabled),
        progress: duration ? nowProgressPosition() / duration : null,
    });
}

const NOW_PLAYING_OPEN_MS = 320;
const NOW_PLAYING_CLOSE_MS = 240;
const NOW_PLAYING_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const NOW_PLAYING_DRAG_SLOP_PX = 4;
const NOW_PLAYING_CLOSE_DISTANCE_PX = 120;
const NOW_PLAYING_CLOSE_SPEED = 0.5; // px per ms
let nowPlayingSlide = null; // { animation, closing }
let nowPlayingDrag = null;
let nowPlayingSkipSlide = false;

function isNowPlayingOpen() {
    return mainElement?.dataset.activeTab === 'remote';
}

// Slide the sheet between two offsets; whatever was moving it before stops where it is.
function slideNowPlaying(from, to, duration, onDone) {
    const sheet = queueRemoteSection;
    const previous = nowPlayingSlide;
    nowPlayingSlide = null;
    previous?.animation.cancel();
    sheet.style.transform = '';
    if (nowPlayingSkipSlide || prefersReducedMotion()) {
        onDone?.();
        return;
    }
    const slide = {
        closing: Boolean(onDone),
        animation: sheet.animate(
            [{ transform: `translateY(${from})` }, { transform: `translateY(${to})` }],
            { duration, easing: NOW_PLAYING_EASING, fill: onDone ? 'forwards' : 'none' },
        ),
    };
    nowPlayingSlide = slide;
    slide.animation.onfinish = () => {
        if (nowPlayingSlide !== slide) {
            return;
        }
        if (onDone) {
            onDone();
        } else {
            nowPlayingSlide = null;
        }
    };
}

function slideNowPlayingIn() {
    const sheet = queueRemoteSection;
    if (!sheet) return;
    const reopening = sheet.classList.contains('is-closing');
    const from = reopening ? `${sheet.getBoundingClientRect().top}px` : '100%';
    sheet.classList.remove('is-closing');
    if (!reopening) {
        sheet.scrollTop = 0;
    }
    slideNowPlaying(from, '0', NOW_PLAYING_OPEN_MS);
}

// Runs on the tap or release itself, then again when the address has changed; the second call only tidies up.
function slideNowPlayingAway() {
    const sheet = queueRemoteSection;
    if (!sheet) return;
    const hideIfClosed = () => {
        if (isNowPlayingOpen()) {
            return; // still waiting for the address to change
        }
        sheet.classList.remove('is-closing');
        const slide = nowPlayingSlide;
        nowPlayingSlide = null;
        slide?.animation.cancel();
    };
    if (nowPlayingSlide?.closing) {
        if (nowPlayingSlide.animation.playState === 'finished') {
            hideIfClosed();
        }
        return;
    }
    const from = Math.max(0, sheet.getBoundingClientRect().top);
    sheet.classList.add('is-closing');
    slideNowPlaying(`${from}px`, '100%', NOW_PLAYING_CLOSE_MS, hideIfClosed);
}

// Pull the sheet down to close it, following the finger. Only from the top, so it still scrolls normally.
function handleNowPlayingTouchStart(event) {
    nowPlayingDrag = null;
    if (event.touches.length !== 1 || !isNowPlayingOpen() || nowPlayingSlide?.closing || queueRemoteSection.scrollTop > 0) {
        return;
    }
    if (event.target.closest('input, select, textarea, .queue-now-progress-track')) {
        return;
    }
    const touch = event.touches[0];
    nowPlayingDrag = { startX: touch.clientX, startY: touch.clientY, active: false, offset: 0, speed: 0, lastY: touch.clientY, lastAt: event.timeStamp };
}

function handleNowPlayingTouchMove(event) {
    const drag = nowPlayingDrag;
    if (!drag) {
        return;
    }
    if (event.touches.length !== 1) {
        finishNowPlayingDrag({ type: 'touchcancel' });
        return;
    }
    const touch = event.touches[0];
    const dx = touch.clientX - drag.startX;
    const dy = touch.clientY - drag.startY;
    if (!drag.active) {
        if (Math.hypot(dx, dy) < NOW_PLAYING_DRAG_SLOP_PX) {
            return;
        }
        if (dy <= Math.abs(dx) || !event.cancelable) {
            nowPlayingDrag = null;
            return;
        }
        drag.active = true;
        nowPlayingSlide?.animation.cancel();
        nowPlayingSlide = null;
        document.documentElement.classList.add('now-playing-dragging');
    }
    event.preventDefault();
    const elapsed = event.timeStamp - drag.lastAt;
    if (elapsed > 0) {
        drag.speed = (touch.clientY - drag.lastY) / elapsed;
        drag.lastY = touch.clientY;
        drag.lastAt = event.timeStamp;
    }
    drag.offset = Math.max(0, dy);
    queueRemoteSection.style.transform = `translateY(${drag.offset}px)`;
}

function shouldCloseNowPlaying({ offset, speed }) {
    if (speed < -0.1) {
        return false; // pushed back up at the end
    }
    return offset > NOW_PLAYING_CLOSE_DISTANCE_PX || (offset > 24 && speed > NOW_PLAYING_CLOSE_SPEED);
}

function finishNowPlayingDrag(event) {
    const drag = nowPlayingDrag;
    nowPlayingDrag = null;
    if (!drag?.active) {
        return;
    }
    document.documentElement.classList.remove('now-playing-dragging');
    // Held still before letting go: the last measured speed no longer counts.
    const speed = event.timeStamp - drag.lastAt > 80 ? 0 : drag.speed;
    if (event.type === 'touchend' && isNowPlayingOpen() && shouldCloseNowPlaying({ offset: drag.offset, speed })) {
        closeNowPlaying();
        return;
    }
    slideNowPlaying(`${drag.offset}px`, '0', NOW_PLAYING_CLOSE_MS);
}

queueRemoteSection?.addEventListener('touchstart', handleNowPlayingTouchStart, { passive: true });
queueRemoteSection?.addEventListener('touchmove', handleNowPlayingTouchMove, { passive: false });
queueRemoteSection?.addEventListener('touchend', finishNowPlayingDrag);
queueRemoteSection?.addEventListener('touchcancel', finishNowPlayingDrag);

// A back swipe that the browser already animated should not be followed by a second animation.
window.addEventListener('popstate', (event) => {
    nowPlayingSkipSlide = Boolean(event.hasUAVisualTransition);
    setTimeout(() => { nowPlayingSkipSlide = false; }, 100);
});

function closeNowPlaying() {
    slideNowPlayingAway();
    if (nowPlayingOpenedInPage) {
        window.history.back();
        return;
    }
    window.history.replaceState(null, '', '#queue');
    syncQueueTabFromHash();
}

document.getElementById('remote-now-art')?.addEventListener('error', (event) => {
    event.target.hidden = true;
});

document.getElementById('now-playing-close')?.addEventListener('click', closeNowPlaying);

document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || !isNowPlayingOpen()) {
        return;
    }
    closeNowPlaying();
});

window.ParaokeMiniPlayer?.setLive({
    onPlayPause: () => stageRemotePlayPauseBtn?.click(),
    onSkip: () => stageRemoteSkipBtn?.click(),
});

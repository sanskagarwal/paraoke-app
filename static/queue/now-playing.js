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

function closeNowPlaying() {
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
    if (event.key !== 'Escape' || event.defaultPrevented || mainElement?.dataset.activeTab !== 'remote') {
        return;
    }
    closeNowPlaying();
});

window.ParaokeMiniPlayer?.setLive({
    onPlayPause: () => stageRemotePlayPauseBtn?.click(),
    onSkip: () => stageRemoteSkipBtn?.click(),
});
